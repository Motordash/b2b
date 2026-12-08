import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import admin from '../src/routes/admin/admin.routes';

const db = vi.hoisted(() => ({getUserById:vi.fn(), getUserByEmail:vi.fn(), getUsers:vi.fn(), updateUser:vi.fn()}));
vi.mock('@b2b/db/operations/users', () => db);
vi.mock('@b2b/db', () => ({createDb: () => ({})}));
vi.mock('../src/middleware/auth', () => ({
  adminMiddleware: async (c:any, next:any) => c.req.header('X-Test-Role') === 'admin' ? next() : c.json({},403),
}));
const email = 'approved@example.invalid';
const env = {ENVIRONMENT:'development', ERP_CUSTOMER_PROFILE_EMAILS:email,
  ERP_CHECKOUT_ORIGIN:'http://127.0.0.1:8000', ERP_CHECKOUT_TOKEN:'gateway-test', ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN:'only-admin'} as any;
const user = {id:'buyer', email, role:'customer', stripe_customer_id:'cus_native', is_active:1, company_name:'Old D1', password_hash:'never'};
const profile = {profile_source:'erpnext', can_edit_company:false, company_name:'Native Motors', address_city:'Gent'};
function request(method:string, path:string, data?:unknown, actor='admin') {
  return admin.request(path,{method,headers:{'X-Test-Role':actor,'Content-Type':'application/json'},body:JSON.stringify(data)},env);
}
beforeEach(() => {
  db.getUserById.mockResolvedValue({...user});
  db.getUserByEmail.mockResolvedValue({...user});
  db.getUsers.mockResolvedValue({users:[{...user}],total:1});
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({user_id:'buyer',customer:'erp-company',profile})));
});
afterEach(() => {vi.resetAllMocks(); vi.unstubAllGlobals()});

it('lists and searches by current native names and keeps the response free of login fields', async () => {
  const result = await request('GET','/users?search=Native');
  expect(result.status).toBe(200);
  expect(db.getUsers.mock.calls[0][1].nativeSearch).toEqual({accounts:['buyer'],matches:['buyer']});
  const payload:any = await result.json();
  expect(payload.users[0]).toMatchObject({company_name:'Native Motors',address_city:'Gent'});
  expect(payload.users[0]).not.toHaveProperty('password_hash');
  await request('GET','/users?search=Old');
  expect(db.getUsers.mock.calls[1][1].nativeSearch.matches).toEqual([]);
  const detail:any=await (await request('GET','/users/buyer')).json();
  expect(detail.user.company_name).toBe('Native Motors');
});

it('uses only the admin ERP write path and the identity loaded from the account', async () => {
  expect((await request('PUT','/users/buyer',{address_city:'Gent',email:'foreign@example.invalid',user_id:'other'})).status).toBe(200);
  const [url, options] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe(env.ERP_CHECKOUT_ORIGIN+'/checkout/reserve?view=admin-profile');
  expect((options!.headers as any)['X-Checkout-Channel-Key']).toBe('only-admin');
  expect(JSON.parse(options!.body as string)).toMatchObject({action:'update',user_id:'buyer',email,fields:{address_city:'Gent'}});
  expect(db.updateUser).not.toHaveBeenCalled();
});
it('rejects mixed edits and non-admins before either write', async () => {
  expect((await request('PUT','/users/buyer',{address_city:'x',is_verified:1})).status).toBe(422);
  expect((await request('PUT','/users/buyer',{address_city:'x'},'customer')).status).toBe(403);
  expect(db.updateUser).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it('can revoke an account while ERP is offline without returning an obsolete company profile', async () => {
  vi.mocked(fetch).mockRejectedValue(new Error('offline'));
  db.updateUser.mockResolvedValue({...user,is_active:0});
  const result = await request('PUT','/users/buyer',{is_active:0});
  expect(result.status).toBe(200);
  const payload:any=await result.json();
  expect(payload.profile_unavailable).toBe(true);
  expect(payload.user.is_active).toBe(0);
  expect(payload.user).not.toHaveProperty('company_name');
});
