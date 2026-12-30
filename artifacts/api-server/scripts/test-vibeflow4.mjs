import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { checkReleaseBoundary } from '../src/lib/stagingIsolation.ts';
import { createFoxyServer } from './agentshield-mcp-sdk.mjs';

const ref='aojmjxxmsgnipbbrtvlz';
const stage={
 RENDER_SERVICE_ID:'srv-dbvui5afngtc73ahhu70',VIBESANE_DEPLOYMENT_ENV:'staging',VIBESANE_STAGING_SUPABASE_REF:ref,
 SUPABASE_URL:'https://'+ref+'.supabase.co',SUPABASE_DB_URL:'postgresql://postgres:synthetic@db.'+ref+'.supabase.co/postgres',
 DODO_PAYMENTS_ENVIRONMENT:'test_mode',DODO_PRO_PRODUCT_ID:'test',DODO_PAYMENTS_API_KEY:'fixture',DODO_WEBHOOK_SECRET:'fixture',
 VIBESANE_STAGING_ACCESS_KEY:'a'.repeat(32),GITHUB_TOKEN_ENCRYPTION_KEY:'b'.repeat(64),
 VITE_APP_URL:'https://vibesane-phase12-staging-web.onrender.com',VIBEFLOW_DODO_RECONCILE:'true'
};
test('staging accepts only pinned API, database, app and sandbox',()=>{
 checkReleaseBoundary(stage);
 for(const overrides of [
   {VIBESANE_DEPLOYMENT_ENV:undefined},{DODO_PAYMENTS_ENVIRONMENT:'live_mode'},
   {SUPABASE_URL:'https://unapproved.supabase.co'},{VITE_APP_URL:'https://vibesane.app'},
   {SUPABASE_DB_URL:stage.SUPABASE_DB_URL+'?sslmode=disable'},
   {SUPABASE_DB_URL:stage.SUPABASE_DB_URL.replace(ref,'unknown')},
   {VIBEFLOW_DODO_RECONCILE:undefined},{DODO_WEBHOOK_SECRET:''}
 ])assert.throws(()=>checkReleaseBoundary({...stage,...overrides}));
});
test('queue resumes only terminal results, keeps unacknowledged settlement across restarts', async()=>{
 const ids=[randomUUID(),randomUUID(),randomUUID(),randomUUID()];
 const jobs=new Map(ids.slice(0,3).map((id,i)=>[id,{id,status:['completed','failed','running'][i],result:{status:'complete'}}]));
 const receipts=new Map(ids.map(id=>[id,randomUUID()]));
 const calls=[];
 for(let round=0;round<2;round++){
   const queue=Object.assign(new EventEmitter(),{jobs,getStatus:id=>jobs.get(id)});
   const account={recheck:true,pendingJobs:async()=>[...receipts],ackJob:async id=>receipts.delete(id),
     finish:async(receipt,outcome)=>{calls.push([receipt,outcome]);return round===1;}};
   const server=createFoxyServer(queue,{authorizedRoots:[],account});
   await new Promise(resolve=>setImmediate(resolve));
   queue.emit('close');await server.close();
   assert.equal(receipts.size,round?2:4);
 }
 assert.deepEqual(calls.slice(0,2),calls.slice(2));
 assert.deepEqual(calls.map(([,x])=>x),['complete','failed','complete','failed']);
 assert.deepEqual([...receipts.keys()],ids.slice(2));
});
