/**
 * Stripe Customer Service
 *
 * Handles all Stripe customer operations:
 * - Create customer with full B2B details
 * - Update customer information
 * - Archive/soft-delete customer
 * - Get or create customer (for migrations)
 *
 */

import type Stripe from 'stripe';
import { erpCheckoutMode } from '@b2b/types';
import { checkoutStripeClient, verifyCheckoutCustomer } from './checkout-settlement';
import type { Env, CustomerInput, CustomerUpdateInput } from '../types';
import { getStripeClient, handleStripeError, validateRequired } from '../utils/stripe.utils';
import { getCountryCode, getPreferredLocale } from '../utils/country-codes';

/**
 * Build Stripe customer data from input
 * Following Stripe API best practices for B2B customers
 */
function buildCustomerData(input: CustomerInput): Stripe.CustomerCreateParams {
  // Build individual name
  const individualName = `${input.first_name || ''} ${input.last_name || ''}`.trim();

  // Convert country name to ISO code for Stripe (e.g., "Belgium" -> "BE")
  const countryCode = getCountryCode(input.address_country);

  // Get appropriate language code for preferred_locales (e.g., "BE" -> "nl")
  const languageCode = countryCode ? getPreferredLocale(countryCode) : undefined;

  const customerData: Stripe.CustomerCreateParams = {
    email: input.email,
    name: input.company_name || individualName || undefined,
    description: `B2B Customer - ${input.company_name || 'Individual'}`,
    phone: input.phone || undefined,
    metadata: {
      userId: input.user_id || '',
      role: input.role || 'customer',
      companyName: input.company_name || '',
      source: 'b2b_stripe_service',
      createdAt: new Date().toISOString(),
    },
    // Use language code (RFC-4646) NOT country code
    // e.g., "nl" for Belgium (Dutch), "fr" for France, "de" for Germany
    preferred_locales: languageCode ? [languageCode] : undefined,
  };

  // Add address if available (required for automatic tax calculation)
  if (input.address_street || input.address_city || input.address_postal_code) {
    customerData.address = {
      line1: input.address_street || undefined,
      line2: input.address_house_number ? `Unit ${input.address_house_number}` : undefined,
      city: input.address_city || undefined,
      postal_code: input.address_postal_code || undefined,
      country: countryCode, // ISO 3166-1 alpha-2 (e.g., "BE")
    };

    if (!countryCode && input.address_country) {
      console.warn(
        `⚠️ Unknown country name: "${input.address_country}". Tax calculation may fail.`
      );
    }
  }

  // Handle BTW/VAT number with EU reverse charge mechanism
  if (input.btw_number) {
    if (!customerData.metadata) {
      customerData.metadata = {};
    }
    customerData.metadata.btwNumber = input.btw_number;

    // Detect EU VAT format (e.g., "BE0123456789", "NL123456789B01")
    const euVatPattern = /^[A-Z]{2}[A-Z0-9]+$/;
    if (euVatPattern.test(input.btw_number)) {
      // Extract country code from VAT number (first 2 characters)
      const vatCountryCode = input.btw_number.substring(0, 2).toUpperCase();

      // CRITICAL: Only apply reverse charge for cross-border EU B2B transactions
      // Belgian customers (domestic) should be taxable, not reverse charge
      if (vatCountryCode !== 'BE') {
        // Cross-border EU B2B → Reverse charge applies
        // Customer is responsible for self-assessing VAT in their country
        customerData.tax_exempt = 'reverse';
        console.log(`✅ Setting reverse charge for cross-border EU customer: ${vatCountryCode}`);
      } else {
        // Belgian customer (domestic) → Normal VAT applies
        // Explicitly set to 'none' to ensure Belgian VAT is calculated
        customerData.tax_exempt = 'none';
        console.log(`✅ Belgian customer - normal VAT applies (belastbaar)`);
      }

      // Add as tax_id_data for Stripe Tax validation
      customerData.tax_id_data = [
        {
          type: 'eu_vat',
          value: input.btw_number,
        },
      ];
    }
  }

  // Add tax configuration with IP for automatic tax calculation
  if (input.ip_address || input.address_country) {
    customerData.tax = {
      ip_address: input.ip_address,
      // Validate immediately if we have complete address
      validate_location:
        input.address_country && input.address_postal_code ? 'immediately' : 'deferred',
    };
  }

  return customerData;
}

/**
 * Create a Stripe customer
 *
 * @param env - Cloudflare environment with Stripe key
 * @param input - Customer data from registration
 * @returns Stripe customer ID
 */
export async function createCustomer(env: Env, input: CustomerInput): Promise<string> {
  try {
    // Validate required fields
    validateRequired(input, ['email']);

    const stripe = erpCheckoutMode(env) === 'live' ? await checkoutStripeClient(env) : getStripeClient(env);
    if (erpCheckoutMode(env) === 'live' && !input.user_id) throw new Error('Portal user identity is required');
    const customerData = buildCustomerData(input);

    console.log(`Creating Stripe customer for ${input.email}`, {
      userId: input.user_id,
      companyName: input.company_name,
    });

    const live = erpCheckoutMode(env) === 'live';
    if (live && customerData.metadata) delete customerData.metadata.createdAt;
    const customer = await stripe.customers.create(customerData,
      live ? {idempotencyKey: 'b2b-customer:' + input.user_id} : undefined);
    if (erpCheckoutMode(env) === 'live' && (!customer.livemode || !input.user_id || customer.metadata.userId !== input.user_id))
      throw new Error('Stripe customer did not acknowledge the live portal identity');

    console.log(`✅ Created Stripe customer ${customer.id} for user ${input.user_id}`);

    return customer.id;
  } catch (error: any) {
    return handleStripeError(error, 'create customer');
  }
}

/**
 * Update an existing Stripe customer
 *
 * Note: tax_id_data can only be set during customer creation, not update.
 * To update tax IDs, use the Tax IDs API separately.
 *
 * @param env - Cloudflare environment with Stripe key
 * @param input - Updated customer data with stripe_customer_id
 */
export async function updateCustomer(env: Env, input: CustomerUpdateInput): Promise<void> {
  try {
    // Validate required fields
    validateRequired(input, ['stripe_customer_id', 'email']);

    const stripe = erpCheckoutMode(env) === 'live' ? await checkoutStripeClient(env) : getStripeClient(env);
    if (erpCheckoutMode(env) === 'live')
      await verifyCheckoutCustomer(stripe, input.stripe_customer_id, input.user_id || '', true);
    const customerData = buildCustomerData(input as CustomerInput);

    // Remove tax_id_data from update - it's only valid for customer creation
    // To update tax IDs, the Tax IDs API must be used separately
    delete (customerData as any).tax_id_data;

    console.log(`Updating Stripe customer ${input.stripe_customer_id}`);

    await stripe.customers.update(input.stripe_customer_id, customerData);

    console.log(`✅ Updated Stripe customer ${input.stripe_customer_id}`);
  } catch (error: any) {
    return handleStripeError(error, 'update customer');
  }
}

/**
 * Archive/soft-delete a Stripe customer
 *
 * We don't actually delete to preserve transaction history
 *
 * @param env - Cloudflare environment with Stripe key
 * @param stripeCustomerId - Stripe customer ID to archive
 * @param userId - Our internal user ID
 * @param reason - Reason for archiving
 */
export async function archiveCustomer(
  env: Env,
  stripeCustomerId: string,
  userId: string,
  reason?: string
): Promise<void> {
  try {
    // Validate required fields
    if (!stripeCustomerId) {
      throw new Error('stripe_customer_id is required');
    }

    const stripe = erpCheckoutMode(env) === 'live' ? await checkoutStripeClient(env) : getStripeClient(env);

    if (erpCheckoutMode(env) === 'live') await verifyCheckoutCustomer(stripe, stripeCustomerId, userId, true);
    console.log(`Archiving Stripe customer ${stripeCustomerId} for user ${userId}`);

    // Update metadata to mark as deleted
    await stripe.customers.update(stripeCustomerId, {
      metadata: {
        deleted: 'true',
        deletedAt: new Date().toISOString(),
        deletedBy: 'stripe_service',
        deletionReason: reason || 'user_account_deleted',
        originalUserId: userId,
      },
    });

    console.log(`✅ Archived Stripe customer ${stripeCustomerId}`);
  } catch (error: any) {
    return handleStripeError(error, 'archive customer');
  }
}

/**
 * Get or create Stripe customer
 * Useful for migrating existing users without Stripe customer IDs
 *
 * @param env - Cloudflare environment with Stripe key
 * @param input - Customer data
 * @returns Stripe customer ID (existing or newly created)
 */
export async function getOrCreateCustomer(env: Env, input: CustomerInput): Promise<string> {
  try {
    // Validate required fields
    validateRequired(input, ['email']);

    const stripe = erpCheckoutMode(env) === 'live' ? await checkoutStripeClient(env) : getStripeClient(env);

    // Search for existing customer by email
    const existingCustomers = await stripe.customers.list({
      email: input.email,
      limit: 1,
    });

    if (existingCustomers.data.length > 0) {
      const existingCustomer = existingCustomers.data[0];
      if (erpCheckoutMode(env) === 'live' && (!existingCustomer.livemode || !input.user_id || existingCustomer.metadata.userId !== input.user_id))
        throw new Error('Existing Stripe customer does not belong to this live account');
      console.log(`✅ Found existing Stripe customer ${existingCustomer.id} for ${input.email}`);

      // Update metadata to link with userId if provided
      if (input.user_id) {
        await stripe.customers.update(existingCustomer.id, {
          metadata: {
            ...existingCustomer.metadata,
            userId: input.user_id,
            source: 'b2b_stripe_service',
          },
        });
      }

      return existingCustomer.id;
    }

    // Create new customer if not found
    return await createCustomer(env, input);
  } catch (error: any) {
    return handleStripeError(error, 'get or create customer');
  }
}
