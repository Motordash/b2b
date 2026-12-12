import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import auth from '../src/routes/auth.routes';

const stubs = vi.hoisted(() => ({
  getUserByEmail: vi.fn(), getUserById: vi.fn(), getSessionById: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUserById: vi.fn(),
  createSession: vi.fn(),
  stripe: vi.fn(),
  verifyPassword: vi.fn(),
}));
vi.mock('@b2b/db', () => ({createDb: () => ({})}));
vi.mock('@b2b/db/operations', () => stubs);
vi.mock('../src/utils/service-calls', () => ({callService: stubs.stripe}));
vi.mock('../src/utils/password', () => ({
  validateEmail: () => true,
  validatePassword: () => ({valid: true}),
  hashPassword: () => 'synthetic-hash',
  verifyPassword: stubs.verifyPassword,
}));
vi.mock('../src/utils/jwt', () => ({
  extractBearerToken: () => 'fixture', verifyAccessToken: () => ({uid:'account-1',sessionId:'session'}),
  createAccessToken: () => 'test-access-token',
  createRefreshToken: () => 'test-refresh-token',
}));

const email = 'b2b-customer-sandbox@example.invalid';
const env = {
  ENVIRONMENT: 'development',
  ERP_CUSTOMER_PILOT_EMAIL: email,
  ERP_CHECKOUT_ORIGIN: 'http://127.0.0.1:8000',
  ERP_CHECKOUT_TOKEN: 'synthetic',
};
const profile = {
  email, password: 'synthetic-password', company_name: 'Sandbox Company', first_name: 'ERP', last_name: 'Test',
  btw_number: 'SANDBOX-ONLY',
  address: {street:'Teststraat', house_number:'2', postal_code:'1000', city:'Brussel', country:'BE'},
};

function request(path: string) {
  return auth.request(path, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(profile),
  }, env);
}

beforeEach(() => {
  vi.resetAllMocks();
  stubs.createUser.mockImplementation(async (_db, user) => user);
  stubs.stripe.mockResolvedValue({data:{success:true, data:{customer_id:'cus_sandbox'}}});
});
afterEach(() => vi.unstubAllGlobals());

it('links the native ERP customer after persisting the Stripe ID and before starting a session', async () => {
  const provision = vi.fn(async (_url, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({email, stripe_customer_id:'cus_sandbox', company_name:'Sandbox Company'});
    expect(body).not.toHaveProperty('password');
    expect(body).not.toHaveProperty('password_hash');
    expect(stubs.updateUser).toHaveBeenCalledWith({}, body.user_id, {stripe_customer_id:'cus_sandbox'});
    expect(stubs.createSession).not.toHaveBeenCalled();
    return Response.json({user_id:body.user_id, customer:'ERP-CUSTOMER'});
  });
  vi.stubGlobal('fetch', provision);
  expect((await request('/register')).status).toBe(200);
  expect(provision).toHaveBeenCalledOnce();
  expect(stubs.createSession).toHaveBeenCalledOnce();
});

it('keeps the existing Stripe customer after ERP downtime and retries only ERP on authenticated login', async () => {
  const provision = vi.fn(async (_url, init: RequestInit) =>
    Response.json({user_id:JSON.parse(String(init.body)).user_id, customer:'ERP-CUSTOMER'}));
  provision.mockResolvedValueOnce(new Response(null,{status:503}));
  vi.stubGlobal('fetch', provision);
  const registration = await request('/register');
  expect(registration.status).toBe(503);
  expect(await registration.json()).toMatchObject({code:'auth/erp-customer-pending'});
  expect(stubs.deleteUserById).not.toHaveBeenCalled();
  expect(stubs.createSession).not.toHaveBeenCalled();

  const savedUser = stubs.createUser.mock.calls[0][1];
  stubs.getUserByEmail.mockResolvedValue({...savedUser, stripe_customer_id:'cus_sandbox'});
  stubs.verifyPassword.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect((await request('/login')).status).toBe(401);
  expect(provision).toHaveBeenCalledOnce();
  expect((await request('/login')).status).toBe(200);
  expect(provision).toHaveBeenCalledTimes(2);
  expect(stubs.stripe).toHaveBeenCalledOnce();
  expect(stubs.createSession).toHaveBeenCalledOnce();
});

it('derives profile identity from the authenticated account and sends edits only to ERP', async () => {
  const account = { ...profile, id:'account-1', stripe_customer_id:'cus_native', role:'customer', is_active:1 };
  stubs.getUserById.mockResolvedValue(account);
  stubs.getSessionById.mockResolvedValue({user_id:account.id, expires_at:'2099-01-01'});
  const request = vi.fn(async (_url, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    expect(body.user_id).toBe(account.id);
    expect(body.stripe_customer_id).toBe(account.stripe_customer_id);
    expect(body.fields).toEqual({address_city:'Brugge'});
    return Response.json({user_id:account.id,customer:'ERP-A',profile:{
      profile_source:'erpnext',can_edit_company:true,address_city:'Brugge',role:'admin',
    }});
  });
  vi.stubGlobal('fetch',request);
  const response = await auth.request('/profile', {method:'PATCH', headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},
    body:JSON.stringify({user_id:'foreign',stripe_customer_id:'cus_foreign',address:{city:'Brugge'}})}, {...env,ERP_CUSTOMER_PROFILE_EMAILS:email});
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({user:{role:'customer',address_city:'Brugge',profile_source:'erpnext'}});
  expect(stubs.updateUser).not.toHaveBeenCalled();
  stubs.getSessionById.mockResolvedValue({user_id:'foreign',expires_at:'2099-01-01'});
  expect((await auth.request('/profile', {headers:{Authorization:'Bearer fixture'}},{...env,ERP_CUSTOMER_PROFILE_EMAILS:email})).status).toBe(401);
  expect(request).toHaveBeenCalledTimes(1);
});

it('links a private production registration before welcome mail and the operator notification', async () => {
  const send = vi.fn();
  const production = {ENVIRONMENT:'production', PORTAL_STAGE:'preparation', ERP_CHECKOUT_LIVE_ENABLED:'false',
    ERP_CHECKOUT_ORIGIN:'https://b2b-erp.motordash.be', ERPNEXT_ACCESS_CLIENT_ID:'gateway',
    ERPNEXT_ACCESS_CLIENT_SECRET:'fixture', EMAIL_QUEUE:{send}};
  stubs.stripe.mockImplementation(async (_binding, _secret, req) => {
    if (req.path === '/customers') return {ok:true,data:{success:true,data:{customer_id:'cus_native'}}};
    if (req.path === '/customers/verify-erp-account') return {ok:true,data:{...req.body,verified:true}};
    return {ok:true};
  });
  const register = vi.fn(async (url, init) => {
    const body = JSON.parse(init.body);
    expect(url).toBe(production.ERP_CHECKOUT_ORIGIN+'/checkout/customer');
    expect(send).not.toHaveBeenCalled();
    expect(body).toMatchObject({stripe_customer_id:'cus_native',tax_id:profile.btw_number,company_name:profile.company_name});
    return Response.json({user_id:body.user_id,customer:'ERP',profile:{profile_source:'erpnext',can_edit_company:true}});
  });
  vi.stubGlobal('fetch',register);
  const response = await auth.request('/register',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(profile)}, production);
  expect(response.status).toBe(200);
  expect(stubs.createUser.mock.calls[0][1].is_verified).toBe(0);
  expect(register).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledWith(expect.objectContaining({type:'welcome',email}));
  expect(stubs.stripe.mock.calls.map(call=>call[2].path)).toEqual([
    '/customers','/customers/verify-erp-account','/notifications/user/registered']);
});
