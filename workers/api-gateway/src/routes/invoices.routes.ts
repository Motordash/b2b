/**
 * Invoices Routes - Direct Database Operations
 *
 * Handles invoice creation with:
 * - Direct D1 database operations via @b2b/db
 * - Stripe service for payment processing
 * - Telegram notifications (non-blocking)
 *
 * INVENTORY FLOW:
 * - Shopify-linked products: Check Shopify stock → Create invoice → Update Shopify → Webhook updates D1
 * - Standalone products: Check D1 stock → Create invoice → Stripe payment webhook → Update D1 stock
 */

import {
  callCheckoutOrigin,
  CheckoutClosedError,
  CustomerProfileError,
  fetchPortalQuote,
  ManualShippingError,
  reservePortalOrder,
  portalOrders,
  erpFeatureEnabled,
  erpCheckoutMode,
} from '@b2b/types';
import { Hono } from 'hono';
import type { Env, ContextVariables } from '../types';
import { createDb } from '@b2b/db';
import {
  createOrder,
  createCheckoutOrder,
  createOrderItems,
  getOrdersWithItemsByUserId,
  getOrderById,
  getOrderWithItems,
  getInventoryByProductId,
} from '@b2b/db/operations';
import { usesErpProfile } from '../utils/erp-profile';
import { requireStripeCustomerMiddleware } from '../middleware/auth';
import { createInvoice, publishCheckoutInvoice } from '../utils/stripe';
import { callService } from '../utils/service-calls';
import { portalInvoicePdf } from '../utils/portal-invoices';
import { notifyInvoiceCreated } from '../services/notifications.service';

const invoices = new Hono<{ Bindings: Env; Variables: ContextVariables }>();

// ============================================================================
// TYPES
// ============================================================================

export interface InvoiceItem {
  stripe_price_id: string;
  quantity: number;
  metadata: {
    product_id: string;
    product_name?: string;
    shopify_variant_id?: string;
  };
}

interface CreateInvoiceRequest {
  checkout_id?: string;
  items: InvoiceItem[];
  shipping_cost?: number;
  tax_amount?: number;
  expected_total_cents?: number;
  locale?: string;
  metadata?: {
    notes?: string;
    shipping_address?: any;
    billing_address?: any;
    user_info?: any;
  };
}

// ============================================================================
// ROUTES
// ============================================================================

interface StockValidationResult {
  success: true;
  shopifyItems: InvoiceItem[]; // Items that need Shopify sync
  standaloneItems: InvoiceItem[]; // Items that need D1 stock deduction via Stripe webhook
}

interface StockValidationError {
  success: false;
  error: string;
  code: string;
  details?: Array<{
    product_id: string;
    available: number;
    requested: number;
    error: string;
  }>;
}

/**
 * Helper: Validate stock availability
 *
 * For Shopify-linked products: Query Shopify API (source of truth)
 * For standalone products: Query D1 inventory
 *
 * Returns categorized items for proper stock deduction later
 */
async function validateStock(
  env: Env,
  db: ReturnType<typeof createDb>,
  items: InvoiceItem[]
): Promise<StockValidationResult | StockValidationError> {
  const shopifyItems: InvoiceItem[] = [];
  const standaloneItems: InvoiceItem[] = [];
  const errors: Array<{ product_id: string; available: number; requested: number; error: string }> =
    [];

  for (const item of items) {
    const productId = item.metadata.product_id;
    const requestedQuantity = item.quantity;

    // Get inventory record from D1
    const inventory = await getInventoryByProductId(db, productId);

    if (!inventory) {
      errors.push({
        product_id: productId,
        available: 0,
        requested: requestedQuantity,
        error: 'Product not found in inventory',
      });
      continue;
    }

    // Check if this product is Shopify-linked
    const isShopifyLinked = !!(
      inventory.shopify_inventory_item_id &&
      inventory.shopify_location_id &&
      inventory.sync_enabled
    );

    if (isShopifyLinked) {
      // Query Shopify for stock (source of truth)
      try {
        const response = await callService<
          { products: Array<{ product_id: string; requested_quantity: number }> },
          { success: boolean; items: Array<{ product_id: string; available: number; sufficient: boolean }> }
        >(env.SHOPIFY_SYNC_SERVICE, env.SERVICE_SECRET, {
          path: '/inventory/check',
          method: 'POST',
          body: { products: [{ product_id: productId, requested_quantity: requestedQuantity }] },
        });

        if (!response.ok) {
          errors.push({ product_id: productId, available: 0, requested: requestedQuantity, error: 'Failed to check Shopify stock' });
          continue;
        }

        const checkResult = response.data.items[0];
        if (!checkResult?.sufficient) {
          errors.push({
            product_id: productId,
            available: checkResult?.available || 0,
            requested: requestedQuantity,
            error: `Insufficient stock: need ${requestedQuantity}, have ${checkResult?.available || 0}`,
          });
          continue;
        }

        shopifyItems.push(item);
      } catch (shopifyError) {
        console.error(`[Invoice] Shopify stock check failed for ${productId}:`, shopifyError);
        errors.push({ product_id: productId, available: 0, requested: requestedQuantity, error: 'Shopify stock check failed' });
      }
    } else {
      // Standalone product - check D1 stock
      const availableStock = inventory.stock || 0;

      if (availableStock < requestedQuantity) {
        errors.push({
          product_id: productId,
          available: availableStock,
          requested: requestedQuantity,
          error: `Insufficient stock: need ${requestedQuantity}, have ${availableStock}`,
        });
        continue;
      }

      // D1 has sufficient stock
      standaloneItems.push(item);
    }
  }

  if (errors.length > 0) {
    return {
      success: false,
      error: 'Insufficient Stock',
      code: 'inventory/insufficient-stock',
      details: errors,
    };
  }

  return {
    success: true,
    shopifyItems,
    standaloneItems,
  };
}

/**
 * POST /api/invoices
 * Create a new invoice
 *
 * INVENTORY FLOW:
 *
 * Shopify-linked products:
 * 1. Validate stock via Shopify API (source of truth)
 * 2. Create Stripe invoice
 * 3. Store order in D1
 * 4. Trigger Shopify inventory adjustment → Shopify webhook updates D1
 *
 * Standalone products:
 * 1. Validate stock via D1 inventory
 * 2. Create Stripe invoice
 * 3. Store order in D1
 * 4. Stripe payment webhook → Update D1 stock
 */
invoices.post('/quote', requireStripeCustomerMiddleware, async c => {
  if (!erpFeatureEnabled(c.env, c.env.ERP_PORTAL_ORDERS_ENABLED)) return c.notFound();
  const user = c.get('user');
  if (user.role !== 'customer' || !user.isVerified) return c.json({message:'Account niet vrijgegeven.'}, 403);
  const input = await c.req.json().catch(() => null);
  if (!input || typeof input.country !== 'string' || input.country.length > 40 ||
      (input.country === 'BE' && (typeof input.zip_code !== 'string' || !/^[1-9][0-9]{3}$/.test(input.zip_code))) ||
      !Array.isArray(input.lines) || !input.lines.length || input.lines.length > 100)
    return c.json({message:'Ongeldige winkelmand.'}, 422);
  if (!(await c.env.COMMERCE_LIMITER?.limit({key:'quote:' + user.userId}))?.success)
    return c.json({message:'Probeer het over een ogenblik opnieuw.'}, 429);
  c.header('Cache-Control', 'no-store');
  try {
    const quote = await fetchPortalQuote(c.env, {buyer:user.userId, email:user.email, customer:user.stripeCustomerId,
      lines:input.lines, country:input.country, zip_code: input.zip_code});
    return quote ? c.json(quote) : c.json({message:'Prijs, voorraad of afleverland niet beschikbaar.'}, 409);
  } catch (error) {
    if (error instanceof ManualShippingError) return c.json({code: 'shipping/manual'}, 409);
    if (error instanceof CustomerProfileError) return c.json({message:'Account niet vrijgegeven.'}, error.status);
    return c.json({message:'ERPNext kan geen prijs bevestigen.'}, 503);
  }
});

invoices.post('/', requireStripeCustomerMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const db = createDb(c.env.DB);
    const body = await c.req.json<CreateInvoiceRequest>();

    // Validate items
    if (!body.items || !Array.isArray(body.items) || body.items.length === 0) {
      return c.json(
        {
          error: 'Validation Error',
          code: 'validation/missing-items',
          message: 'Invoice items are required',
        },
        400
      );
    }

    const reserved = erpFeatureEnabled(c.env, c.env.ERP_CHECKOUT_ENABLED);
    const portal = erpFeatureEnabled(c.env, c.env.ERP_PORTAL_ORDERS_ENABLED);
    const pilotMatches = (!c.env.ERP_CHECKOUT_PILOT_USER || user.userId === c.env.ERP_CHECKOUT_PILOT_USER) &&
      (!c.env.ERP_CHECKOUT_PILOT_EMAIL || user.email === c.env.ERP_CHECKOUT_PILOT_EMAIL);
    const testBuyer = Boolean(c.env.ERP_CHECKOUT_PILOT_EMAIL && pilotMatches) || usesErpProfile(c.env, user.email);
    const allowedBuyer = user.isVerified && user.role === 'customer' && (erpCheckoutMode(c.env) === 'live' || testBuyer);
    if (reserved && (portal ? !allowedBuyer : !pilotMatches)) {
      return c.json({ code: 'invoices/checkout-not-enabled', message: 'Dit account heeft nog geen toegang tot de ERP-checkout.' }, 403);
    }
    if (portal && !reserved) throw new Error('ERP checkout is required for ERP order history');
    if (reserved) {
      if (!body.checkout_id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(body.checkout_id))
        return c.json({ message: 'Missing checkout reference' }, 400);
      const previous = portal ? null : await getOrderById(db, body.checkout_id);
      if (previous) {
        if (previous.user_id !== user.userId || !previous.stripe_invoice_id)
          return c.json({ message: 'Checkout reference is unavailable' }, 409);
        if (previous.status === 'cancelled') throw new CheckoutClosedError('Checkout is closed');
        if (!previous.invoice_url) {
          const invoice = await publishCheckoutInvoice(c.env, previous.stripe_invoice_id, previous.id);
          return c.json({invoice_id: invoice.invoice_id, invoice_url: invoice.hosted_invoice_url,
            amount: invoice.amount_due, currency: invoice.currency, status: invoice.status, order_id: previous.id});
        }
        return c.json({invoice_id: previous.stripe_invoice_id, invoice_url: previous.invoice_url,
          amount: Math.round(previous.total_amount * 100), currency: 'eur', status: previous.stripe_status, order_id: previous.id});
      }
      const requestHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({
        user: user.userId, items: body.items, shipping: body.shipping_cost || 0,
        notes: body.metadata?.notes, shippingAddress: body.metadata?.shipping_address, locale: body.locale,
      })));
      const reservation = {
        checkout_id: body.checkout_id, customer: user.stripeCustomerId,
        request_digest: Array.from(new Uint8Array(requestHash), byte => byte.toString(16).padStart(2, '0')).join(''),
        lines: body.items.map(i => ({ product: i.metadata.product_id, price: i.stripe_price_id, quantity: i.quantity })),
      };
      if (portal) {
        const accepted = await reservePortalOrder(c.env, {
          ...reservation,
          portal: {buyer: user.userId, email: user.email, expected_shipping_cents: body.shipping_cost || 0,
            ...(body.expected_total_cents != null ? {expected_total_cents: body.expected_total_cents} : {}),
            address: body.metadata?.shipping_address, notes: body.metadata?.notes},
        });
        if (!accepted) return c.json({message: 'Voorraad of prijs gewijzigd. Controleer je winkelwagen.'}, 409);
        if (accepted.previous) return c.json({...accepted.previous, order_id: body.checkout_id});
        let id = accepted.invoice;
        if (!id) {
          const draft = await createInvoice(c.env, {
            checkout_id: body.checkout_id, portal_order: true, user_id: user.userId,
            customer_id: user.stripeCustomerId || '',
            shipping_cost_cents: accepted.shipping, shipping_address: body.metadata?.shipping_address,
            notes: body.metadata?.notes, locale: body.locale,
            items: accepted.quote.map(line => ({
              stripe_price_id: line.price, unit_cents: line.cents, quantity: line.quantity,
              metadata: {product_id: line.product, product_name: line.name},
            })),
          });
          if (!draft) throw new Error('Stripe checkout draft pending');
          id = draft.invoice_id;
        }
        const invoice = await publishCheckoutInvoice(c.env, id, body.checkout_id);
        return c.json({invoice_id: id, order_id: body.checkout_id, invoice_url: invoice.hosted_invoice_url,
          amount: invoice.amount_due, currency: invoice.currency, status: invoice.status});
      }
      const accepted = await callCheckoutOrigin(c.env, 'reserve', reservation);
      if (!accepted) return c.json({ message: 'Voorraad onvoldoende of bestelling al gestart.' }, 409);
    }
    const stockValidation = reserved
      ? { success: true as const, shopifyItems: [], standaloneItems: [] }
      : await validateStock(c.env, db, body.items);

    if (!stockValidation.success) {
      return c.json(
        {
          error: stockValidation.error,
          code: stockValidation.code,
          details: stockValidation.details,
        },
        stockValidation.code === 'inventory/insufficient-stock' ? 400 : 500
      );
    }

    // Log validation results
    console.log(
      `[Invoice] Stock validated: ${stockValidation.shopifyItems.length} Shopify items, ${stockValidation.standaloneItems.length} standalone items`
    );

    // Step 2: Create Stripe invoice
    let stripeResult = await createInvoice(c.env, {
      checkout_id: reserved ? body.checkout_id : undefined,
      customer_id: user.stripeCustomerId || '',
      user_id: user.userId,
      items: body.items.map((item) => ({
        stripe_price_id: item.stripe_price_id,
        quantity: item.quantity,
        metadata: {
          product_id: item.metadata.product_id,
          product_name: item.metadata.product_name || '',
          shopify_variant_id: item.metadata.shopify_variant_id || '',
        },
      })),
      shipping_cost_cents: body.shipping_cost || 0,
      notes: body.metadata?.notes || '',
      shipping_address: body.metadata?.shipping_address || null,
      locale: body.locale || undefined,
    });

    if (!stripeResult) {
      return c.json(
        {
          error: 'Invoice Creation Failed',
          code: 'invoices/stripe-failed',
          message: 'Failed to create Stripe invoice',
        },
        500
      );
    }

    // Step 3: Store order in D1 with item categorization
    // We store which items are Shopify-linked vs standalone for webhook processing
    const orderId = reserved ? body.checkout_id! : crypto.randomUUID();
    const now = new Date().toISOString();
    const shippingAddr = body.metadata?.shipping_address;

    const order: Parameters<typeof createOrder>[1] = {
      id: orderId,
      user_id: user.userId,
      stripe_invoice_id: stripeResult.invoice_id,
      status: 'pending',
      stripe_status: 'draft',
      total_amount: stripeResult.amount_due / 100,
      subtotal: stripeResult.amount_due / 100,
      tax: 0,
      shipping: (body.shipping_cost || 0) / 100,
      order_date: now,
      invoice_url: stripeResult.hosted_invoice_url,
      invoice_pdf: stripeResult.invoice_pdf,
      invoice_number: stripeResult.invoice_number,
      shipping_address_street: shippingAddr?.street || '',
      shipping_address_city: shippingAddr?.city || '',
      shipping_address_zip_code: shippingAddr?.zip_code || '',
      shipping_address_country: shippingAddr?.country || '',
      shipping_address_company: shippingAddr?.company || null,
      shipping_address_contact: shippingAddr?.contact_person || null,
      notes: body.metadata?.notes || null,
    };

    // Store order line items (with Shopify-linked flag for webhook processing)
    const lineItems = stripeResult.product_line_items || [];
    const shopifyProductIds = new Set(
      stockValidation.shopifyItems.map((i) => i.metadata.product_id)
    );

    const orderItems = lineItems.map((item: any, index: number) => {
      const source = reserved ? body.items.find(row =>
        row.metadata.product_id === item.metadata?.product_id && row.stripe_price_id === item.metadata?.stripe_price_id
      ) : body.items[index];
      const productId = source?.metadata.product_id || null;
      return {
        id: crypto.randomUUID(),
        order_id: orderId,
        product_id: productId,
        product_name: item.product_name || item.description || source?.metadata.product_name || 'Product',
        quantity: item.quantity || source?.quantity || 1,
        unit_price: (item.unit_price_cents ?? item.unit_amount ?? 0) / 100,
        total_price: (item.total_price_cents ?? item.amount ?? 0) / 100,
        stripe_price_id: source?.stripe_price_id || null,
        stripe_invoice_item_id: item.id || null,
        shopify_variant_id: source?.metadata.shopify_variant_id || null,
        // Mark if this item needs D1 stock deduction on payment (standalone only)
        is_shopify_linked: productId ? shopifyProductIds.has(productId) : false,
      };
    });

    if (reserved) {
      if (orderItems.length !== body.items.length || orderItems.some(item => !item.product_id))
        throw new Error('Stripe checkout lines did not match the cart');
      await createCheckoutOrder(db, order, orderItems);
      stripeResult = await publishCheckoutInvoice(c.env, stripeResult.invoice_id, orderId);
    } else {
      await createOrder(db, order);
      if (orderItems.length > 0) await createOrderItems(db, orderItems);
    }

    // Step 4: Trigger Shopify inventory deduction for Shopify-linked items
    // Shopify webhook will update D1 after this
    // Standalone products: stock deducted via Stripe payment webhook (invoice.paid)
    if (stockValidation.shopifyItems.length > 0) {
      try {
        const response = await callService<
          { products: Array<{ product_id: string; quantity: number; reason: string; reference_id: string }> },
          { success: boolean; results?: Array<{ product_id: string; success: boolean }> }
        >(c.env.SHOPIFY_SYNC_SERVICE, c.env.SERVICE_SECRET, {
          path: '/sync/deduct',
          method: 'POST',
          body: {
            products: stockValidation.shopifyItems.map((item) => ({
              product_id: item.metadata.product_id,
              quantity: item.quantity,
              reason: 'correction',
              reference_id: stripeResult.invoice_id,
            })),
          },
        });

        if (response.data.success) {
          console.log(`✅ Shopify inventory deducted for ${stockValidation.shopifyItems.length} items`);
        } else {
          console.warn('⚠️ Some Shopify stock deductions failed:', response.data.results);
        }
      } catch (shopifyError) {
        console.warn('⚠️ Failed to deduct Shopify stock:', shopifyError);
      }
    }

    if (stockValidation.standaloneItems.length > 0) {
      console.log(
        `📦 ${stockValidation.standaloneItems.length} standalone items - stock will be deducted on Stripe payment webhook`
      );
    }

    // Step 5: Send Telegram notification (non-blocking)
    if (!reserved) notifyInvoiceCreated(c.env, {
      invoiceId: stripeResult.invoice_id,
      invoiceNumber: stripeResult.invoice_number,
      amountDue: stripeResult.amount_due,
      currency: stripeResult.currency,
      customerEmail: user.email,
      userId: user.userId,
      invoiceUrl: stripeResult.hosted_invoice_url,
      status: stripeResult.status,
      items: orderItems.map((item: any) => ({
        productName: item.product_name,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        amount: item.total_price * 100,
      })),
      shippingAddress: shippingAddr ? {
        company: shippingAddr.company,
        contactPerson: shippingAddr.contact_person,
        street: shippingAddr.street,
        zipCode: shippingAddr.zip_code,
        city: shippingAddr.city,
      } : undefined,
      userInfo: body.metadata?.user_info,
    });

    // Return success
    console.log(`✅ Invoice created: ${stripeResult.invoice_id} for user ${user.userId}`);

    return c.json({
      invoice_id: stripeResult.invoice_id,
      invoice_url: stripeResult.hosted_invoice_url,
      amount: stripeResult.amount_due,
      currency: stripeResult.currency,
      status: stripeResult.status,
      order_id: orderId,
    });
  } catch (error: any) {
    if (error instanceof CustomerProfileError && error.status === 403) {
      return c.json({code: 'invoices/checkout-not-enabled', message: 'Dit account heeft nog geen toegang tot de ERP-checkout.'}, 403);
    }
    if (error instanceof CheckoutClosedError) {
      return c.json({code: 'invoices/checkout-closed', message: 'Deze bestelling is geannuleerd. Probeer opnieuw.'}, 410);
    }
    console.error('[Invoices] Error creating invoice:', error);
    return c.json(
      {
        error: 'Internal Error',
        code: 'invoices/create-failed',
        message: error.message,
      },
      500
    );
  }
});

/**
 * GET /api/invoices
 * Get user's invoices/orders with items
 */
invoices.get('/', requireStripeCustomerMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const db = createDb(c.env.DB);
    const url = new URL(c.req.url);

    const limit = parseInt(url.searchParams.get('limit') || '50');
    const offset = parseInt(url.searchParams.get('offset') || '0');

    if (erpFeatureEnabled(c.env, c.env.ERP_PORTAL_ORDERS_ENABLED)) {
      return c.json(await portalOrders(c.env, {buyer: user.userId, limit, offset}));
    }
    const orders = await getOrdersWithItemsByUserId(db, user.userId, limit, offset);

    // Transform to invoice format expected by frontend (with items)
    const invoices = orders.map((order) => ({
      id: order.stripe_invoice_id,
      order_id: order.id,
      invoice_number: order.invoice_number,
      total_amount: order.total_amount,
      subtotal: order.subtotal,
      tax: order.tax,
      shipping: order.shipping,
      status: order.stripe_status,
      order_status: order.status,
      invoice_url: order.invoice_url,
      invoice_pdf: order.invoice_pdf,
      created_at: order.order_date,
      paid_at: order.paid_at,
      due_date: order.due_date,
      // Include order items
      items: order.items.map((item) => ({
        id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        product_sku: item.product_sku,
        b2b_sku: item.b2b_sku,
        brand: item.brand,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total_price: item.total_price,
        image_url: item.image_url,
        stripe_invoice_item_id: item.stripe_invoice_item_id,
      })),
    }));

    return c.json({
      invoices,
      total: invoices.length,
    });
  } catch (error: any) {
    console.error('[Invoices] Error fetching invoices:', error);
    return c.json(
      {
        error: 'Internal Error',
        code: 'invoices/fetch-failed',
        message: error.message,
      },
      500
    );
  }
});

/**
 * GET /api/invoices/:id
 * Get a single invoice/order with items
 */
invoices.get('/:id', requireStripeCustomerMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const db = createDb(c.env.DB);
    const orderId = c.req.param('id');
    if (!orderId) return c.json({code: 'orders/not-found'}, 404);

    if (erpFeatureEnabled(c.env, c.env.ERP_PORTAL_ORDERS_ENABLED)) {
      const result = await portalOrders(c.env, {buyer: user.userId, id: orderId});
      return result.order ? c.json(result.order) : c.json({code: 'orders/not-found'}, 404);
    }
    const order = await getOrderWithItems(db, orderId);

    if (!order) {
      return c.json(
        {
          error: 'Order not found',
          code: 'orders/not-found',
        },
        404
      );
    }

    // Verify user owns this order
    if (order.user_id !== user.userId) {
      return c.json(
        {
          error: 'Unauthorized',
          code: 'orders/unauthorized',
        },
        403
      );
    }

    return c.json({
      id: order.stripe_invoice_id,
      order_id: order.id,
      invoice_number: order.invoice_number,
      total_amount: order.total_amount,
      subtotal: order.subtotal,
      tax: order.tax,
      shipping: order.shipping,
      status: order.stripe_status,
      order_status: order.status,
      invoice_url: order.invoice_url,
      invoice_pdf: order.invoice_pdf,
      created_at: order.order_date,
      paid_at: order.paid_at,
      due_date: order.due_date,
      tracking_number: order.tracking_number,
      shipping_address: {
        street: order.shipping_address_street,
        city: order.shipping_address_city,
        zip_code: order.shipping_address_zip_code,
        country: order.shipping_address_country,
        company: order.shipping_address_company,
        contact_person: order.shipping_address_contact,
      },
      items: order.items.map((item) => ({
        id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total_price: item.total_price,
        image_url: item.image_url,
      })),
    });
  } catch (error: any) {
    console.error('[Invoices] Error fetching invoice:', error);
    return c.json(
      {
        error: 'Internal Error',
        code: 'invoices/fetch-failed',
        message: error.message,
      },
      500
    );
  }
});

invoices.get('/:id/pdf', requireStripeCustomerMiddleware, async (c) => {
  const orderId = c.req.param('id');
  if (!orderId || !erpFeatureEnabled(c.env, c.env.ERP_PORTAL_ORDERS_ENABLED)) return c.notFound();
  return portalInvoicePdf(c.env, {id: orderId, buyer: c.get('user').userId});
});

export default invoices;
