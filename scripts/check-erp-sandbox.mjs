// Fixed test host and fixture. Never log credentials, tokens or invoice contents.
import assert from 'node:assert/strict';

const base = 'https://b2b-api-gateway-dev.benkee-sauter.workers.dev';
const connections = '/admin/checkout/connections';

async function request(path, token, body, status = 200) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token})},
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, status, path + ' returned HTTP ' + response.status);
  if (status === 200) return response.json();
}

async function login(role) {
  const email = process.env['TEST_' + role + '_EMAIL'];
  const password = process.env['TEST_' + role + '_PASSWORD'];
  assert.ok(email && password, 'Missing test credentials for ' + role);
  const session = await request('/auth/login', null, {email, password});
  assert.ok(session.accessToken, 'Missing test session');
  return session.accessToken;
}

const [customer, admin] = await Promise.all([login('CUSTOMER'), login('ADMIN')]);
const [connection, article, history, adminHistory] = await Promise.all([
  request(connections, admin),
  request('/api/products/erp-stripe-test-fixture', customer),
  request('/api/invoices', customer),
  request('/admin/invoices', admin),
  request(connections, customer, null, 403),
  request(connections, null, null, 401),
]);
assert.deepEqual(connection, {
  environment: 'development', liveEnabled: false,
  checks: {gatewayErp: true, stripeErp: true, stripeAccount: true,
    signingSecretConfigured: true, switchesMatch: true},
});
assert.equal(article.stock_source, 'erpnext');
assert.ok(history.invoices.some(invoice => invoice.erp_invoice), 'Expected a native fixture invoice');
assert.equal(adminHistory.success, true);
const lines = [{product: article.id, price: article.stripe_price_id, quantity: 1}];
const [quote] = await Promise.all([
  request('/api/invoices/quote', customer, {country: 'BE', zip_code: '1000', lines}),
  request('/api/invoices/quote', customer, {country: 'BE', lines}, 422),
  request('/api/invoices/quote', customer, {country: 'NL', lines}, 409),
]);
assert.equal(quote.subtotal_cents, 999);
assert.equal(quote.shipping_grams, 1000);
assert.equal(quote.parcel_count, 1);
assert.ok(Number.isSafeInteger(quote.shipping_cents) && quote.shipping_cents > 0);
assert.equal(quote.tax_cents, Math.round((999 + quote.shipping_cents) * 21 / 100));
assert.equal(quote.total_cents, 999 + quote.shipping_cents + quote.tax_cents);
console.log('Belgian test quote (cents)', quote.shipping_cents, quote.tax_cents, quote.total_cents);
console.log('PASS: test identities, role restrictions, ERP stock, invoice history and Belgian quote. No order submitted.');
