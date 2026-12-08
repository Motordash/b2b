import { portalOrders, type CheckoutOriginEnv } from '@b2b/types';

interface PortalInvoice {
  id: string;
  order_id: string;
  order_status: string;
  status: string;
  invoice_pdf?: string;
  erp_invoice?: string;
  items: unknown[];
  shipping_address?: Record<string, string>;
}

export function adminInvoice(value: unknown) {
  const order = value as PortalInvoice;
  if (!order?.order_id || !Array.isArray(order.items)) throw new Error('Invalid ERP order');
  const address = order.shipping_address || {};
  return {...order, id: order.order_id, stripe_invoice_id: order.id,
    invoice_pdf: order.erp_invoice ? '/admin/invoices/' + encodeURIComponent(order.order_id) + '/pdf' : order.invoice_pdf,
    stripe_status: order.status, status: order.order_status,
    shipping_address_street: address.street, shipping_address_city: address.city,
    shipping_address_zip_code: address.zip_code, shipping_address_country: address.country,
    shipping_address_company: address.company, shipping_address_contact: address.contact_person};
}

export async function portalInvoicePdf(env: CheckoutOriginEnv, identity: {id: string; buyer?: string}, admin = false) {
  const result = await portalOrders(env, {...identity, pdf: true}, admin);
  if (!result.pdf) return new Response(null, {status:404});
  if (typeof result.pdf !== 'string' || result.pdf.length > 12_000_000) throw new Error('Invalid ERP invoice PDF');
  const bytes = Uint8Array.from(atob(result.pdf), c => c.charCodeAt(0));
  return new Response(bytes, {headers: {'Content-Type':'application/pdf','Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="factuur.pdf"', 'X-Content-Type-Options':'nosniff'}});
}
