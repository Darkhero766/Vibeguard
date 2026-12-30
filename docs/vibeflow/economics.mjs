// All dollar amounts are hypotheses for sensitivity analysis, not provider quotes.
const assumptions = {
  account: 0.35, paymentFraction: 0.05, perRequest: 0.00025,
  connected: 0.002, web: 0.06, pr: 0.015, recheck: 0.0004, ai: 0,
};
const scenarios=[
  ['light',12,1,3,1,1,0],
  ['normal',120,6,32,2,1,0.15],
  ['heavy',480,10,160,4,1.8,0.2],
  ['large',300,10,200,3,4,0.1],
  ['abusive',20000,120,4000,5,3,0],
];
const results=[];
for(const [price,energy,webCap] of [[0,50,1],[12,500,10],[24,1500,10]]){
 for(const [profile,demand,web,pr,edits,scale,coalesced] of scenarios){
   const starts=Math.min(energy,Math.ceil(demand*(1-coalesced)));
   const rechecks=edits*starts;
   const a=assumptions;
   const cost=a.account+price*a.paymentFraction+demand*a.perRequest+starts*(a.connected+a.ai)
      +rechecks*a.recheck+scale*(Math.min(webCap,web)*a.web+pr*a.pr);
   results.push({profile,price,energy,webCap,demand,pr,scale,coalesced,starts,rechecks,
     modeledCostUSD:+cost.toFixed(3),marginPct:price?+(100*(1-cost/price)).toFixed(1):null});
 }
}
console.log(JSON.stringify({classification:'illustrative only',assumptions,results},null,2));
