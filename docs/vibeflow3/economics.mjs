import {readFileSync} from 'node:fs';
const measured=JSON.parse(readFileSync(new URL('results/perf.json',import.meta.url)));
const assumption={
  currency:'USD', periodDays:30, intlShare:.5, refundShare:.015, disputeShare:.001,
  retries:.05,coalesced:.2,cancelled:.05,recheckFraction:.5, idleHeadroom:.75,
  monthlySupportPaid:.65,monthlySupportFree:.025,recordKB:4,retentionMonths:6,
  perEventSeconds:.015,dbEgressKB:12,monitoring:10,baseSupabase:25,
  starter:7,apiInstances:1,vcpu:.5,extraPoolPer1000:10,AI:0,
  transferAndOpsPerWeb:.025,transferAndOpsPerPR:.005,
  tiers:[[0,50,1],[12,500,10],[24,1500,10]],
  // usage fraction, web attempts, PR events per paid acct, index of measured fixture, scale for hosted IO
  workloads:{light:[.04,1,4,0,1],normal:[.25,6,35,1,2],heavy:[1,10,180,2,4],large:[.8,10,200,3,10]}
};
const a=assumption;
const round=x=>Math.round(x*1000)/1000;
function account([price,energy,cap],profile){
  const [share,attempts,events,j,scale]=a.workloads[profile];
  const starts=Math.ceil(energy*share);
  const rechecks=Math.round(starts*a.recheckFraction);
  // No metered PR deductions. Free cohort assumed to have no PR traffic.
  const pr=price?events*(1-a.coalesced):0, web=Math.min(attempts,cap);
  const requests=(web+pr+starts+rechecks+events*Number(price>0))*(1+a.retries);
  const work=(pr+web)*(1+a.retries)*(1-a.cancelled);
  const workerSeconds=work*measured.cases[j].v3.medianMs/1000*scale+requests*a.perEventSeconds;
  const payments=price?price*(.04+.005+.015*a.intlShare)+.40:0;
  const risk=price? a.refundShare*(1+price)+a.disputeShare*(30+price):0;
  const service=work?(pr*a.transferAndOpsPerPR+web*a.transferAndOpsPerWeb)*(1+a.retries):0;
  const support=price?a.monthlySupportPaid:a.monthlySupportFree;
  const cost=payments+risk+support+service+a.AI*starts;
  return {price,profile,starts,rechecks,pr,web,requests,workerSeconds,payments,risk,service,support,cost};
}
const unit=a.tiers.flatMap(t=>Object.keys(a.workloads).map(p=>account(t,p)));
const projections=[];
for (const accounts of [100,1000,10000])for(const conversion of [.02,.05,.10,.20,1])
for (const profile of Object.keys(a.workloads)) for(const proShare of [1,0,.8]){
 const weights=[1-conversion,conversion*proShare,conversion*(1-proShare)];
 const sum=k=>a.tiers.reduce((s,t,i)=>s+weights[i]*accounts*account(t,profile)[k],0);
 const revenue=sum('price'), variable=sum('cost');
 const workers=Math.max(1,Math.ceil(sum('workerSeconds')/(a.periodDays*86400*a.vcpu*(1-a.idleHeadroom))));
 const compute=(workers+a.apiInstances)*a.starter;
 const db=a.baseSupabase+a.extraPoolPer1000*(Math.ceil(accounts/1000)-1)
  +Math.max(0,sum('requests')*a.recordKB*a.retentionMonths/1e6-8)*.125
  +Math.max(0,sum('requests')*a.dbEgressKB/1e6-250)*.09;
 const total=variable+compute+db+a.monitoring;
 projections.push({accounts,conversion,profile,proShare,workers,revenue:round(revenue),variable:round(variable),compute,db:round(db),total:round(total),margin:round(100*(1-total/revenue))});
}
console.log(JSON.stringify({classification:'scenario only, no invoice or forecast',assumption,unit,projections},null,2));
