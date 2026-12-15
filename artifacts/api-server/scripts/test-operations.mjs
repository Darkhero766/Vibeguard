// Start an empty disposable PostgreSQL cluster with a local postgres role first.
import { build } from 'esbuild';
import express from 'express';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { randomUUID, createHmac, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { Pool } = createRequire(new URL('../../../lib/db/package.json', import.meta.url))('pg');
const port = Number(process.env.TEST_PG_PORT);
assert.ok(port > 1024 && port < 65536);
const config = { host: '127.0.0.1', user: 'postgres', port, database: 'postgres' };
const root = new Pool(config);
const name = 'ops_' + randomUUID().replaceAll('-', '');
await root.query('CREATE DATABASE ' + name);
const pool = new Pool({ ...config, database: name });
const owner = randomUUID();
const other = randomUUID();
const token = 'fx_' + 'a'.repeat(64);
const secret = Buffer.from(randomUUID());
Object.assign(process.env, { FOXY_ACCOUNT_ENABLED:'true', FOXY_FREE_MONTHLY_LIMIT:'50',
  FOXY_PRO_MONTHLY_LIMIT:'500',  DODO_WEBHOOK_SECRET:secret.toString('base64'),
  DODO_PAYMENTS_API_KEY:'fixture', DODO_PRO_PRODUCT_ID:'fixture' });
const http = globalThis.fetch;
const subscription = { subscription_id:'sub_test', product_id:'fixture', status:'active',
  metadata:{user_id:owner}, customer:{customer_id:'cus_test'}, next_billing_date:new Date(Date.now()+86400000).toISOString() };
globalThis.fetch = async url => {
  assert.ok(url.endsWith('/subscriptions/sub_test'));
  return Response.json(subscription);
};
const mocks = {
  '@workspace/db':{pool},
  '../lib/plan':{PRO_SCAN_LIMIT:5, adminCheck:async id=>id===owner},
  '../middlewares/auth':{ requireAuth(req,res,next) {
    req.userId = req.get('user') || owner;
    req.userJwt = 'x.' + Buffer.from(JSON.stringify({aal:req.get('aal')})).toString('base64url') + '.x';
    next();
  }},
  '../middlewares/rateLimit':{rateLimit:()=> (_req,_res,next)=>next()},
};
const app = express().use(express.json({verify(req,_res,buf){req.rawBody=buf;}}));
let server;
try {
  for (const role of ['anon','authenticated']) {
    if (!(await root.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount)
      await root.query('CREATE ROLE '+role);
  }
  await pool.query(`CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,created_at timestamptz default now());
    CREATE TABLE usage(owner uuid PRIMARY KEY, plan text, scans_used int, scans_limit int,
      monthly_scans_used int, monthly_scans_limit int, monthly_reset_at timestamptz, pro_expires_at timestamptz)`);
  for (const file of ['202612120001_foxy_access','202612140001_operations','202612140002_request_tracking'])
    await pool.query(await readFile('../../supabase/migrations/'+file+'.sql','utf8'));
  await pool.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1::uuid,$1::uuid::text,now()),($2::uuid,$2::uuid::text,now())',[owner,other]);
  await pool.query("INSERT INTO foxy_access(owner,token_hash,expires_at,used) VALUES ($1,$2,now()+interval '1 day',49)",
    [owner,createHash('sha256').update(token).digest('hex')]);
  for (const route of ['admin','foxy','dodo']) {
    const result = await build({ entryPoints:['src/routes/'+route+'.ts'], bundle:true, platform:'node',
      format:'cjs', external:['express',...Object.keys(mocks)], write:false });
    const mod = {};
    new Function('module','require',result.outputFiles[0].text)(mod,id=>mocks[id]??require(id));
    app.use(mod.exports.default);
  }
  async function loadLib(file) {
    const result = await build({entryPoints:['src/lib/'+file+'.ts'],bundle:true,platform:'node',
      format:'cjs',external:['@workspace/db'],write:false});
    const mod = {};
    new Function('module','require',result.outputFiles[0].text)(mod,id=>mocks[id]??require(id));
    return mod.exports;
  }
  const plan = await loadLib('plan');
  const work = await loadLib('workCapacity');
  app.post('/fixture',mocks['../middlewares/auth'].requireAuth,work.boundedWork('scans',async (req,res)=>{
    res.locals.reservation = await plan.consumePublicScan(req.userId);
    if (req.body.cancel) {
      const cancelled = await post('/admin/operations',{action:'cancel',id:res.locals.jobId,state:'requested',reason:'Stop test job'},{aal:'aal2'});
      assert.equal(cancelled,200);
      if (await work.stopRequested(res)) return;
    }
    res.sendStatus(req.body.fail ? 502 : 200);
  }));
  server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base = 'http://127.0.0.1:'+server.address().port;
  const post = async (path,body={},headers={}) => (await http(base+path,{method:'POST',
    headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)})).status;
  const consume = id => post('/foxy/consume',{}, {authorization:'Bearer '+token,'Idempotency-Key':id});
  const ids = Array.from({length:12},()=>randomUUID());
  const statuses = await Promise.all(ids.map(consume));
  assert.equal(statuses.filter(x=>x===200).length,1);
  assert.equal(statuses.filter(x=>x===429).length,11);
  assert.equal(await consume(ids[statuses.indexOf(200)]),409);
  assert.equal((await pool.query('SELECT used FROM foxy_access')).rows[0].used,50);
  assert.equal((await pool.query('SELECT * FROM foxy_requests')).rowCount,1);
  const path = '/admin/users/'+owner+'/revoke-foxy';
  const reason = {reason:'Test revocation'};
  assert.equal(await post(path,reason),403);
  assert.equal(await post(path,reason,{aal:'aal2',user:other}),403);
  assert.equal(await post(path,{}, {aal:'aal2'}),400);
  assert.equal(await post(path,reason,{aal:'aal2'}),200);
  assert.equal(await consume(randomUUID()),401);
  assert.equal((await pool.query('SELECT * FROM operator_events')).rowCount,1);
  const payload = {type:'payment.succeeded',data:{subscription_id:'sub_test'}};
  const timestamp = String(Math.floor(Date.now()/1000));
  const signature = createHmac('sha256',secret).update('evt.'+timestamp+'.'+JSON.stringify(payload)).digest('base64');
  const send = () => post('/webhooks/dodo',payload,{'webhook-id':'evt','webhook-timestamp':timestamp,'webhook-signature':'v1,'+signature});
  assert.equal(await post('/webhooks/dodo',payload),401);
  subscription.product_id='wrong';
  assert.equal(await send(),500);
  assert.equal((await pool.query('SELECT * FROM usage')).rowCount,0);
  subscription.product_id='fixture';
  assert.equal(await send(),200);
  assert.equal(await send(),200);
  assert.equal((await pool.query('SELECT owner FROM usage')).rows[0].owner,owner);
  assert.equal(await post('/billing/sync',{subscription_id:'sub_test'},{user:other}),500);
  assert.equal((await pool.query('SELECT * FROM usage')).rowCount,1);
  assert.equal((await http(base+'/admin/operations',{headers:{aal:'aal2'}})).status,200);
  assert.equal((await http(base+'/admin/operations')).status,403);
  for (const action of ['pro','revoke-pro']) {
    assert.equal(await post('/admin/users/'+owner+'/'+action,reason,{aal:'aal2'}),404);
  }
  assert.equal((await pool.query('SELECT plan FROM usage WHERE owner=$1',[owner])).rows[0].plan,'pro');
  const support = '/support/requests';
  const elevated = {aal:'aal2'};
  const control = (action,id,state) => post('/admin/operations',{action,id,state,...reason},elevated);
  assert.equal(await post(support,{kind:'unknown'}),400);
  const duplicate = await Promise.all([post(support,{kind:'export'}),post(support,{kind:'export'})]);
  assert.deepEqual(duplicate,[202,202]);
  const mine = (await (await http(base+support)).json()).requests;
  assert.equal(mine.length,1);
  assert.deepEqual((await (await http(base+support,{headers:{user:other}})).json()).requests,[]);
  const id = mine[0].id;
  assert.equal(await post(support+'/'+id+'/withdraw',{},{user:other}),404);
  assert.equal(await control('request',id,'fulfilled'),409);
  assert.equal(await control('request',id,'reviewing'),200);
  assert.equal(await post(support+'/'+id+'/withdraw'),204);
  assert.equal(await control('request',id,'fulfilled'),409);
  assert.equal(await post(support,{kind:'deletion'}),202);
  const deletion = (await (await http(base+support)).json()).requests.find(r=>r.kind==='deletion').id;
  assert.equal(await control('request',deletion,'reviewing'),200);
  assert.equal(await control('request',deletion,'fulfilled'),200);
  assert.equal(await post('/admin/operations',{action:'intake',id:'scans',state:'pause',...reason}),403);
  assert.equal(await control('intake','scans','pause'),200);
  assert.equal(await post('/fixture'),503);
  assert.equal(await control('intake','scans','resume'),200);
  const outcomes = await Promise.allSettled(Array.from({length:12},(_,i)=>
    [plan.consumePublicScan,plan.consumeProtectedScan,plan.consumeAuditScan][i%3](other)));
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(outcomes.filter(x=>x.reason?.status===429).length,11);
  assert.equal((await plan.ensurePlanForUser(other)).scansUsed,1);
  for (const [body,expected,state] of [[{cancel:true},409,'cancelled'],[{fail:true},502,'failed'],[{},200,'finished']]) {
    const response = await http(base+'/fixture',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal(response.status,expected);
    const job = response.headers.get('x-scan-reference');
    for (let i=0;i<100;i++) {
      const row = (await pool.query('SELECT state FROM hosted_jobs WHERE id=$1',[job])).rows[0];
      if (row.state !== 'running') { assert.equal(row.state,state); break; }
      assert.ok(i<99,'job never finalized');
      await new Promise(r=>setTimeout(r,10));
    }
    assert.equal((await plan.ensurePlanForUser(owner)).publicScansUsed,expected===200 ? 1 : 0);
  }
  assert.equal((await pool.query('SELECT * FROM operator_events')).rowCount,7);
  assert.equal(await post('/admin/users/'+other+'/pro',reason,elevated),200);
  assert.equal(await post('/admin/users/'+other+'/revoke-pro',reason,elevated),200);
  assert.equal((await pool.query('SELECT * FROM operator_events')).rowCount,9);
  console.log('Passed privacy isolation, admin MFA, intake, cancellation, quota refund and shared limit');
  console.log('Passed quota contention, replay, admin authorization, audit, revocation, billing and operations');
} finally {
  server?.close();
  await pool.end();
  if (process.env.OPS_RESTORE_FIXTURE === '1') console.log(name); else await root.query('DROP DATABASE '+name);
  await root.end();
}
