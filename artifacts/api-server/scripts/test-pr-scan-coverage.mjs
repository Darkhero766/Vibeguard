import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const entry = fileURLToPath(new URL('../src/lib/prScanDelta.ts', import.meta.url));
const bundle = await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', write: false });
const { scanDelta } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
let change='added', bad=false, n=1;
globalThis.fetch=async url=>{
 if(url.includes('/compare/'))return Response.json({files:Array.from({length:n},()=>({filename:'src/config.js',status:change}))});
 if(url.includes('/git/trees/'))return Response.json({tree:[{type:'blob',path:'src/config.js',size:80,sha:'fixture'}]});
 if(bad)return new Response('',{status:404});
 return Response.json({encoding:'base64',content:Buffer.from('const AWS_ACCESS_KEY_ID = "AKIA'+'A'.repeat(16)+'";').toString('base64')});
};
const run=()=>scanDelta('example/fixture','dummy','a'.repeat(40),'b'.repeat(40));
assert((await run()).findings.some(f=>f.check==='hardcoded_secret'));
change='modified';assert.equal((await run()).findings.length,0);
change='removed';assert.equal((await run()).filesScanned,0);
change='added';bad=true;await assert.rejects(run,/coverage/);
n=300;await assert.rejects(run,/inventory/);console.log('5 PR comparison scenarios passed');
