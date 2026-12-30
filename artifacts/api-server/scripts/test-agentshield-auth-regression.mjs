import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import path from 'node:path';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import {fileURLToPath, pathToFileURL} from 'node:url';
const scripts=path.dirname(fileURLToPath(import.meta.url));
let scan;
let contextualize;
let contextTempDir;
async function contextFinding(finding) {
  if (!contextualize) {
    contextTempDir = await mkdtemp(path.join(os.tmpdir(), 'foxy-context-test-'));
    const outfile = path.join(contextTempDir, 'scannerFindingContext.mjs');
    await build({
      entryPoints: [path.join(scripts, '../src/lib/scannerFindingContext.ts')],
      bundle: true, format: 'esm', platform: 'node', target: 'node20',
      outfile, write: true, logLevel: 'silent',
    });
    contextualize = (await import(pathToFileURL(outfile).href)).contextualizeTestFixtureFinding;
  }
  return contextualize(finding);
}
async function scanFiles(files) {
  if(!scan){
    // Test the production API detection function in memory. There are no
    // shell commands, Git writes, external credentials, or network requests.
    const bundle=await build({
      entryPoints:[path.join(scripts,'../src/lib/apiScanner.ts')],
      bundle:true,format:'esm',platform:'node',target:'node20',
      outfile:'apiScanner.mjs',write:false,logLevel:'silent',
    });
    const url='data:text/javascript;base64,'+
      Buffer.from(bundle.outputFiles[0].contents).toString('base64');
    scan=(await import(url)).scanApiFiles;
  }
  return scan(files);
}
async function scanCode(content) {
  const findings=await scanFiles([{path:'app/api/orders/route.ts',content}]);
  return findings.some(f=>f.check==='unauthenticated_write');
}
async function scanSql(content, filePath='supabase/migrations/001.sql') {
  return scanFiles([{path:filePath,content}]);
}
test('ordinary non-privilege findings in test fixtures are contextualized', async () => {
 const finding = {
  id: 'generic-test', severity: 'Critical', title: 'Unsafe code pattern',
  description: 'A dangerous code pattern was found.',
  filePath: 'packages/client/test/fixtures/example.ts',
  line: 12, check: 'unsafe_eval',
 };
 const result = await contextFinding(finding);
 assert.equal(result.severity, 'Medium');
 assert.match(result.title, /^\[Test fixture\]/);
 assert.match(result.description, /not by itself evidence of production exposure/);
});

test('privilege findings remain Critical even inside test fixtures', async () => {
 const finding = {
  id: 'grant-anon-test', severity: 'Critical', title: 'Database privileges granted to anon',
  description: 'A migration grants anon access.',
  filePath: 'packages/client/test/supabase/migrations/001.sql',
  line: 12, check: 'sql_grant_anon',
 };
 const result = await contextFinding(finding);
 assert.equal(result.severity, 'Critical');
 assert.doesNotMatch(result.title, /^\[Test fixture\]/);
});

test('deployable API route paths are never severity-downgraded by fixture-like segments', async () => {
 for (const segment of ['test', 'tests', 'e2e', 'mocks', 'fixtures', 'spec']) {
  const finding = {
   id: 'route-' + segment, severity: 'High', title: 'Unauthenticated write',
   description: 'A route writes without a detected auth guard.',
   filePath: 'app/api/' + segment + '/orders/route.ts',
   line: 9, check: 'unauthenticated_write',
  };
  const result = await contextFinding(finding);
  assert.equal(result.severity, 'High', segment);
  assert.doesNotMatch(result.title, /^\\[Test fixture\\]/, segment);
 }
});

test('extended credential findings remain Critical inside test fixtures', async () => {
 for (const check of ['github_token', 'private_key', 'database_url', 'hardcoded_jwt_secret']) {
  const finding = {
   id: 'secret-test',
   severity: 'Critical',
   title: 'Credential found',
   description: 'Credential description.',
   filePath: 'packages/client/test/fixtures/example.ts',
   line: 4,
   check,
  };
  const result = await contextFinding(finding);
  assert.equal(result.severity, 'Critical', check);
  assert.doesNotMatch(result.title, /^\[Test fixture\]/, check);
 }
});

test('bare auth.getUser call cannot suppress missing authorization warning',async()=>{
 assert.equal(await scanCode('export async function POST(){await auth.getUser();db.from("orders").insert({});}'),true);
});
test('unchecked getServerSession call cannot suppress missing authorization warning',async()=>{
 assert.equal(await scanCode('export async function PATCH(){const s=await getServerSession();db.from("orders").update({});}'),true);
});
test('unchecked requireUser assignment cannot suppress missing authorization',async()=>{
 assert.equal(await scanCode('export async function POST(){const u=await requireUser();if(!other) return;db.from("orders").insert({});}'),true);
});
test('non-denying if branch is not authentication enforcement',async()=>{
 assert.equal(await scanCode('export async function POST(){const u=await requireUser();if(!u) console.warn("missing");db.from("orders").insert({});}'),true);
});
test('checked session with early return is recognized',async()=>{
 assert.equal(await scanCode('export async function POST(){const s=await getServerSession();if(!s)return;db.from("orders").insert({});}'),false);
});
test('Supabase getUser wrapper truthiness cannot establish a user',async()=>{
 assert.equal(await scanCode('export async function POST(){const u=await auth.getUser();if(!u)throw Error("deny");db.from("orders").insert({});}'),true);
});
test('checked session.user with explicit throw is recognized',async()=>{
 assert.equal(await scanCode('export async function PATCH(){const u=session.user;if(!u)throw Error("deny");db.from("orders").update({});}'),false);
});
test('comment-only security calls never count as guards',async()=>{
 assert.equal(await scanCode('// const u=await getServerSession();if(!u)return;\nexport async function POST(){db.from("orders").insert({});}'),true);
});
test('guard after the write is not protection before it',async()=>{
 assert.equal(await scanCode('export async function POST(){db.from("orders").insert({});const s=await getServerSession();if(!s)return;}'),true);
});
test('checked user with braced rejection is recognized',async()=>{
 assert.equal(await scanCode('export async function POST(){const u=await requireUser();if(!u){return new Response("deny",{status:401})}db.from("orders").insert({});}'),false);
});

test('nested conditional return does not satisfy baseline authorization',async()=>{
 assert.equal(await scanCode('export async function POST(){const s=await getServerSession();if(!s){if(Math.random()>0.5)return;}db.from("orders").insert({});}'),true);
});
test('a nested callback return does not satisfy baseline authorization',async()=>{
 assert.equal(await scanCode('export async function POST(){const s=await getServerSession();if(!s){[1].forEach(()=>{return;});}db.from("orders").insert({});}'),true);
});
test('a direct braced throw remains an accepted denial guard',async()=>{
 assert.equal(await scanCode('export async function POST(){const s=await getServerSession();if(!s){throw Error("no");}db.from("orders").insert({});}'),false);
});

test('baseline scanner recognizes actual Supabase data.user denial',async()=>{
 assert.equal(await scanCode('export async function POST(){const u=await auth.getUser();if(!u.data.user)return;db.from("orders").insert({});}'),false);
});

test('a fake authorization denial inside a quoted string is not accepted',async()=>{
 assert.equal(await scanCode('export async function POST(){const s=await getServerSession();const note="if(!s) return";db.from("orders").insert({});}'),true);
});
test('an inline comment cannot supply an authorization denial',async()=>{
 assert.equal(await scanCode('export async function POST(){const s=await getServerSession();//if(!s)return\ndb.from("orders").insert({});}'),true);
});


test('test-path context preserves JWT signing secret severity without fixture demotion',async()=>{
 const findings=await scanFiles([{path:'src/auth.test.ts',content:"const JWT_SECRET = '0123456789abcdef0123456789abcdef';"}]);
 const secret=findings.find(f=>f.check==='hardcoded_jwt_secret');
 assert.ok(secret);
 assert.equal(secret.severity,'High');
 assert.doesNotMatch(secret.title,/^\\[Test fixture\\]/);
 assert.equal(findings.filter(f=>f.check==='hardcoded_secret').length,0,
  'JWT signing material must not also produce a duplicate generic secret finding');
});

test('provider secret detection covers common JS, TS and Python leak forms without returning values',async()=>{
 const cases = [
  ['src/stripe.ts', "const STRIPE_SECRET_KEY = 'sk_live_0123456789abcdef';"],
  ['src/stripe-client.ts', "const stripe = new Stripe('sk_live_0123456789abcdef');"],
  ['src/stripe-config.ts', "const stripeKey = 'sk_live_0123456789abcdef';"],
  ['src/openai.ts', "const client = new OpenAI({ apiKey: 'sk-proj-0123456789abcdefghijklmnop' });"],
  ['src/config.ts', "const API_KEY = '0123456789abcdef0123456789abcdef';"],
  ['src/config.ts', "const config = { apiKey: '0123456789abcdef0123456789abcdef' };"],
  ['src/config.ts', "const SECRET = '0123456789abcdef0123456789abcdef';"],
  ['src/stripe.py', "stripe.api_key = 'sk_live_0123456789abcdef'"],
  ['src/settings.py', "SECRET_KEY = '0123456789abcdef0123456789abcdef'"],
  ['src/auth.ts', "const AUTH_TOKEN = 'short'; if (request.body.token === AUTH_TOKEN) return true;"],
  ['src/api.ts', "const MY_API_TOKEN = '" + "K".repeat(40) + "';"],
 ];
 for (const [filePath, content] of cases) {
  const findings = await scanFiles([{path:filePath,content}]);
  const finding = findings.find(f=>f.check==='hardcoded_secret');
  assert.ok(finding, filePath);
  assert.doesNotMatch(JSON.stringify(finding), /sk_live_|sk-proj-|0123456789abcdef/);
 }
});

test('sensitive identifier detection uses component boundaries', async () => {
 const negatives = [
  ['src/labels.ts', "const compassLabels = '" + "C".repeat(40) + "';"],
  ['src/email.ts', "const secretaryEmail = '" + "S".repeat(40) + "';"],
  ['src/token.ts', "const bypassToken = '" + "B".repeat(40) + "';"],
 ];
 for (const [filePath, content] of negatives) {
  const findings = await scanFiles([{ path: filePath, content }]);
  assert.equal(findings.some(f => f.check === 'hardcoded_secret'), false, filePath);
 }
 const positives = [
  ['src/config.ts', "const MY_API_TOKEN = '" + "K".repeat(40) + "';"],
  ['src/config.ts', "const stripeKey = '" + "T".repeat(40) + "';"],
  ['src/config.ts', "const SECRET = '" + "Z".repeat(40) + "';"],
 ];
 for (const [filePath, content] of positives) {
  const findings = await scanFiles([{ path: filePath, content }]);
  assert.ok(findings.some(f => f.check === 'hardcoded_secret'), filePath);
 }
});

test('Next.js route groups remain deployable and route-write checks scan grouped API paths', async () => {
 const findings = await scanFiles([{
  path: 'app/(group)/api/test/route.ts',
  content: 'export async function POST(){await db.from("orders").insert({});}',
 }]);
 const write = findings.find(f => f.check === 'unauthenticated_write');
 assert.ok(write);
 assert.equal(write.severity, 'High');
 const contextual = await contextFinding({
  id: 'route-group-fixture', severity: 'High', title: 'Unauthenticated write',
  description: 'Deployable route write.',
  filePath: 'app/(group)/api/test/route.ts', line: 1, check: 'unauthenticated_write',
 });
 assert.equal(contextual.severity, 'High');
 assert.doesNotMatch(contextual.title, /^\[Test fixture\]/);
});

test('role-promotion evidence is accumulated across SQL files in one migration lineage', async () => {
 const findings = await scanFiles([
  { path: 'supabase/migrations/001_profiles.sql', content: [
    'CREATE TABLE public.profiles(id uuid, role text);',
    'GRANT UPDATE ON TABLE public.profiles TO authenticated;',
    'CREATE POLICY owner_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);',
  ].join('\n') },
  { path: 'supabase/migrations/002_admin_helper.sql', content:
    "CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $ SELECT role = 'admin' $;\nSELECT public.is_platform_admin();" },
 ]);
 assert.ok(findings.some(f => f.check === 'role_self_promotion'));
});

test('secret-looking examples inside source comments are not reported',async()=>{
 const js = await scanFiles([{path:'src/example.ts',content:"// const STRIPE_SECRET_KEY = 'sk_live_0123456789abcdef';\nconst value = process.env.STRIPE_SECRET_KEY;"}]);
 const py = await scanFiles([{path:'src/example.py',content:"# SECRET_KEY = '0123456789abcdef0123456789abcdef'\\nSECRET_KEY = os.environ['SECRET_KEY']"}]);
 assert.equal(js.some(f=>f.check==='hardcoded_secret'),false);
 assert.equal(py.some(f=>f.check==='hardcoded_secret'),false);
});

test('internal Supabase auth schema tables are not assumed to be API-exposed',async()=>{
 const findings=await scanSql('CREATE TABLE auth.users(id uuid);');
 assert.equal(findings.filter(f=>f.check==='rls').length,0);
});

test('standard storage schema tables remain in the RLS coverage boundary',async()=>{
 const findings=await scanSql('CREATE TABLE storage.objects(id uuid);');
 const rls=findings.filter(f=>f.check==='rls');
 assert.equal(rls.length,1);
 assert.equal(rls[0].severity,'Critical');
});

test('RLS privilege findings retain Critical severity in test migration fixtures',async()=>{
 const findings=await scanSql('CREATE TABLE public.users(id uuid);','packages/client/test/supabase/migrations/001.sql');
 const rls=findings.find(f=>f.check==='rls');
 assert.ok(rls);
 assert.equal(rls.severity,'Critical');
 assert.doesNotMatch(rls.title,/^\\[Test fixture\\]/);
});

test('quoted PostgreSQL table names preserve case in RLS tracking',async()=>{
 const findings=await scanSql([
  'CREATE TABLE public.notes(id uuid);',
  'CREATE TABLE public."Notes"(id uuid);',
  'ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;',
 ].join('\n'));
 const rls=findings.filter(f=>f.check==='rls');
 assert.equal(rls.length,1);
 assert.equal(rls[0].line,2);
});
test('quoted PostgreSQL table names match their quoted RLS enable statement',async()=>{
 const findings=await scanSql([
  'CREATE TABLE "public"."Notes"(id uuid);',
  'ALTER TABLE "public"."Notes" ENABLE ROW LEVEL SECURITY;',
 ].join('\n'));
 assert.equal(findings.filter(f=>f.check==='rls').length,0);
});
const rolePromotionSql=(extra, grant='GRANT UPDATE ON TABLE public.profiles TO authenticated;')=>[
 'CREATE TABLE public.profiles(id uuid, owner_id uuid, role text);',
 grant,
 'CREATE POLICY owner_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);',
 extra,
 "CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') $$;",
 'SELECT public.is_platform_admin();',
].join('\n');
const rolePromotionSqlWithoutOwner=(extra, grant='GRANT UPDATE ON TABLE public.profiles TO authenticated;')=>[
 'CREATE TABLE public.profiles(id uuid, owner_id uuid, role text);',
 grant,
 extra,
 "CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') $;",
 'SELECT public.is_platform_admin();',
].join('\n');
test('A1: owner self-update with table-wide UPDATE grant detects role self-promotion without a second broad policy',async()=>{
 const findings=await scanSql(rolePromotionSql(''));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('A3: owner self-update with role-column UPDATE grant detects role self-promotion without a second broad policy',async()=>{
 const findings=await scanSql(rolePromotionSql('', 'GRANT UPDATE (role) ON TABLE public.profiles TO authenticated;'));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('detects a surviving broad permissive UPDATE policy after an owner policy',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);'
 ));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('detects a surviving broad permissive UPDATE policy before an owner policy',async()=>{
 const broad='CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);';
 const owner='CREATE POLICY owner_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);';
 const findings=await scanSql(rolePromotionSql('').replace(owner,broad+'\n'+owner));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('a dropped broad UPDATE policy no longer contributes to the effective policy set',async()=>{
 const sql=rolePromotionSqlWithoutOwner('CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);')
  +'\nDROP POLICY broad_update ON public.profiles;';
 const findings=await scanSql(sql);
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});
test('a broad RESTRICTIVE UPDATE policy is not mistaken for a permissive widening policy',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner(
  'CREATE POLICY broad_restrictive ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);'
 ));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});

test('a policy without an explicit command defaults to FOR ALL and is included',async()=>{
 const broad='CREATE POLICY broad_default ON public.profiles AS PERMISSIVE TO authenticated USING (true) WITH CHECK (true);';
 const findings=await scanSql(rolePromotionSql(broad));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('quoted profile table names use PostgreSQL quoted-name semantics',async()=>{
 const sql=[
  'CREATE TABLE public.profiles(id uuid, role text);',
  'GRANT UPDATE ON TABLE public.profiles TO authenticated;',
  'CREATE POLICY owner_update ON "public"."profiles" FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);',
  'CREATE POLICY broad_update ON "public"."profiles" FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  "CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT role = 'admin' $$;",
  'SELECT public.is_platform_admin();',
 ].join('\n');
 const findings=await scanSql(sql);
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('column-only UPDATE grant on the role column is detected without a second permissive policy',async()=>{
 const findings=await scanSql(rolePromotionSql('', 'GRANT UPDATE (role) ON TABLE public.profiles TO authenticated;'));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('quoted role column UPDATE grant is recognized with quoted relation names',async()=>{
 const sql=[
  'GRANT UPDATE ("role") ON TABLE "public"."profiles" TO authenticated;',
  'CREATE POLICY owner_update ON "public"."profiles" FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);',
  'CREATE POLICY broad_update ON "public"."profiles" AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  "CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT role = 'admin' $$;",
  'SELECT public.is_platform_admin();',
 ].join('\n');
 const findings=await scanSql(sql);
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('an UPDATE grant limited to an unrelated column is not treated as role write access',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  'GRANT UPDATE (display_name) ON TABLE public.profiles TO authenticated;'
 ));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});
test('revoking a role-column UPDATE grant removes the role-promotion signal',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  'GRANT UPDATE (role) ON TABLE public.profiles TO authenticated;\nREVOKE UPDATE (role) ON TABLE public.profiles FROM authenticated;'
 ));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});
test('revoking table-wide UPDATE does not erase a separate role-column grant',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  'GRANT UPDATE (role) ON TABLE public.profiles TO authenticated;\nGRANT UPDATE ON TABLE public.profiles TO authenticated;\nREVOKE UPDATE ON TABLE public.profiles FROM authenticated;'
 ));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('a role-column UPDATE grant to PUBLIC is treated as authenticated write access',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  'GRANT UPDATE (role) ON TABLE public.profiles TO PUBLIC;'
 ));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('a broad policy scoped only to service_role does not widen authenticated policy access',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner(
  'CREATE POLICY broad_service_update ON public.profiles AS PERMISSIVE FOR UPDATE TO service_role USING (true) WITH CHECK (true);'
 ));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});
test('a PUBLIC grant revocation does not erase a separate authenticated grant',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  'GRANT UPDATE (role) ON TABLE public.profiles TO authenticated;\nGRANT UPDATE (role) ON TABLE public.profiles TO PUBLIC;\nREVOKE UPDATE (role) ON TABLE public.profiles FROM PUBLIC;'
 ));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('a PUBLIC role-column grant revoked from PUBLIC removes its own signal',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  'GRANT UPDATE (role) ON TABLE public.profiles TO PUBLIC;\nREVOKE UPDATE (role) ON TABLE public.profiles FROM PUBLIC;'
 ));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});
test('a multi-grantee column grant recognizes authenticated among other roles',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);',
  'GRANT UPDATE (role) ON TABLE public.profiles TO anon, authenticated;'
 ));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});
test('a PUBLIC policy is included in the effective authenticated policy set',async()=>{
 const findings=await scanSql(rolePromotionSql(
  'CREATE POLICY broad_public_update ON public.profiles AS PERMISSIVE FOR UPDATE TO PUBLIC USING (true) WITH CHECK (true);'
 ));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});


test('ALTER POLICY WITH CHECK broadening is reflected in effective policy state',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY secondary_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);',
  'ALTER POLICY secondary_update ON public.profiles WITH CHECK (true);',
 ].join('\n')));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('ALTER POLICY USING broadening is reflected while omitted WITH CHECK is preserved',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY secondary_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (true);',
  'ALTER POLICY secondary_update ON public.profiles USING (true);',
 ].join('\n')));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('ALTER POLICY USING preserves the stored default WITH CHECK expression when omitted',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY secondary_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);',
  'ALTER POLICY secondary_update ON public.profiles USING (true);',
 ].join('\n')));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('ALTER POLICY TO authenticated updates the effective role scope',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY service_update ON public.profiles FOR UPDATE TO service_role USING (true) WITH CHECK (true);',
  'ALTER POLICY service_update ON public.profiles TO authenticated;',
 ].join('\n')));
 assert.ok(findings.some(f=>f.check==='role_self_promotion'));
});

test('ALTER POLICY without TO preserves the original service_role-only scope',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY service_update ON public.profiles FOR UPDATE TO service_role USING (true) WITH CHECK (true);',
  'ALTER POLICY service_update ON public.profiles USING (true);',
 ].join('\n')));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});

test('dropping an altered broad policy removes its contribution',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY secondary_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);',
  'ALTER POLICY secondary_update ON public.profiles WITH CHECK (true);',
  'DROP POLICY secondary_update ON public.profiles;',
 ].join('\n')));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});

test('renaming an altered policy preserves its identity for a later DROP POLICY',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY secondary_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);',
  'ALTER POLICY secondary_update ON public.profiles WITH CHECK (true);',
  'ALTER POLICY secondary_update ON public.profiles RENAME TO widened_update;',
  'DROP POLICY widened_update ON public.profiles;',
 ].join('\n')));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});

test('ALTER POLICY on a different table does not alter profile policy state',async()=>{
 const findings=await scanSql(rolePromotionSqlWithoutOwner([
  'CREATE POLICY secondary_update ON public.profiles FOR UPDATE TO service_role USING (true) WITH CHECK (true);',
  'ALTER POLICY secondary_update ON public.other_table WITH CHECK (true);',
 ].join('\n')));
 assert.ok(!findings.some(f=>f.check==='role_self_promotion'));
});
