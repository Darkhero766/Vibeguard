import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

async function load(enabled) {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const mocks = {
    pg:'export default { Pool: class Pool {} };',
    'drizzle-orm/node-postgres':'export const drizzle=()=>({});',
    './schema':'export const empty = true;',
    express:'export const Router=()=>({get(key,fn){this[key]=fn}})',
    '@workspace/api-zod':'export const HealthCheckResponse={parse:s=>s};',
  };
  const out = await build({
    stdin:{contents:`
      export * from "./lib/db/src/index.ts";
      export {default as routes} from "./artifacts/api-server/src/routes/health.ts";
    `, resolveDir:root},
    define:{'process.env.FOXY_ACCOUNT_ENABLED':JSON.stringify(String(enabled)),
      'process.env.SUPABASE_DB_URL':JSON.stringify('postgres://localhost/unused')},
    write:false,platform:'node',format:'esm',bundle:true,
    plugins:[{name:'isolated',setup(b){
      b.onResolve({filter:/^@workspace\/db$/},()=>({path:root+'lib/db/src/index.ts'}));
      b.onResolve({filter:/.*/},({path})=>Object.hasOwn(mocks,path)?{path,namespace:'mock'}:undefined);
      b.onLoad({filter:/.*/,namespace:'mock'},({path})=>({contents:mocks[path]}));
    }}],
  });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64'));
}

for (const enabled of [true,false]) test('read-only readiness with connected Foxy ' + enabled, async()=>{
  const {pool, routes, checkRequiredSchema, ensureTables}=await load(enabled);
  let rows=[];
  pool.query=async (sql,params)=>{
    assert.match(sql,/^SELECT table_name, column_name FROM information_schema.columns/);
    assert.equal(params[0].includes('foxy_access'),enabled);
    return {rows};
  };
  const {missing}=await checkRequiredSchema();
  assert.ok(missing.includes('github_tokens.encrypted_token'));
  assert.equal(missing.includes('foxy_access.token_hash'),enabled);
  const ready=async()=>{
    const response={statusCode:200,set(){return this},status(n){this.statusCode=n;return this},json(body){this.body=body}};
    await routes['/readyz']({},response);
    return [response.statusCode,response.body];
  };
  await assert.rejects(ensureTables(),/reviewed migrations/);
  assert.deepEqual(await ready(),[503,{status:'not_ready',database:'schema_incomplete'}]);
  rows=missing.map(value=>{const [table_name,column_name]=value.split('.');return {table_name,column_name}});
  await ensureTables();
  assert.deepEqual(await ready(),[200,{status:'ready',database:'ok'}]);
  rows=rows.filter(row=>row.column_name!=='encrypted_token');
  assert.deepEqual((await checkRequiredSchema()).missing,['github_tokens.encrypted_token']);
  pool.query=async()=>{throw Error('fixture failure')};
  assert.deepEqual(await ready(),[503,{status:'not_ready',database:'unavailable'}]);
});
