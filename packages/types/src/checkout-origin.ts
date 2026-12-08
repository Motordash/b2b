export interface CheckoutOriginEnv {
  ENVIRONMENT: string;
  ERP_CHECKOUT_ORIGIN?: string;
  ERP_CHECKOUT_TOKEN?: string;
  ERPNEXT_ACCESS_CLIENT_ID?: string;
  ERPNEXT_ACCESS_CLIENT_SECRET?: string;
}

export class CheckoutClosedError extends Error {}

async function requestOrigin(
  env: CheckoutOriginEnv,
  action: string,
  payload: Record<string, unknown>,
) {
  const origin = env.ERP_CHECKOUT_ORIGIN;
  if (env.ENVIRONMENT !== 'development' || !origin)
    throw new Error('ERP checkout is unavailable');
  const url = new URL(origin);
  const local = url.protocol === 'http:' && url.hostname === '127.0.0.1';
  const remote = url.origin === 'https://b2b-erp-test.motordash.be';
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
  const path = action === 'availability' ? 'reserve?view=availability' : action;
  const response = await fetch(url.origin + '/checkout/' + path, {
    method: 'POST', headers, body: JSON.stringify(payload), redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 409) return null;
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
  return stocks;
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
  },
) {
  const result = await requestOrigin(env, 'customer', customer);
  if (!result || result.user_id !== customer.user_id || typeof result.customer !== 'string' || !result.customer)
    throw new Error('ERP customer acknowledgement missing');
}
