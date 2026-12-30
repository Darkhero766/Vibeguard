import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountClient} from './agentshield-account.mjs';
const env={FOXY_ACCESS_TOKEN:'fx_'+'1'.repeat(64)};
for(const [reason,name] of [['capacity','VibeSane Capacity'],['energy','Foxy Energy'],['reserved','reserve']]){
  test('connected exhaustion discloses '+reason+' and free alternatives',async()=>{
    const client=accountClient(env,async()=>Response.json({reason,resets:'2027-02-01T00:00:00Z'}, {status:429}));
    await assert.rejects(client('consume'),new RegExp(name+'.*2027-02-01 UTC.*Local verification.*No overage'));
  });
}
test('effective connected availability has a zero floor and respects remaining allowance',async()=>{
  for(const [effective,expected] of [[-1,0],[0,0],[1,1],[90,2]]){
    const client=accountClient(env,async()=>Response.json({plan:'free',used:48,limit:50,effective}));
    assert.equal((await client('status')).remaining,expected);
  }
});
