import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const dir=resolve(process.env.B2B_BUILD,'stripe-service');
const {default:job}=await import(dir+'/setup-events.mjs');
const {expectedUrl,events}=await import(dir+'/production.mjs');

test('add only missing live notifications to one enabled, pinned endpoint and keep existing events',async t=>{
  const env={ENVIRONMENT:'production',ERP_CHECKOUT_LIVE_ENABLED:'false',ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT:'acct_fixture',
    STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',WEBHOOK_SETUP_UNTIL:String(Date.now()+60000)};
  const event={cron:'* * * * *'};
  const endpoint={id:'we_fixture',api_version:'2025-08-27.basil',url:expectedUrl,status:'enabled',livemode:true,
    enabled_events:['invoice.paid','invoice.voided','invoice.updated']};
  const account={id:'acct_fixture',business_profile:{name:'4Tparts'},default_currency:'eur',charges_enabled:true,payouts_enabled:true};
  let list=[endpoint], hasMore=false;
  const updates=[];
  t.mock.method(globalThis,'fetch',async(url,opt)=>{
    if(url.endsWith('/account'))return Response.json(account);
    if(url.endsWith('/webhook_endpoints?limit=100'))return Response.json({data:list,has_more:hasMore});
    assert.equal(url,'https://api.stripe.com/v1/webhook_endpoints/we_fixture');
    assert.equal(opt.method,'POST');
    assert.equal(opt.redirect,'manual');
    assert.deepEqual([...new Set(opt.body.keys())],['enabled_events[]']);
    updates.push(opt.body.getAll('enabled_events[]'));
    return Response.json({});
  });
  const run=(changes={})=>job.scheduled(event,{...env,...changes});
  for(const change of [{ENVIRONMENT:'development'},{ERP_CHECKOUT_LIVE_ENABLED:'true'},{WEBHOOK_SETUP_UNTIL:'1'},
    {ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT:'acct_wrong'},{STRIPE_SECRET_KEY:'sk_test_fixture'},{STRIPE_WEBHOOK_SECRET:''}])await run(change);
  for(const change of [{url:'https://other.invalid/'},{status:'disabled'},{api_version:'other'},{livemode:false},
    {enabled_events:['invoice.paid']},{enabled_events:['*']}]){list=[{...endpoint,...change}];await run();}
  list=[endpoint,endpoint];await run();
  list=[endpoint];hasMore=true;await run();hasMore=false;
  assert.equal(updates.length,0);
  await run();
  assert.deepEqual(updates,[[...new Set([...events,'invoice.updated'])].sort()]);
  endpoint.enabled_events=updates[0];await run();
  assert.equal(updates.length,1);
  assert.equal((await job.fetch(new Request('https://example.org/internal/4tparts/stripe-status',{method:'POST'}),env)).status,404);
});
