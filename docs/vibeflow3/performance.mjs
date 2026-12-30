// Run from artifacts/api-server. Both bundles must come from reviewed local builds.
import {execFileSync as run} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const bins=[resolve(process.env.BASELINE_CLI),resolve('dist/agentshield.mjs')];
const body=bins.map(p=>readFileSync(p,'utf8'));
const sha=x=>createHash('sha256').update(x).digest('hex');
const normalized=body.map(x=>sha(x.replace(/var AGENTSHIELD_VERSION = "[^"]+";/,'VERSION')));
const results={node:process.version,sha:body.map(sha),sameExceptVersion:normalized[0]===normalized[1],cases:[]};
for(const [files,lines] of [[1,10],[10,25],[50,50],[100,500]]){
  const root=mkdtempSync(tmpdir()+'/vf-time-');
  try {
    run('git',['init','-q',root]);
    for(let i=0;i<files;i++)writeFileSync(root+'/module'+i+'.js',Array.from({length:lines},(_,j)=>'export const value'+j+' = '+(i+j)+';').join('\n'));
    const samples=[[],[]];
    for(let i=0;i<10;i++)for(const v of i%2?[1,0]:[0,1]){
      const t=performance.now();
      const scan=run(process.execPath,[bins[v],'scan','--changed','--cwd',root,'--format','json'],{timeout:30000});
      samples[v].push(+((performance.now()-t).toFixed(2)));
      const r=JSON.parse(scan);
      assert.equal(r.status,'complete');assert.equal(r.filesScanned,files);assert.deepEqual(r.findings,[]);
    }
    const summarize=rawMs=>{const s=rawMs.toSorted((a,b)=>a-b);return {rawMs,medianMs:(s[4]+s[5])/2,p95Ms:s[9]}};
    results.cases.push({files,linesPerFile:lines,v2:summarize(samples[0]),v3:summarize(samples[1])});
  }finally{rmSync(root,{recursive:true,force:true})}
}
console.log(JSON.stringify(results,null,2));
