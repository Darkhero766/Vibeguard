// Invoked only inside the disposable qualification cluster.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
export async function exercise(query,seconds) {
  assert.ok(seconds>=1&&seconds<=600);
  const ids=Array.from({length:12},()=>randomUUID());
  await query('insert into vf.policy(owner,capacity,energy) select unnest($1::uuid[]),100000,90000',[ids]);
  const durations=[], counts=ids.map(()=>0);
  const start=performance.now();
  let duplicates=0, releases=0;
  await Promise.all(Array.from({length:24},async(_,worker)=>{
    let i=0;
    do {
      const n=(worker+i*7)%ids.length;
      const product=['audit','foxy','pr','public','protected','foxy'][(worker+i)%6];
      const args=[ids[n],randomUUID(),product];
      const run=async(sql)=> (await query('select '+sql+' outcome',args)).rows[0].outcome;
      const t=performance.now();
      assert.equal(await run('vf.admit($1,$2,$3)'),'held');
      durations.push(performance.now()-t);
      if(i%4===0){
        assert.equal(await run('vf.admit($1,$2,$3)'),'duplicate');
        duplicates++;
      }
      const cancel=i%7===0;
      const stmt=cancel?"vf.meter($1,$2,$3,'release')":"vf.meter($1,$2,$3,'consume')";
      const result=cancel?'released':'spent';
      assert.equal(await run(stmt),result);
      if(i%3===0)assert.equal(await run(stmt),result);
      if(cancel)releases++;
      else if(product!=='pr')counts[n]++;
      i++;
    }while(performance.now()-start<seconds*1000);
  }));
  const elapsedMs=performance.now()-start;
  for(const [n,id] of ids.entries()){
    const {rows}=await query('select used,held from vf.period where owner=$1',[id]);
    assert.deepEqual(rows,[{used:counts[n],held:0}]);
  }
  assert.equal((await query('select 1 from vf.discrepancies')).rowCount,0);
  durations.sort((a,b)=>a-b);
  return {elapsedMs,clients:24,tenants:ids.length,operations:durations.length,duplicates,releases,
    spent:counts,medianAdmissionMs:durations[Math.floor(durations.length*.5)],
    p95AdmissionMs:durations[Math.floor(durations.length*.95)],discrepancies:0};
}
