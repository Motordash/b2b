import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
const worker=path=>import(resolve(process.env.B2B_BUILD,path)).then(m=>m.default);
const edge=await worker('maintenance/index.mjs');
const origin='https://4tparts.com';
const code=randomBytes(10).toString('hex').toUpperCase();
const key=randomBytes(32).toString('hex');
const mac=s=>createHmac('sha256',key).update(s).digest('hex');
let api;
const env={SESSION_KEY:key,CODE_MAC:mac('code:'+code),PORTAL_PROXY_KEY:'private',
  ATTEMPTS:{limit:async()=>({success:true})},GATEWAY:{fetch:async r=>{api=r;return Response.json({ok:true});}}};
const send=(path,options={},runtime=env)=>edge.fetch(new Request(origin+path,options),runtime);
function login(value=code,from=origin,e=env) {
  const body='code='+encodeURIComponent(value);
  return send('/_access',{method:'POST',body,headers:{'Origin':from,'CF-Connecting-IP':'192.0.2.1',
    'Content-Type':'application/x-www-form-urlencoded','Content-Length':String(body.length)}},e);
}
test('maintenance protects pages and direct asset links in four languages',async()=>{
  for(const path of ['/','/admin','/checkout','/auth','/index.html','/assets/index.js','/products?code='+code]){
    const r=await send(path);assert.equal(r.status,503);const html=await r.text();
    assert.ok(html.includes('4Tparts is in onderhoud') && html.includes('Toegangscode') && !html.includes('id="app"'));
    assert.ok(!html.includes(code) && !html.includes('{{'));
  }
  for(const lang of ['fr','de','en','nl']) assert.equal((await send('/?lang='+lang)).headers.get('Content-Language'),lang);
  assert.equal((await send('/_portal/api/products')).status,403);
  assert.equal((await send('/',{},{})).status,503);
});
test('incorrect code, other site, no limiter or rate limited',async()=>{
  assert.equal((await login('00000000000000000000')).status,403);
  assert.equal((await login(code,'https://example.org')).status,403);
  assert.equal((await login(code,origin,{...env,ATTEMPTS:null})).status,503);
  assert.equal((await login(code,origin,{...env,ATTEMPTS:{limit:async()=>({success:false})}})).status,429);
});
test('valid code opens normal login. Expired and tampered sessions fail closed',async()=>{
  const r=await login(code.toLowerCase().match(/.{4}/g).join('-'));assert.equal(r.status,303);
  assert.equal(r.headers.get('Location'),'/auth');const set=r.headers.get('Set-Cookie');
  assert.match(set,/HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=28800/);
  const cookie=set.split(';')[0];
  const page=await send('/auth',{headers:{cookie}});
  assert.equal(page.status,200);assert.match(page.headers.get('Cache-Control'),/no-store/);
  const html=await page.text();assert.ok(html.includes('id="app"'));
  const url=html.match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
  assert.equal((await send(url)).status,503);
  assert.equal((await send(url,{headers:{cookie}})).status,200);
  const expired=String(Math.floor(Date.now()/1000)-1);
  for(const bad of [cookie+'x','__Host-4tp_access='+expired+'.'+mac('session:'+expired),cookie.replace(/\d{10}/,'1900000000')])
    assert.equal((await send('/checkout',{headers:{cookie:bad}})).status,503);
  assert.equal((await send('/_portal/auth/login',{method:'POST',headers:{cookie,origin:'https://other.invalid'}})).status,403);
  const answer=await send('/_portal/api/products?limit=2',{headers:{cookie,'X-Portal-Proxy':'forged',Authorization:'Bearer fixture'}});
  assert.equal(answer.status,200);assert.equal(api.url,'https://gateway.internal/api/products?limit=2');
  assert.equal(api.headers.get('X-Portal-Proxy'),'private');assert.equal(api.headers.get('Cookie'),null);
  assert.equal(api.headers.get('Authorization'),'Bearer fixture');
  const loginBody=JSON.stringify({email:'fixture@example.invalid',password:'test fixture'});
  const post=await send('/_portal/auth/login',{method:'POST',body:loginBody,headers:{cookie,origin,'Content-Type':'application/json'}});
  assert.equal(post.status,200);assert.equal(api.method,'POST');assert.equal(await api.text(),loginBody);
  assert.equal(api.headers.get('Cookie'),null);
  await send('/_portal/internal/4tparts/connection-status',{headers:{cookie,'X-Release-Check':key}});
  assert.equal(api.headers.get('X-Release-Check'),null);
  const close=await send('/_exit',{method:'POST',headers:{cookie,origin}});
  assert.match(close.headers.get('Set-Cookie'),/Max-Age=0/);
});
test('direct gateway, registration, ordering and administration writes blocked',async()=>{
  const gate=await worker('api-gateway/production.mjs');
  const vars={PORTAL_STAGE:'preview',PORTAL_PROXY_KEY:'private',ERP_CHECKOUT_LIVE_ENABLED:'false'};
  for (const path of ['/admin/users','/auth/login','/api/invoices','/api/products','/admin/checkout/connections'])
    assert.equal((await gate.fetch(new Request(origin+path),vars)).status,503);
  for (const path of ['/api/invoices','/auth/register','/admin/users/one/verify','/api/commerce/operator/channel-stock'])
    assert.equal((await gate.fetch(new Request(origin+path,{method:'POST',headers:{'X-Portal-Proxy':'private'}}),vars)).status,503);
});
test('browser cannot read live Stripe operator check',async()=>{
  const service=await worker('stripe-service/production.mjs');
  const req=new Request(origin+'/internal/4tparts/stripe-status');
  assert.equal((await service.fetch(req,{})).status,404);
  assert.equal((await service.fetch(req,{RELEASE_CHECK_KEY:'private'})).status,404);
});

test('installation probe is private and disabled outside the protected preview', async()=>{
  const gate=await worker('api-gateway/production.mjs');
  const vars={ENVIRONMENT:'production',PORTAL_STAGE:'preview',RELEASE_CHECK_KEY:key,ERP_CHECKOUT_LIVE_ENABLED:'false'};
  const url=origin+'/internal/4tparts/connection-status';
  const headers={'X-Release-Check':key};
  for(const opts of [{},{headers:{'X-Release-Check':'a'.repeat(64)}},{method:'POST',headers},
    {headers:{...headers,'X-Portal-Proxy':'private'}}])
    assert.equal((await gate.fetch(new Request(url,opts),vars)).status,404);
  for (const opts of [{ENVIRONMENT:'development'},{PORTAL_STAGE:'erp'},{ERP_CHECKOUT_LIVE_ENABLED:'true'}])
    assert.equal((await gate.fetch(new Request(url,{headers}),{...vars,...opts})).status,404);
});

test('protected ERP catalogue keeps login, admin roles and the sales lock separate', async()=>{
  const gate=await worker('api-gateway/production.mjs');
  const vars={ENVIRONMENT:'production',ALLOWED_ORIGINS:origin,PORTAL_STAGE:'catalogue',PORTAL_PROXY_KEY:'private',ERP_CHECKOUT_LIVE_ENABLED:'false'};
  const headers={'X-Portal-Proxy':'private'};
  for(const path of ['/api/products','/api/categories','/api/commerce/operator/catalog','/api/commerce/operator/channel-stock']){
    assert.equal((await gate.fetch(new Request(origin+path),vars)).status,503);
    const result=await gate.fetch(new Request(origin+path,{headers}),vars);
    assert.ok([401,403].includes(result.status),path+' returned '+result.status);
  }
  for(const path of ['/api/invoices','/auth/register','/api/products','/api/commerce/operator/channel-stock','/api/commerce/operator/catalog']){
    for(const method of ['POST','PATCH','DELETE']) assert.equal((await gate.fetch(new Request(origin+path,{method,headers}),vars)).status,503);
  }
});

test('preparation checks ERP deployment before writes and never opens checkout', async t=>{
  const gate=await worker('api-gateway/production.mjs');
  const vars={ENVIRONMENT:'production',ALLOWED_ORIGINS:origin,PORTAL_STAGE:'preparation',
    PORTAL_PROXY_KEY:'private',ERP_CHECKOUT_LIVE_ENABLED:'false', ERP_CHECKOUT_ORIGIN:'https://b2b-erp.motordash.be',
    ERPNEXT_ACCESS_CLIENT_ID:'gateway',ERPNEXT_ACCESS_CLIENT_SECRET:'fixture',ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN:'admin'};
  const write=(path,method='POST',proxy='private')=>gate.fetch(new Request(origin+path,
    {method,headers:{'X-Portal-Proxy':proxy}}),vars);
  const ready=t.mock.method(globalThis,'fetch',async()=>Response.json({role:'gateway',mode:'production'}));
  for (const [path,method] of [['/api/invoices','POST'],['/api/invoices/quote','POST'],
    ['/api/commerce/operator/channel-stock/TP-1','PATCH'],['/api/products','POST'],['/api/categories/old','DELETE']])
    assert.equal((await write(path,method)).status,503);
  assert.equal((await write('/api/images','POST','wrong')).status,503);
  assert.equal(ready.mock.callCount(),0);
  assert.equal((await write('/auth/register')).status,503);
  ready.mock.mockImplementation(async()=>Response.json({role:'gateway',mode:'production',preparation:true}));
  for (const path of ['/api/images','/api/commerce/operator/catalog','/api/categories'])
    assert.ok([401,403].includes((await write(path)).status));
});

test('the protected page stays read-only until both connections are ready', async()=>{
  const cookie=(await login()).headers.get('Set-Cookie').split(';')[0];
  const html=async status=>(await send('/admin',{headers:{cookie}}, {...env,
    GATEWAY:{fetch:async()=>new Response(null,{status})}})).text();
  const closed=await html(503);
  assert.match(closed,/data-portal-readonly/);
  const opened=await html(204);
  if(opened.includes('Besloten beheer')) assert.doesNotMatch(opened,/data-portal-readonly/);
});
