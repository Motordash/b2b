import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { checkoutAvailability, erpFeatureEnabled, listChannelPolicies, requestErpCatalog, erpCheckoutMode } from '@b2b/types';
import checkout from '../src/routes/invoices.routes';
import admin, { connectionReport } from '../src/routes/admin/admin.routes';
import { ensureErpCustomer } from '../src/utils/erp-profile';
import stripeWorker from '../../stripe-service/src/index';
import webhooks from '../../stripe-service/src/routes/webhooks.routes';
import { checkoutStripeClient } from '../../stripe-service/src/services/checkout-settlement';
import { createInvoiceWithItems } from '../../stripe-service/src/services/invoice.service';
import type { Env as GatewayEnv } from '../src/types';
import type { Env as StripeEnv } from '../../stripe-service/src/types';

const mocks = vi.hoisted(() => ({account: vi.fn(), retrieve: vi.fn(), customer: vi.fn(), draft: vi.fn(),
  getUsers: vi.fn(), previous: vi.fn(), session: vi.fn(), write: vi.fn()}));
vi.mock('../../stripe-service/src/utils/stripe.utils', () => ({
  validateRequired: () => undefined,
  getStripeClient: () => ({accounts: {retrieve: mocks.account}, invoices: {retrieve: mocks.retrieve, create: mocks.draft},
    customers: {retrieve: mocks.customer}}),
}));
vi.mock('../src/middleware/auth', () => ({
  requireStripeCustomerMiddleware: async (c: any, next: any) => {
    c.set('user', {userId: buyer, stripeCustomerId: 'cus_fixture', email: 'account@example.invalid',
      role: 'customer', isVerified: true, ...mocks.session()}); await next();
  },
  adminMiddleware: async (c: any, next: any) => c.req.header('X-Fixture-Role') === 'admin' ? next() : c.json({}, 403),
}));
vi.mock('@b2b/db', () => ({createDb: () => ({})}));
vi.mock('@b2b/db/operations/users', () => ({getUsers: mocks.getUsers}));
vi.mock('@b2b/db/operations', async load => ({
  ...await load<typeof import('@b2b/db/operations')>(), getOrderByStripeInvoiceId: mocks.previous,
  createOrder: mocks.write, createCheckoutOrder: mocks.write, updateOrder: mocks.write,
}));
const buyer = '77777777-1111-4000-8000-012345678901';
const id = 'feedbeef-0123-4000-8000-012345678901';
const origin = 'https://b2b-erp.motordash.be';
const devOrigin = 'https://b2b-erp-test.motordash.be';
const live = {ENVIRONMENT:'production', ERP_CHECKOUT_LIVE_ENABLED:'true', ERP_CHECKOUT_ORIGIN:origin,
  ERPNEXT_ACCESS_CLIENT_ID:'fixture-gateway', ERPNEXT_ACCESS_CLIENT_SECRET:'fixture-access',
  ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN:'fixture-admin', ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT:'acct_LiveFixture',
  ERP_CHECKOUT_STRIPE_ACCOUNT:'acct_SandboxFixture', STRIPE_SECRET_KEY:'rk_live_fixture',
  STRIPE_WEBHOOK_SECRET:'whsec_fixture', ERP_CHECKOUT_PILOT_EMAIL:'only-sandbox@example.invalid',
} as unknown as GatewayEnv & StripeEnv;
const dev = {...live, ENVIRONMENT:'development' as const, ERP_CHECKOUT_LIVE_ENABLED:undefined,
  ERP_CHECKOUT_ORIGIN: devOrigin, STRIPE_SECRET_KEY:'sk_test_fixture'};
const invoice = {id:'in_fixture', object:'invoice', customer:'cus_fixture', status:'paid', livemode:true,
  currency:'eur', amount_paid:100, amount_remaining:0, paid_out_of_band:false,
  status_transitions:{paid_at:Math.floor(Date.now()/1000)},
  metadata:{source:'b2b_order',erp_checkout_id:id,erp_portal_order:'1'}};

afterEach(() => {vi.resetAllMocks(); vi.unstubAllGlobals()});

it('keeps production closed by default even if sandbox features were set', async () => {
  const disabled = {...live, ERP_CHECKOUT_LIVE_ENABLED:undefined};
  vi.stubGlobal('fetch', vi.fn());
  expect(erpFeatureEnabled(disabled, 'true')).toBe(false);
  await expect(checkoutAvailability(disabled)).rejects.toThrow();
  await expect(checkoutStripeClient(disabled)).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled(); expect(mocks.account).not.toHaveBeenCalled();
});

it.each([[live, devOrigin], [live,'http://127.0.0.1:8000'], [live,origin+'/other'], [dev,origin],
  [live,'https://b2b-erp.motordash.be.invalid'], [live,'https://user@b2b-erp.motordash.be'],
] as const)('refuses a cross-environment or noncanonical ERP origin', async (env, wrong) => {
  vi.stubGlobal('fetch', vi.fn());
  await expect(checkoutAvailability({...env, ERP_CHECKOUT_ORIGIN:wrong})).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it('requires both Access credentials and the separate channel secret for operator writes', async () => {
  vi.stubGlobal('fetch', vi.fn());
  await expect(checkoutAvailability({...live, ERPNEXT_ACCESS_CLIENT_SECRET:undefined})).rejects.toThrow();
  await expect(listChannelPolicies({...live, ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN:undefined}, {})).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([[live,'sk_test_wrong'],[dev,'sk_live_wrong'],[live,'pk_live_wrong']] as const)('refuses a wrong key before calling Stripe', async (env,key) => {
  await expect(checkoutStripeClient({...env, STRIPE_SECRET_KEY:key})).rejects.toThrow();
  expect(mocks.account).not.toHaveBeenCalled();
});
it('matches a dedicated configured account against Stripe in each mode', async () => {
  await expect(checkoutStripeClient({...live,ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT:undefined})).rejects.toThrow();
  expect(mocks.account).not.toHaveBeenCalled();
  mocks.account.mockResolvedValue({id:'acct_SandboxFixture'});
  await expect(checkoutStripeClient(live)).rejects.toThrow();
  await expect(checkoutStripeClient(dev)).resolves.toBeTruthy();
  mocks.account.mockResolvedValue({id:'acct_LiveFixture'});
  await expect(checkoutStripeClient(live)).resolves.toBeTruthy();
});

it('sends an ordinary verified production buyer to the native reservation even with all pilot flags absent', async () => {
  const api=vi.fn().mockResolvedValue(new Response(null,{status:409})); vi.stubGlobal('fetch',api);
  const cart={checkout_id:id,items:[{stripe_price_id:'erp_fixture',quantity:1,metadata:{product_id:'TP-FIX'}}]};
  const post=()=>checkout.request('/',{method:'POST', body:JSON.stringify(cart)},live);
  expect((await post()).status).toBe(409);
  expect(api.mock.calls[0][0]).toBe(origin+'/checkout/reserve');
  const req=api.mock.calls[0][1]; expect(req.redirect).toBe('manual');
  expect(req.headers['CF-Access-Client-Id']).toBe('fixture-gateway');
  expect(JSON.parse(req.body).portal.buyer).toBe(buyer);
  mocks.session.mockReturnValue({isVerified:false}); expect((await post()).status).toBe(403);
  mocks.session.mockReturnValue({role:'admin'}); expect((await post()).status).toBe(403);
  expect(api).toHaveBeenCalledOnce(); expect(mocks.write).not.toHaveBeenCalled();
});

it('uses authoritative native company-name matches for live admin searches', async () => {
  const api=vi.fn().mockResolvedValue(Response.json({accounts:[buyer],next:null})); vi.stubGlobal('fetch',api);
  mocks.getUsers.mockResolvedValue({users:[],total:0});
  expect((await admin.request('/users?search=Updated',{},live)).status).toBe(403);
  expect((await admin.request('/users?search=Updated',{headers:{'X-Fixture-Role':'admin'}},live)).status).toBe(200);
  expect(api.mock.calls[0][0]).toBe(origin+'/checkout/reserve?view=admin-profile');
  expect(api.mock.calls[0][1].headers['X-Checkout-Channel-Key']).toBe('fixture-admin');
  expect(mocks.getUsers.mock.calls[0][1].nativeSearch).toEqual({allCustomers:true,accounts:[],matches:[buyer]});
});

function event(object: any, mode=true, account?: string) {
  const ts=Math.floor(Date.now()/1000);
  const body=JSON.stringify({id:'evt_fixture', object:'event', type:'invoice.paid',livemode:mode,account,data:{object}});
  const signature=createHmac('sha256',live.STRIPE_WEBHOOK_SECRET).update(ts+'.'+body).digest('hex');
  return webhooks.request('/',{method:'POST',headers:{'stripe-signature':'t='+ts+',v1='+signature},body},live);
}
it('accepts a signed live invoice only when its account, mode and retrieved payment agree', async () => {
  const api=vi.fn().mockResolvedValue(Response.json({state:'paid'})); vi.stubGlobal('fetch',api);
  mocks.account.mockResolvedValue({id:'acct_LiveFixture'});
  expect((await event(invoice,false)).status).toBe(400);
  expect((await event({...invoice,livemode:false})).status).toBe(400);
  expect((await event(invoice,true,'acct_Another')).status).toBe(400);
  expect(mocks.retrieve).not.toHaveBeenCalled();
  mocks.retrieve.mockResolvedValueOnce({...invoice,livemode:false});
  expect((await event(invoice)).status).toBe(503); expect(api).not.toHaveBeenCalled();
  mocks.retrieve.mockResolvedValue(invoice);
  expect((await event(invoice,true,'acct_LiveFixture')).status).toBe(200);
  expect(api.mock.calls[0][0]).toBe(origin+'/checkout/paid');
  expect(mocks.previous).not.toHaveBeenCalled(); expect(mocks.write).not.toHaveBeenCalled();
});
it('holds pre-cutover unresolved invoices for reconciliation without another stock write', async () => {
  vi.stubGlobal('fetch',vi.fn());
  const old={...invoice,metadata:{source:'b2b_order'}};
  mocks.previous.mockResolvedValueOnce({stripe_status:'open'}).mockResolvedValueOnce({stripe_status:'paid'});
  expect((await event(old)).status).toBe(503);
  expect((await event(old)).status).toBe(200);
  expect(fetch).not.toHaveBeenCalled(); expect(mocks.write).not.toHaveBeenCalled();
});
it('requires a native company and matching live Stripe customer before creating a draft', async () => {
  mocks.account.mockResolvedValue({id:'acct_LiveFixture'});
  const request={checkout_id:id, portal_order:true,user_id:buyer,customer_id:'cus_fixture',
    items:[{stripe_price_id:'erp_fixture',unit_cents:100,quantity:1,metadata:{product_id:'TP-FIX'}}]};
  const api=vi.fn(); vi.stubGlobal('fetch',api);
  const owner={checkout_id:id,buyer,customer:'cus_fixture'};
  api.mockResolvedValueOnce(Response.json({...owner,native_contact:false}));
  await expect(createInvoiceWithItems(live,request)).rejects.toThrow();
  expect(mocks.customer).not.toHaveBeenCalled();
  api.mockResolvedValueOnce(Response.json({...owner,native_contact:true}));
  mocks.customer.mockResolvedValue({id:'cus_fixture',livemode:false,metadata:{userId:buyer}});
  await expect(createInvoiceWithItems(live,request)).rejects.toThrow();
  expect(mocks.draft).not.toHaveBeenCalled();
});

it('checks existing customer ownership through the signed internal Stripe binding before native provisioning', async () => {
  const account = {id:buyer, role:'customer', email:'existing@example.invalid', stripe_customer_id:'cus_fixture'} as any;
  const env = {...live, SERVICE_SECRET:'fixture-internal'};
  const binding = vi.fn((request: Request) => stripeWorker.fetch(request, env));
  const gateway = {...env, STRIPE_SERVICE:{fetch:binding}} as unknown as GatewayEnv;
  const api=vi.fn().mockResolvedValue(Response.json({user_id:buyer,customer:'NATIVE',
    profile:{profile_source:'erpnext',can_edit_company:true}}));
  vi.stubGlobal('fetch',api); mocks.account.mockResolvedValue({id:'acct_LiveFixture'});
  mocks.customer.mockResolvedValueOnce({id:'cus_fixture',livemode:true,metadata:{userId:'other'}});
  await expect(ensureErpCustomer(gateway,account)).rejects.toThrow();
  expect(api).not.toHaveBeenCalled();
  mocks.customer.mockResolvedValue({id:'cus_fixture',livemode:true,metadata:{userId:buyer}});
  await ensureErpCustomer(gateway,account);
  expect(api.mock.calls[0][0]).toBe(origin+'/checkout/customer');
  expect(account.profile_source).toBe('erpnext');
});

const connectionsPath = '/checkout/connections';
const adminHeaders = {headers: {'X-Fixture-Role': 'admin'}};

function connectionsFixture(options: Partial<StripeEnv> = {}, installed?: object) {
  const env = {...live, ERP_CHECKOUT_LIVE_ENABLED: 'false', SERVICE_SECRET: 'fixture-internal'};
  const stripe = {...env, ERPNEXT_ACCESS_CLIENT_ID: 'fixture-stripe', ...options};
  const binding = vi.fn((request: Request) => stripeWorker.fetch(request, stripe));
  const gateway = {...env, STRIPE_SERVICE: {fetch: binding}} as unknown as GatewayEnv;
  const api = vi.fn(async (url: string, init: RequestInit) => {
    const role = url.endsWith('/reserve?view=readiness') ? 'gateway' : 'stripe';
    const headers = new Headers(init.headers);
    const valid = headers.get('CF-Access-Client-Id') === 'fixture-' + role &&
      headers.get('X-Checkout-Channel-Key') === (role === 'gateway' ? 'fixture-admin' : null);
    return valid ? Response.json({mode: 'production', role, ...installed}) : new Response(null, {status: 403});
  });
  vi.stubGlobal('fetch', api);
  mocks.account.mockResolvedValue({id: 'acct_LiveFixture'});
  return {gateway, api, binding};
}

it('checks both authenticated ERP legs and the Stripe account with sales still disabled', async () => {
  const {gateway, api, binding} = connectionsFixture();
  expect((await admin.request(connectionsPath, {}, gateway)).status).toBe(403);
  expect(binding).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
  const result = await admin.request(connectionsPath, adminHeaders, gateway);
  expect(result.status).toBe(200);
  expect(result.headers.get('Cache-Control')).toBe('no-store');
  expect(await result.json()).toEqual({environment: 'production', liveEnabled: false, checks: {
    gatewayErp: true, stripeErp: true, stripeAccount: true, signingSecretConfigured: true, switchesMatch: true,
  }});
  expect(api.mock.calls.map(([url]) => url).sort()).toEqual([
    origin + '/checkout/bind?view=readiness', origin + '/checkout/reserve?view=readiness',
  ]);
  for (const [, init] of api.mock.calls) {
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.redirect).toBe('manual');
  }
  expect(mocks.account).toHaveBeenCalledOnce();
  expect(mocks.draft).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
  await expect(checkoutAvailability(gateway)).rejects.toThrow();
});

it.each([dev, live])('rejects direct unauthenticated Stripe connection checks', async env => {
  const response = await stripeWorker.fetch(new Request('https://internal' + connectionsPath), env);
  expect(response.status).toBe(403);
  expect(mocks.account).not.toHaveBeenCalled();
});

it.each([
  [{ERP_CHECKOUT_LIVE_ENABLED: 'true'}, 'switchesMatch'],
  [{ERP_CHECKOUT_ORIGIN: devOrigin}, 'stripeErp'],
  [{ERPNEXT_ACCESS_CLIENT_ID: 'fixture-gateway'}, 'stripeErp'],
  [{STRIPE_SECRET_KEY: 'sk_test_fixture'}, 'stripeAccount'],
  [{ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT: 'acct_Other'}, 'stripeAccount'],
  [{STRIPE_WEBHOOK_SECRET: ''}, 'signingSecretConfigured'],
  [{SERVICE_SECRET: 'different'}, 'switchesMatch'],
  [{ENVIRONMENT: 'development'}, 'switchesMatch'],
] as const)('reports a bad %s connection without leaking credentials', async (options, field) => {
  const {gateway} = connectionsFixture(options);
  const result = await admin.request(connectionsPath, adminHeaders, gateway);
  expect(result.status).toBe(503);
  const data = await result.json() as {checks: Record<string, boolean>};
  expect(data.checks[field]).toBe(false);
  expect(JSON.stringify(data)).not.toMatch(/fixture|acct_|whsec_|rk_live/i);
});

it('rejects a redirect, a reversed ERP role, an incorrect site and an unavailable binding', async () => {
  const {gateway, api, binding} = connectionsFixture();
  for (const invalid of [Response.redirect(devOrigin), Response.json({mode: 'production', role: 'stripe'}),
    Response.json({mode: 'test', role: 'gateway'}), new Response('Access login')]) {
    api.mockResolvedValueOnce(invalid);
    const result = await admin.request(connectionsPath, adminHeaders, gateway);
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({checks: {gatewayErp: false, stripeErp: true}});
  }
  binding.mockRejectedValueOnce(new Error('private token'));
  const result = await admin.request(connectionsPath, adminHeaders, gateway);
  expect(result.status).toBe(503);
  expect(await result.text()).not.toContain('private token');
});

const installedApp = {mode: 'installed', app: 'b2b_checkout', version: '0.2.0', commerce: false};

it('verifies the installation through both workers without satisfying native checkout readiness', async () => {
  const {gateway, api} = connectionsFixture({}, installedApp);
  const report = await connectionReport(gateway, true);
  expect(report.liveEnabled).toBe(false);
  expect(Object.values(report.checks).every(Boolean)).toBe(true);
  expect(api).toHaveBeenCalledTimes(2);
  expect((await admin.request(connectionsPath, adminHeaders, gateway)).status).toBe(503);
  expect((await connectionReport({...gateway, ERP_CHECKOUT_LIVE_ENABLED: 'true'}, true)).checks.gatewayErp).toBe(false);
  await expect(checkoutAvailability(gateway)).rejects.toThrow();
  expect(mocks.write).not.toHaveBeenCalled();
  expect(mocks.draft).not.toHaveBeenCalled();
});

it.each([{version:'0.1.0'}, {app:'other'}, {commerce:true}, {mode:'test'}, {role:'other'}])(
  'rejects a mismatched installation response %s', async mismatch => {
    const {gateway} = connectionsFixture({}, {...installedApp, ...mismatch});
    const {checks} = await connectionReport(gateway, true);
    expect(checks.gatewayErp).toBe(false);
    expect(checks.stripeErp).toBe(false);
  });

it('protects the internal Stripe installation check', async () => {
  const res = await stripeWorker.fetch(new Request('https://internal/checkout/installation'), live);
  expect(res.status).toBe(403);
  expect(mocks.account).not.toHaveBeenCalled();
});

it('allows a protected native catalogue without enabling sales or any catalogue write', async () => {
  const {gateway, api} = connectionsFixture();
  const env = {...gateway, PORTAL_STAGE: 'catalogue'};
  expect(erpCheckoutMode(env)).toBeUndefined();
  expect(erpFeatureEnabled(env, 'true')).toBe(false);
  api.mockResolvedValueOnce(Response.json({products: [], total: 0}));
  await expect(requestErpCatalog(env, 'catalog_list', {limit: 1})).resolves.toMatchObject({total: 0});
  expect(api.mock.calls[0][0]).toBe(origin + '/checkout/reserve?view=catalog_list');
  expect(new Headers(api.mock.calls[0][1].headers).get('X-Checkout-Channel-Key')).toBeNull();
  api.mockResolvedValueOnce(Response.json({products: [], total: 0}));
  await requestErpCatalog(env, 'catalog_admin_list', {limit: 1});
  expect(new Headers(api.mock.calls[1][1].headers).get('X-Checkout-Channel-Key')).toBe('fixture-admin');
  await expect(requestErpCatalog(env, 'catalog_save', {})).rejects.toThrow();
  await expect(requestErpCatalog(env, 'catalog_category_admin', {op: 'delete'})).rejects.toThrow();
  await expect(requestErpCatalog({...env, PORTAL_STAGE: 'preview'}, 'catalog_list', {})).rejects.toThrow();
  await expect(checkoutAvailability(env)).rejects.toThrow();
  expect(api).toHaveBeenCalledTimes(2);
});

it.each(['preparation', 'erp'])('isolates missing and unavailable contacts on the %s user list', async stage => {
  const env = {...live, PORTAL_STAGE:stage, ERP_CHECKOUT_LIVE_ENABLED:stage === 'erp' ? 'true':'false'};
  const account = {role:'customer', email:'old@example.invalid', stripe_customer_id:'cus_fixture',
    company_name:'Registration', password_hash:'hidden', is_verified:0};
  mocks.getUsers.mockResolvedValue({users:[
    {...account,id:buyer}, {...account,id}, {...account,id:'unavailable'},
    {...account,id:'forbidden'}, {...account,id:'admin',role:'admin'},
  ], total:5});
  const api = vi.fn(async (_url, init) => {
    const {user_id} = JSON.parse(init.body);
    if (user_id === id) return new Response(null,{status:409});
    if (user_id === 'forbidden') return Response.json({code:'profile/forbidden'},{status:403});
    if (user_id === 'unavailable') throw new Error('ERP unavailable');
    return Response.json({user_id,customer:'ERP',profile:{
      profile_source:'erpnext',can_edit_company:true,company_name:'Native',
    }});
  });
  vi.stubGlobal('fetch',api);
  expect((await admin.request('/users',{},env)).status).toBe(403);
  const response = await admin.request('/users?page=1&limit=25',{headers:{'X-Fixture-Role':'admin'}},env);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  const data = await response.json() as any;
  expect(data.pagination.total).toBe(5);
  expect(data.users[0]).toMatchObject({profile_source:'erpnext',company_name:'Native'});
  for (const user of data.users.slice(1,4)) {
    expect(user).toMatchObject({profile_source:'registration',company_name:'Registration',can_edit_company:false,is_verified:0});
  }
  expect(data.users[4].profile_source).toBeUndefined();
  expect(JSON.stringify(data)).not.toContain('hidden');
  expect(api).toHaveBeenCalledTimes(4);
  for (const [url, init] of api.mock.calls) {
    expect(url).toBe(origin+'/checkout/customer');
    expect(JSON.parse(init.body).action).toBe('read');
  }
});

it('does not report a database failure as an empty list or leak internal details', async () => {
  mocks.getUsers.mockRejectedValue(new Error('private database details'));
  const response = await admin.request('/users',{headers:{'X-Fixture-Role':'admin'}},live);
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({code:'admin/fetch-users-failed'});
});
