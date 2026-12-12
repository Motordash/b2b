/**
 * Stripe Service Worker - Main Entry Point
 *
 * Centralized Stripe service for B2B platform
 * Provides service binding interface for:
 * - Customer management
 * - Product management
 * - Invoice creation
 *
 * Used by: auth-service, inventory-service, order-service (future)
 */

import { Hono } from 'hono';
import type { Context } from 'hono';
import { expireCheckoutInvoices } from './services/checkout-expiry';
import { checkErpConnection, createServiceAuthMiddleware, erpCheckoutMode, erpCustomerMode, erpFeatureEnabled } from '@b2b/types';
import type { Env, StripeServiceResponse } from './types';
import { StripeServiceError } from './types';

// Import services
import { checkStripeAccount, customerStripeClient, verifyCheckoutCustomer } from './services/checkout-settlement';
import * as CustomerService from './services/customer.service';
import * as ProductService from './services/product.service';
import * as InvoiceService from './services/invoice.service';

// Import routes
import webhooksRoutes from './routes/webhooks.routes';

const app = new Hono<{ Bindings: Env }>();

// ============================================================================
// GLOBAL MIDDLEWARE
// ============================================================================

// 🔐 Service authentication - blocks direct HTTP access in production
app.use(
  '*',
  createServiceAuthMiddleware({
    allowedPaths: ['/', '/health', '/webhooks'], // Allow webhooks (Stripe calls them directly)
  })
);

// ============================================================================
// HEALTH CHECK
// ============================================================================

app.get('/', (c) => {
  return c.json({
    service: 'B2B Stripe Service',
    version: '1.0.0',
    status: 'healthy',
    environment: c.env.ENVIRONMENT,
    timestamp: new Date().toISOString(),
  });
});

app.get('/health', (c) => {
  return c.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ============================================================================
// CUSTOMER ROUTES
// ============================================================================

app.get('/checkout/:probe{connections|installation}', createServiceAuthMiddleware({enforceInEnv: 'all'}), async c => {
  const installation = c.req.param('probe') === 'installation';
  const [erp, account] = await Promise.all([checkErpConnection(c.env, 'stripe', installation), checkStripeAccount(c.env)]);
  c.header('Cache-Control', 'no-store');
  return c.json({
    environment: c.env.ENVIRONMENT, erp, account,
    signingSecretConfigured: /^whsec_.+/.test(c.env.STRIPE_WEBHOOK_SECRET || ''),
    liveEnabled: erpCheckoutMode(c.env) === 'live',
  });
});

// Read-only ownership check for an existing D1 identity before its first native ERP registration.
app.post('/customers/verify-erp-account', async c => {
  if (erpCustomerMode(c.env) !== 'live') return c.notFound();
  try {
    const {customer, buyer} = await c.req.json();
    if (typeof customer !== 'string' || typeof buyer !== 'string') return c.json({verified: false}, 422);
    await verifyCheckoutCustomer(await customerStripeClient(c.env), customer, buyer, true);
    return c.json({customer, buyer, verified: true});
  } catch {
    return c.json({verified: false}, 503);
  }
});

// Create customer
app.post('/customers', async (c) => {
  try {
    const input = await c.req.json();
    const customerId = await CustomerService.createCustomer(c.env, input);

    return c.json<StripeServiceResponse>({
      success: true,
      data: { customer_id: customerId },
    });
  } catch (error: any) {
    return handleError(c, error);
  }
});

// Update customer
app.put('/customers', async (c) => {
  try {
    const input = await c.req.json();
    await CustomerService.updateCustomer(c.env, input);

    return c.json<StripeServiceResponse>({
      success: true,
      data: { message: 'Customer updated successfully' },
    });
  } catch (error) {
    return handleError(c, error);
  }
});

// Archive customer
app.delete('/customers/:id', async (c) => {
  try {
    const customerId = c.req.param('id');
    const { user_id, reason } = await c.req.json();

    await CustomerService.archiveCustomer(c.env, customerId, user_id, reason);

    return c.json<StripeServiceResponse>({
      success: true,
      data: { message: 'Customer archived successfully' },
    });
  } catch (error) {
    return handleError(c, error);
  }
});

// Get or create customer
app.post('/customers/get-or-create', async (c) => {
  try {
    const input = await c.req.json();
    const customerId = await CustomerService.getOrCreateCustomer(c.env, input);

    return c.json<StripeServiceResponse>({
      success: true,
      data: { customer_id: customerId },
    });
  } catch (error: any) {
    return handleError(c, error);
  }
});

// ============================================================================
// PRODUCT ROUTES
// ============================================================================

// Create product with price
app.post('/products', async (c) => {
  try {
    const input = await c.req.json();
    const result = await ProductService.createProductWithPrice(c.env, input);

    return c.json<StripeServiceResponse>({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleError(c, error);
  }
});

// Update product
app.put('/products', async (c) => {
  try {
    const input = await c.req.json();
    await ProductService.updateProduct(c.env, input);

    return c.json<StripeServiceResponse>({
      success: true,
      data: { message: 'Product updated successfully' },
    });
  } catch (error) {
    return handleError(c, error);
  }
});

// Replace price
app.put('/products/price', async (c) => {
  try {
    const input = await c.req.json();
    const newPriceId = await ProductService.replacePrice(c.env, input);

    return c.json<StripeServiceResponse>({
      success: true,
      data: { new_price_id: newPriceId },
    });
  } catch (error) {
    return handleError(c, error);
  }
});

// Archive product
app.delete('/products/:id', async (c) => {
  try {
    const productId = c.req.param('id');
    const { price_id } = await c.req.json();

    await ProductService.archiveProduct(c.env, productId, price_id);

    return c.json<StripeServiceResponse>({
      success: true,
      data: { message: 'Product archived successfully' },
    });
  } catch (error) {
    return handleError(c, error);
  }
});

// Get price
app.get('/products/price/:id', async (c) => {
  try {
    const priceId = c.req.param('id');
    const price = await ProductService.getPrice(c.env, priceId);

    return c.json<StripeServiceResponse>({
      success: true,
      data: {
        id: price.id,
        unit_amount: price.unit_amount,
        currency: price.currency,
        active: price.active,
      },
    });
  } catch (error: any) {
    return handleError(c, error);
  }
});

// ============================================================================
// INVOICE ROUTES
// ============================================================================

// Create invoice with items
app.post('/invoices', async (c) => {
  try {
    const input = await c.req.json();
    if (input.checkout_id && (!c.env.SERVICE_SECRET || c.req.header('X-Service-Token') !== c.env.SERVICE_SECRET))
      return c.json({error: 'Forbidden'}, 403);
    const invoice = await InvoiceService.createInvoiceWithItems(c.env, input);

    return c.json<StripeServiceResponse>({
      success: true,
      data: invoice,
    });
  } catch (error) {
    return handleError(c, error);
  }
});

app.post('/invoices/:id/checkout-publish', async (c) => {
  if (!c.env.SERVICE_SECRET || c.req.header('X-Service-Token') !== c.env.SERVICE_SECRET)
    return c.json({error: 'Forbidden'}, 403);
  const {checkout_id} = await c.req.json<{checkout_id: string}>();
  try {
    const data = await InvoiceService.publishCheckoutInvoice(c.env, c.req.param('id'), checkout_id);
    return c.json({success: true, data});
  } catch {
    return c.json({success: false, error: 'ERP checkout invoice publication pending'}, 503);
  }
});

// Get invoice
app.get('/invoices/:id', async (c) => {
  try {
    const invoiceId = c.req.param('id');
    const invoice = await InvoiceService.getInvoice(c.env, invoiceId);

    return c.json<StripeServiceResponse>({
      success: true,
      data: {
        id: invoice.id,
        number: invoice.number,
        status: invoice.status,
        amount_due: invoice.amount_due,
        currency: invoice.currency,
        invoice_pdf: invoice.invoice_pdf,
        hosted_invoice_url: invoice.hosted_invoice_url,
      },
    });
  } catch (error) {
    return handleError(c, error);
  }
});

// ============================================================================
// WEBHOOK ROUTES
// ============================================================================

// Register webhook routes (handles Stripe webhook events)
app.route('/webhooks', webhooksRoutes);

// ============================================================================
// ERROR HANDLING
// ============================================================================

function handleError(c: Context<{ Bindings: Env }>, error: unknown) {
  console.error('[Stripe Service Error]', error);

  if (error instanceof StripeServiceError) {
    return c.json<StripeServiceResponse>(
      {
        success: false,
        error: {
          code: error.code,
          message: error.message,
        },
      },
      error.statusCode as any
    );
  }

  return c.json<StripeServiceResponse>(
    {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'An unexpected error occurred',
      },
    },
    500
  );
}

app.notFound((c) => {
  return c.json<StripeServiceResponse>(
    {
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'The requested endpoint does not exist',
      },
    },
    404
  );
});

app.onError((err, c) => {
  return handleError(c, err);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env) {
    if (erpFeatureEnabled(env, env.ERP_CHECKOUT_SWEEP_ENABLED)) await expireCheckoutInvoices(env);
  },
};
