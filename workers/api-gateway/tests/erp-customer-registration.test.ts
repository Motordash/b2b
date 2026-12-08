import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import auth from '../src/routes/auth.routes';

const stubs = vi.hoisted(() => ({
  getUserByEmail: vi.fn(),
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
