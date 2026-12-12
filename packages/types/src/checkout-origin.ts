export interface CheckoutOriginEnv {
  ENVIRONMENT: string;
  ERP_CHECKOUT_ORIGIN?: string;
  PORTAL_STAGE?: string;
  ERP_CHECKOUT_LIVE_ENABLED?: string;
  ERP_CHECKOUT_TOKEN?: string;
  ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN?: string;
  ERPNEXT_ACCESS_CLIENT_ID?: string;
  ERPNEXT_ACCESS_CLIENT_SECRET?: string;
}

/** Production switches the portal, catalogue and payment flow together. Development keeps its pilot flags. */
export function erpCheckoutMode(env: CheckoutOriginEnv): 'live' | 'test' | undefined {
  if (env.ENVIRONMENT === 'development') return 'test';
  if (env.ENVIRONMENT === 'production' && env.ERP_CHECKOUT_LIVE_ENABLED === 'true') return 'live';
}

export function erpFeatureEnabled(env: CheckoutOriginEnv, sandboxFlag?: string) {
  const mode = erpCheckoutMode(env);
  return mode === 'live' || (mode === 'test' && sandboxFlag === 'true');
}

export function erpPreparation(env: CheckoutOriginEnv) {
  return env.ENVIRONMENT === 'production' && env.PORTAL_STAGE === 'preparation' &&
    env.ERP_CHECKOUT_LIVE_ENABLED === 'false';
}

export function erpCustomerMode(env: CheckoutOriginEnv) {
  return erpPreparation(env) ? 'live' : erpCheckoutMode(env);
}

export function erpCataloguePreview(env: CheckoutOriginEnv) {
  return env.ENVIRONMENT === 'production' && ['catalogue', 'preparation'].includes(env.PORTAL_STAGE || '') &&
    env.ERP_CHECKOUT_LIVE_ENABLED === 'false';
}

export class CheckoutClosedError extends Error {}
export class ManualShippingError extends Error {}

export class InvalidChannelPolicy extends Error {}

export class CustomerProfileError extends Error {
  constructor(public readonly status: 403 | 422) { super('ERP customer profile update rejected'); }
}

export const channelModes = ['B2C_ONLY', 'SHARED', 'B2B_PERCENT', 'B2B_UNITS'] as const;
export type ChannelMode = (typeof channelModes)[number];

export interface ChannelPolicy {
  item: string;
  label: string;
  variant: string;
  mode: ChannelMode;
  value: number;
  revision: string;
  physical: number | null;
  b2b: number | null;
  b2c: number | null;
  listed_b2b: boolean;
  state: 'active' | 'pending' | 'unmanaged';
}

export interface ChannelPolicyPage {
  items: ChannelPolicy[];
  next: string | null;
}


function originConnection(env: CheckoutOriginEnv, mode: 'live' | 'test' | undefined, channelAdmin: boolean) {
  const origin = env.ERP_CHECKOUT_ORIGIN;
  if (!mode || !origin) throw new Error('ERP checkout is unavailable');
  const url = new URL(origin);
  const local = mode === 'test' && url.protocol === 'http:' && url.hostname === '127.0.0.1';
  const remote = url.origin === (mode === 'live' ? 'https://b2b-erp.motordash.be' : 'https://b2b-erp-test.motordash.be');
  if (url.href !== url.origin + '/' || (!local && !remote))
    throw new Error('Invalid ERP checkout origin');
  const headers: Record<string, string> = {'Content-Type': 'application/json'};
  if (local && !env.ERP_CHECKOUT_TOKEN) throw new Error('ERP checkout token missing');
  if (env.ERP_CHECKOUT_TOKEN) headers.Authorization = 'Bearer ' + env.ERP_CHECKOUT_TOKEN;
  if (remote) {
    if (!env.ERPNEXT_ACCESS_CLIENT_ID || !env.ERPNEXT_ACCESS_CLIENT_SECRET)
      throw new Error('Missing ERP checkout access');
    headers['CF-Access-Client-Id'] = env.ERPNEXT_ACCESS_CLIENT_ID;
    headers['CF-Access-Client-Secret'] = env.ERPNEXT_ACCESS_CLIENT_SECRET;
  }
  if (channelAdmin) {
    if (!env.ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN) throw new Error('ERP checkout channel access missing');
    headers['X-Checkout-Channel-Key'] = env.ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN;
  }
  return {url, headers};
}

// Works before the sales switch. No caller-controlled paths, request bodies or write methods.
export async function checkErpConnection(env: CheckoutOriginEnv, role: 'gateway' | 'stripe', installation = false, preparing = false): Promise<boolean> {
  try {
    const production = env.ENVIRONMENT === 'production';
    if (!production && env.ENVIRONMENT !== 'development') return false;
    if (installation && (!production || env.ERP_CHECKOUT_LIVE_ENABLED !== 'false')) return false;
    const {url, headers} = originConnection(env, production ? 'live' : 'test', role === 'gateway');
    const path = role === 'gateway' ? 'reserve' : 'bind';
    const response = await fetch(url.origin + '/checkout/' + path + '?view=readiness', {
      method: 'GET', headers: {...headers, 'Cache-Control': 'no-store'},
      redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 200 || !response.headers.get('content-type')?.includes('application/json')) return false;
    const result = await response.json() as Record<string, unknown>;
    if (installation) {
      return result.role === role && result.mode === 'installed' && result.app === 'b2b_checkout' &&
        result.version === '0.2.0' && result.commerce === false;
    }
    return result.role === role && result.mode === (production ? 'production' : 'test') &&
      (!preparing || (erpPreparation(env) && result.preparation === true));
  } catch {
    return false;
  }
}

async function requestOrigin(
  env: CheckoutOriginEnv,
  action: string,
  payload: Record<string, unknown>,
) {
  const channelAdmin = action === 'admin-profile' || action === 'admin-orders' || action === 'channel-list' || action === 'channel-save' || action === 'catalog_admin_list' || action === 'catalog_save' || action === 'catalog_category_admin';
  const previewRead = erpCataloguePreview(env) &&
    ['catalog_list', 'catalog_detail', 'catalog_categories', 'catalog_admin_list', 'channel-list'].includes(action);
  const prepare = erpPreparation(env) &&
    ['catalog_save', 'catalog_category_admin', 'customer', 'customer-tax', 'admin-profile'].includes(action);
  const {url, headers} = originConnection(env, previewRead || prepare ? 'live' : erpCheckoutMode(env), channelAdmin);
  const path = channelAdmin || action === 'order-quote' || action === 'portal-orders' || action.startsWith('catalog_') || action === 'availability' ? 'reserve?view=' + action : action;
  const route = action === 'archive-update' || action === 'customer-tax' || action === 'authorize-draft' ? 'bind?view=' + action : path;
  const response = await fetch(url.origin + '/checkout/' + route, {
    method: 'POST', headers, body: JSON.stringify(payload), redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  if ((action === 'customer' || action === 'admin-profile' || action === 'reserve' || action === 'order-quote') && (response.status === 422 || response.status === 403) &&
      response.headers.get('content-type')?.includes('application/json')) throw new CustomerProfileError(response.status);
  if (response.status === 409) {
    if (action === 'order-quote' && response.headers.get('content-type')?.includes('application/json')) {
      const reason = await response.json() as {shipping?: string};
      if (reason.shipping === 'manual') throw new ManualShippingError();
    }
    return null;
  }
  if (channelAdmin && response.status === 422) throw new InvalidChannelPolicy();
  if (action === 'reserve' && response.status === 410) throw new CheckoutClosedError('Checkout is closed');
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
    throw new Error('ERP checkout origin HTTP ' + response.status);
  return await response.json() as Record<string, unknown>;
}

export async function checkoutAvailability(env: CheckoutOriginEnv, products?: string[]) {
  const result = await requestOrigin(env, 'availability', {products});
  const available = result?.available;
  if (!available || typeof available !== 'object' || Array.isArray(available))
    throw new Error('ERP checkout availability is missing');
  const stocks = new Map<string, number>();
  for (const [product, qty] of Object.entries(available)) {
    if (typeof qty !== 'number' || !Number.isSafeInteger(qty) || qty < 0)
      throw new Error('Invalid ERP checkout quantity');
    stocks.set(product, qty);
  }
  if (products?.some(product => !stocks.has(product)))
    throw new Error('ERP checkout availability is incomplete');
  const variants = new Map<string, string>();
  for (const [product, variant] of Object.entries(result.variants ?? {})) {
    if (!stocks.has(product) || typeof variant !== 'string' || !/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(variant))
      throw new Error('ERP checkout variant is invalid');
    variants.set(product, variant.split('/').pop()!);
  }
  return { stocks, variants };
}

export async function listChannelPolicies(env: CheckoutOriginEnv, filters: {q: string; mode: string; after: string}) {
  const result = await requestOrigin(env, 'channel-list', filters);
  if (!result || !Array.isArray(result.items) || (result.next !== null && typeof result.next !== 'string'))
    throw new Error('ERP channel stock page unavailable');
  return { items: result.items as ChannelPolicy[], next: result.next };
}

export async function saveChannelPolicy(env: CheckoutOriginEnv, policy: Pick<ChannelPolicy, 'item' | 'mode' | 'value' | 'revision'>) {
  const result = await requestOrigin(env, 'channel-save', policy);
  if (!result) return null;
  const saved = result.item as ChannelPolicy | undefined;
  if (!saved || saved.item !== policy.item || !channelModes.includes(saved.mode) || typeof saved.revision !== 'string')
    throw new Error('ERP channel stock acknowledgement missing');
  return saved;
}

export interface CheckoutQuoteLine {
  product: string;
  price: string;
  quantity: number;
  cents: number;
  name: string;
}

export async function fetchPortalQuote(env: CheckoutOriginEnv, payload: Record<string, unknown>) {
  const sums = await requestOrigin(env, 'order-quote', payload);
  if (!sums) return null;
  const fields = ['subtotal_cents', 'shipping_cents', 'tax_cents', 'total_cents', 'shipping_grams', 'parcel_count'];
  if (fields.some(key => typeof sums[key] !== 'number' || !Number.isSafeInteger(sums[key]) || Number(sums[key]) < 0) ||
      !sums.shipping_cents || !sums.shipping_grams || !sums.parcel_count || Number(sums.parcel_count) > 50 ||
      Number(sums.subtotal_cents) + Number(sums.shipping_cents) + Number(sums.tax_cents) !== sums.total_cents)
    throw new Error('ERP checkout quote did not balance');
  return Object.fromEntries(fields.map(key => [key, sums[key]]));
}

export async function reservePortalOrder(env: CheckoutOriginEnv, payload: Record<string, unknown>) {
  const result = await requestOrigin(env, 'reserve', payload);
  if (!result) return null;
  if (result.checkout_id !== payload.checkout_id) throw new Error('ERP checkout identity mismatch');
  if (result.previous && typeof result.previous === 'object' && 'invoice_id' in result.previous)
    return {previous: result.previous, invoice: null, quote: [], shipping: 0};
  if (typeof result.invoice === 'string' && /^in_[a-zA-Z0-9_]+$/.test(result.invoice))
    return {invoice: result.invoice, quote: [], shipping: 0};
  if (!Array.isArray(result.quote) || !result.quote.length || result.quote.length > 100)
    throw new Error('ERP order quote missing');
  const quote = result.quote as CheckoutQuoteLine[];
  if (quote.some(row => typeof row.product !== 'string' || typeof row.price !== 'string' ||
      typeof row.name !== 'string' || !Number.isSafeInteger(row.quantity) || row.quantity <= 0 ||
      !Number.isSafeInteger(row.cents) || row.cents < 0))
    throw new Error('Invalid ERP order quote');
  if (typeof result.shipping_cents !== 'number' || !Number.isSafeInteger(result.shipping_cents) || result.shipping_cents < 0)
    throw new Error('ERP checkout postage missing');
  return {invoice: null, quote, shipping: result.shipping_cents};
}

export async function authorizePortalDraft(env: CheckoutOriginEnv, checkout: string, buyer: string, customer: string) {
  const result = await requestOrigin(env, 'authorize-draft', {checkout_id: checkout, buyer, customer});
  if (!result || result.checkout_id !== checkout || result.buyer !== buyer || result.customer !== customer ||
      typeof result.native_contact !== 'boolean') throw new Error('ERP checkout ownership was not confirmed');
  return result.native_contact;
}

export async function portalOrders(env: CheckoutOriginEnv, payload: Record<string, unknown>, admin = false) {
  const result = await requestOrigin(env, admin ? 'admin-orders' : 'portal-orders', payload);
  if (!result) throw new Error('ERP order history unavailable');
  return result;
}

export async function updatePortalArchive(env: CheckoutOriginEnv, payload: Record<string, unknown>) {
  const result = await requestOrigin(env, 'archive-update', payload);
  if (!result || typeof result.archived !== 'boolean') throw new Error('ERP archive update pending');
}

export async function overdueCheckouts(env: CheckoutOriginEnv, after: string) {
  const page = await requestOrigin(env, 'overdue', {after});
  if (!Array.isArray(page?.rows)) throw new Error('ERP checkout list unavailable');
  return page.rows as {checkout_id:string; customer:string; invoice:string | null}[];
}

export async function callCheckoutOrigin(
  env: CheckoutOriginEnv, action: 'reserve' | 'bind' | 'paid' | 'void' | 'expire_unbound',
  payload: Record<string, unknown>,
) {
  const result = await requestOrigin(env, action, payload);
  if (!result) return false;
  if (action === 'reserve' ? result.checkout_id !== payload.checkout_id :
      action === 'bind' ? result.bound !== true : result.state !== (action === 'expire_unbound' ? 'void' : action))
    throw new Error('ERP checkout acknowledgement missing');
  return true;
}


export interface CheckoutRefundInput {
  checkout_id: string;
  invoice: string;
  customer: string;
  charge: string;
  currency: string;
  paid_at: string;
  amount_paid_cents: number;
  amount_refunded_cents: number;
  refunds: {id: string; amount_cents: number; created_at: string; balance_transaction?: string; booked_at?: string}[];
  review_failed_refunds?: string[];
}

export async function syncCheckoutRefund(env: CheckoutOriginEnv, evidence: CheckoutRefundInput) {
  const acknowledgement = await requestOrigin(env, 'paid?view=refund', {...evidence});
  if (!acknowledgement || typeof acknowledgement.order !== 'string' || !acknowledgement.order ||
      !['closed', 'unchanged'].includes(String(acknowledgement.stock)) ||
      !['posted', 'review', 'unchanged'].includes(String(acknowledgement.finance))) {
    throw new Error('ERP checkout refund acknowledgement missing');
  }
  const state = acknowledgement.state;
  // A later bank failure can change the financial state while ERP keeps a previous shipping stop.
  const partial = state === 'partially_refunded' && evidence.amount_refunded_cents < evidence.amount_paid_cents;
  const unchanged = state === 'unchanged' && evidence.amount_refunded_cents === 0;
  if (state !== 'refunded' && !partial && !unchanged) {
    throw new Error('ERP checkout refund state differs from the verified Stripe refund');
  }
}


export async function searchAdminCustomerAccounts(env: CheckoutOriginEnv, q: string): Promise<string[]> {
  const ids: string[] = [];
  let after = '';
  for (;;) {
    const page = await requestOrigin(env, 'admin-profile', {action: 'search', q, after});
    if (!Array.isArray(page?.accounts) || page.accounts.length > 200)
      throw new Error('ERP customer search unavailable');
    for (const id of page.accounts) {
      if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || id <= after)
        throw new Error('Invalid ERP customer search identity');
      ids.push(id);
      after = id;
    }
    if (page.next === null) return ids;
    if (page.accounts.length !== 200 || page.next !== after) throw new Error('Invalid ERP customer search cursor');
  }
}

export async function provisionCheckoutCustomer(
  env: CheckoutOriginEnv, customer: {
    user_id: string;
    stripe_customer_id: string;
    company_name: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string | null;
    tax_id: string;
    street: string;
    house_number: string;
    postal_code: string;
    city: string;
    country: string;
  }, operation?: { action: 'read' | 'update' | 'admin-update'; fields?: Record<string, string> },
) {
  const admin = operation?.action === 'admin-update';
  const result = await requestOrigin(env, admin ? 'admin-profile' : 'customer', {
    ...customer, ...operation, ...(admin && {action:'update'}),
  });
  if (!result || result.user_id !== customer.user_id || typeof result.customer !== 'string' || !result.customer)
    throw new Error('ERP customer acknowledgement missing');
  return result.profile as Record<string, unknown> | undefined;
}

export async function requestErpCatalog(
  env: CheckoutOriginEnv,
  action: 'catalog_list' | 'catalog_detail' | 'catalog_categories' | 'catalog_admin_list' | 'catalog_save' | 'catalog_category_admin',
  data: Record<string, unknown>,
) {
  return requestOrigin(env, action, data);
}


export async function syncErpCustomerVat(env: CheckoutOriginEnv, data: Record<string, unknown>) {
  const result = await requestOrigin(env, 'customer-tax', data);
  if (typeof result?.handled !== 'boolean') throw new Error('ERP VAT acknowledgement missing');
  return result.handled;
}
