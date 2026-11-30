import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAPABILITIES, printCapabilities } from './agentshield-capabilities.mjs';
import { digestPackageFileManifest, verifyPackageFileManifest } from './package-agentshield-beta.mjs';
import { AGENTSHIELD_VERSION } from './agentshield-version.mjs';
const exec=promisify(execFile);
const scripts=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(scripts,'../../..');
const read=relative=>readFile(path.join(root,relative),'utf8');

test('package file manifests are canonical, complete and tamper-evident', () => {
  const packageFileDigests = [
    { path: 'README.md', bytes: 5, sha256: 'a'.repeat(64) },
    { path: 'package.json', bytes: 7, sha256: 'b'.repeat(64) },
  ];
  const evidence = {
    packagedFiles: packageFileDigests.length,
    packageFileDigests,
    packageContentSha256: digestPackageFileManifest(packageFileDigests),
  };
  assert.equal(verifyPackageFileManifest(evidence), true);
  assert.equal(verifyPackageFileManifest({ ...evidence, packageContentSha256: '0'.repeat(64) }), false);
  assert.equal(verifyPackageFileManifest({ ...evidence, packageFileDigests: [...packageFileDigests].reverse() }), false);
  assert.equal(verifyPackageFileManifest({ ...evidence, packageFileDigests: [packageFileDigests[0], packageFileDigests[0]] }), false);
  assert.equal(verifyPackageFileManifest({
    ...evidence,
    packageFileDigests: [{ path: '../escape', bytes: 1, sha256: 'c'.repeat(64) }],
    packagedFiles: 1,
  }), false);
  assert.equal(verifyPackageFileManifest({
    ...evidence,
    packageFileDigests: [{ path: 'README.md', bytes: -1, sha256: 'a'.repeat(64) }],
    packagedFiles: 1,
  }), false);
  assert.equal(verifyPackageFileManifest({ ...evidence, packagedFiles: 3 }), false);
});

test('asynchronous scan deduplication is bound to a content-aware workspace snapshot', async () => {
  const sdk = await read('artifacts/api-server/scripts/agentshield-mcp-sdk.mjs');
  const jobs = await read('artifacts/api-server/scripts/agentshield-jobs.mjs');
  const server = await read('artifacts/api-server/scripts/agentshield-mcp-server.mjs');
  assert.match(sdk, /snapshot_fingerprint:\s*snapshot\.fingerprint/);
  assert.match(sdk, /args\.scope\s*===\s*'full'[\s\S]*?fullWorkspaceSnapshot/);
  assert.match(sdk, /workspaceSnapshot\(workspace,[\s\S]*?args\.base_ref/);
  assert.match(jobs, /JSON\.stringify\(\[canonicalWorkspace, baseRef, scope, snapshotFingerprint\]\)/);
  assert.match(server, /export async function fullWorkspaceSnapshot/);
});

test('capability registry distinguishes supported heuristics and unimplemented language-specific SAST',()=>{
  assert.equal(CAPABILITIES.staticScanner.codeLanguages.length,4);
  assert.deepEqual(CAPABILITIES.staticScanner.codeLanguages.map(x=>x.name),['JavaScript','TypeScript','Python','SQL']);
  assert.equal(CAPABILITIES.staticScanner.codeLanguages.find(x=>x.name==='Python').coverage,'limited_pattern_heuristics_not_ast');
  assert.ok(!CAPABILITIES.staticScanner.unsupportedDedicatedSast.includes('Python'));
  assert.ok(CAPABILITIES.staticScanner.partialLanguageHeuristics.Go);
  assert.ok(!CAPABILITIES.staticScanner.codeLanguages.some(x=>x.name==='Go'));
  assert.equal(CAPABILITIES.securityGuarantee,false);
  assert.equal(CAPABILITIES.experimentalAst.status,'opt_in_beta_package_supported');
  assert.equal(CAPABILITIES.ai.status,'opt_in_local_advisory_only');
});
test('capabilities produces accurate offline JSON and readable text',async()=>{
  const json=JSON.parse(printCapabilities('json'));
  assert.equal(json.schemaVersion,1);
  assert.match(printCapabilities('text'),/not a security certification/i);
  assert.throws(()=>printCapabilities('xml'));
  const r=await exec(process.execPath,[path.join(scripts,'vibesane.mjs'),'capabilities','--format','json']);
  assert.equal(JSON.parse(r.stdout).ai.cannot[0],'change static verdict');
});
test('web frontend reads usage but does not create, update or insert billing/quota records',async()=>{
  const src=await read('artifacts/vibeguard/src/contexts/AuthContext.tsx');
  assert.match(src,/\.from\('usage'\)\.select/);
  assert.doesNotMatch(src,/\.from\('usage'\)\.(?:insert|update|upsert|delete)/);
  assert.doesNotMatch(src,/\.from\('github_tokens'\)/);
  assert.match(src,/\/api\/github\/token\/status/);
});
test('authenticated web scans fail closed if quota verification fails',async()=>{
  const src=await read('artifacts/api-server/src/routes/scans.ts');
  assert.match(src,/Could not verify account scan quota; refusing to scan/);
  assert.match(src,/res\.status\(503\)\.json\(\{ error: "Unable to verify scan allowance/);
  assert.doesNotMatch(src,/continuing scan for compatibility/);
});
test('scan usage accounting happens before returning or caching results',async()=>{
  const src=await read('artifacts/api-server/src/routes/scans.ts');
  const start=src.indexOf('const response = CreateScanResponse.parse(finalReport)');
  const consume=src.indexOf('await consumePublicScan(req.userId)',start);
  const cache=src.indexOf('cacheScanResult(finalReport.repo, finalReport)',start);
  const send=src.indexOf('res.json(response)',start);
  assert.ok(start>=0 && consume>start && cache>consume && send>cache);
  assert.match(src,/res\.status\(status === 429 \? 429 : 503\)/);
});
test('unapproved Supabase lockdown SQL is separated from applied migration ledger',async()=>{
  const src=await read('supabase/review-only/PROPOSED_USAGE_ENTITLEMENT_LOCKDOWN.sql');
  assert.match(src,/REVOKE ALL PRIVILEGES ON TABLE public\.usage FROM PUBLIC, anon, authenticated/);
  assert.match(src,/GRANT SELECT ON TABLE public\.usage TO authenticated/);
  assert.match(src,/DROP POLICY IF EXISTS "Users can update their own usage"/);
  assert.match(src,/DO NOT EXECUTE IN AUTOMATED CI/);
});
test('hybrid TypeScript taint is opt-in and does not send source to a local model',async()=>{
  const src=await read('artifacts/api-server/scripts/agentshield-hybrid.mjs');
  assert.match(src,/enableAst:\s*false/);
  assert.match(src,/enableLocalAI:\s*false/);
  assert.match(src,/const findings = \[\.\.\.staticResult\.findings,/);
  assert.match(src,/ast\.taintFindings/);
  assert.match(src,/sourceSentToModel:false/);
});
test('hybrid worker has a bounded timeout, heap and restricted child environment',async()=>{
  const src=await read('artifacts/api-server/scripts/agentshield-hybrid.mjs');
  assert.match(src,/--max-old-space-size=256/);
  assert.match(src,/timeout:10_000/);
  assert.match(src,/NODE_OPTIONS:''/);
});
test('beta installer includes capability metadata and only audited bundled AST dependencies',async()=>{
  const pack=await read('artifacts/api-server/scripts/package-agentshield-beta.mjs');
  assert.match(pack,/agentshield-capabilities\.mjs/);
  assert.match(pack,/agentshield-ast-worker\.cjs/);
  assert.match(pack,/THIRD_PARTY_NOTICES\.txt/);
  assert.match(pack,/name:\s*'@vibesane\/foxy'/);
  assert.match(pack,/publishConfig:\s*\{\s*access:\s*'public'/);
  assert.doesNotMatch(pack,/private:\s*true/);
  assert.match(pack,/published:\s*false/);
  assert.match(pack,/license:\s*'Apache-2.0'/);
  assert.match(pack,/FOXY-LICENSE-APACHE-2.0\.txt/);
  assert.match(pack,/FOXY-NOTICE\.txt/);
  assert.doesNotMatch(pack,/license:\s*'UNLICENSED'/);
});

test('Foxy Apache-2.0 grant is scoped and its copyright/third-party notices are present',async()=>{
  const license=await read('artifacts/api-server/FOXY-LICENSE-APACHE-2.0.txt');
  const notice=await read('artifacts/api-server/FOXY-NOTICE.txt');
  const policy=await read('docs/FOXY_LICENSE_AND_OWNERSHIP.md');
  const contribution=await read('docs/FOXY_CONTRIBUTING.md');
  const releaseChecklist=await read('artifacts/api-server/agentshield-beta/RELEASE_CHECKLIST.md');
  assert.match(license,/Apache License\s+Version 2\.0/);
  assert.match(notice,/Copyright 2026 Md Faizal/);
  assert.match(notice,/identify the origin/i);
  assert.doesNotMatch(notice,/docs\/FOXY_LICENSE_AND_OWNERSHIP\.md/);
  assert.match(policy,/Apache License 2\.0/);
  assert.ok(policy.includes('does **not** grant a license to the rest'));
  assert.match(policy,/Md Faizal/);
  assert.match(policy,/Developer Certificate of Origin/i);
  assert.match(contribution,/git commit -s/);
  assert.match(contribution,/Signed-off-by/);
  assert.match(releaseChecklist,/exact npm archive declares `Apache-2\.0`/);
  assert.match(releaseChecklist,/copyright assignment\/authority/i);
  assert.match(releaseChecklist,/`@vibesane` npm organization/);
  assert.match(releaseChecklist,/Trusted Publishing \(OIDC\)/);
});
test('production planning never silently replays the legacy Supabase migration script',async()=>{
  const plan=await read('supabase/review-only/PROPOSED_USAGE_ENTITLEMENT_LOCKDOWN.sql');
  assert.match(plan,/explicit approval/);
  assert.match(plan,/test new registration/i);
});

test('authenticated plan code has no request-triggered schema DDL',async()=>{
  const plan=await read('artifacts/api-server/src/lib/plan.ts');
  assert.doesNotMatch(plan,/(?:ALTER\s+TABLE|CREATE\s+TABLE|CREATE\s+INDEX)\s+public\.usage/i);
  assert.match(plan,/information_schema\.columns/);
  assert.match(plan,/approved database migration is required/);
});
test('Dodo billing and webhook request paths never self-migrate schema',async()=>{
  const billing=await read('artifacts/api-server/src/routes/dodo.ts');
  assert.doesNotMatch(billing,/(?:ALTER\s+TABLE|CREATE\s+TABLE|CREATE\s+INDEX)\s+(?:public\.)?(?:usage|dodo_webhook_events|hackathon_redemptions)/i);
  assert.match(billing,/information_schema\.columns/);
  assert.match(billing,/schema is incomplete/);
});


test('all GitHub token CRUD stays on privileged DB, not user JWT PostgREST',async()=>{
  const route=await read('artifacts/api-server/src/routes/github.ts');
  const lib=await read('artifacts/api-server/src/lib/github.ts');
  const frontend=await read('artifacts/vibeguard/src/contexts/AuthContext.tsx');
  assert.doesNotMatch(route+lib,/\/rest\/v1\/github_tokens/);
  assert.doesNotMatch(frontend,/\.from\('github_tokens'\)/);
  assert.match(route,/GET \/github\/token\/status/);
  assert.match(route,/Cache-Control", "no-store"/);
  assert.match(route,/res\.json\(\{ connected:/);
  assert.doesNotMatch(route,/res\.json\(\{\s*encrypted_token/);
  assert.match(lib,/SELECT encrypted_token FROM public\.github_tokens WHERE owner = \$1 LIMIT 1/);
});
test('token and audit lockdown is isolated as review-only SQL with fail-closed grants',async()=>{
  const p=await read('supabase/review-only/PROPOSED_GITHUB_TOKEN_AUDIT_LOCKDOWN.sql');
  assert.match(p,/REVOKE ALL PRIVILEGES ON TABLE public\.github_tokens FROM PUBLIC, anon, authenticated/);
  assert.match(p,/DROP POLICY IF EXISTS "Users can manage their own github token"/);
  assert.match(p,/GRANT SELECT ON TABLE public\.audit_runs TO authenticated/);
  assert.match(p,/NOT a deployable migration/);
});
test('frontend does not falsely report successful GitHub disconnect after API failure',async()=>{
  const src=await read('artifacts/vibeguard/src/contexts/AuthContext.tsx');
  assert.match(src,/if \(!response\.ok\) throw new Error\('GitHub disconnection failed'\)/);
  assert.match(src,/setHasGithubToken\(null\)/);
});


test('release tag parser extracts the exact package version', async () => {
  const source = await read('artifacts/api-server/scripts/agentshield-version.mjs');
  const match = source.match(/AGENTSHIELD_VERSION\s*=\s*'([^']+)'/);
  assert.ok(match, 'Package version source must contain the expected named constant.');
  assert.equal(match[1], AGENTSHIELD_VERSION);
});

test('Foxy publication workflow is manual, version-bound, protected and OIDC-only', async () => {
  const workflow = await read('.github/workflows/foxy-publish.yml');
  assert.ok(workflow.includes('workflow_dispatch:'));
  assert.ok(workflow.includes('default: false'));
  assert.ok(workflow.includes('refs/tags/foxy-v*'));
  assert.ok(workflow.includes("source.match(/AGENTSHIELD_VERSION\\s*=\\s*'([^']+)'/)"));
  assert.ok(workflow.includes('merge-base --is-ancestor'));
  assert.ok(workflow.includes('environment:') && workflow.includes('name: npm-release'));
  assert.ok(workflow.includes('id-token: write'));
  assert.ok(workflow.includes('package-manager-cache: false'));
  assert.ok(workflow.includes('npm publish "$FOXY_ARCHIVE" --access public --tag beta --provenance --ignore-scripts'));
  assert.ok(workflow.includes('if: ${{ inputs.confirm_publication == true }}'));
  assert.ok(workflow.includes('verify-cross-platform-package:'));
  assert.ok(workflow.includes('needs: [validate-ref, qualify, verify-cross-platform-package]'));
  assert.ok(workflow.includes('actions/download-artifact@018cc2cf5baa6db3ef3c5f8a56943fffe632ef53'));
  assert.ok(workflow.includes('report.packageContentSha256'));
  assert.ok(workflow.includes('report.packageFileDigests'));
  assert.ok(workflow.includes('report.revisionValid !== true'));
  assert.ok(workflow.includes('report.benchmarkTargetsMet !== true'));
  assert.ok(workflow.includes('regression.passed !== regression.tests'));
  assert.ok(workflow.includes('allStepsPassed'));
  assert.equal(workflow.split('ref: ${{ github.sha }}').length - 1, 3);
  assert.ok(!workflow.includes('ref: ${{ github.ref }}'));
  assert.ok(workflow.includes('verifyPackageFileManifest'));
  assert.ok(workflow.includes("const requiredFiles = ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.txt'];"));
  assert.ok(!workflow.includes('NODE_AUTH_TOKEN: ${{ secrets.'));
  assert.ok(!workflow.split(String.fromCharCode(10)).some(line => /^  (?:push|release):$/.test(line)));
});

test('Foxy GitHub Releases bootstrap has an owner-gated, exact-source prerelease pipeline', async () => {
  const workflow = (await read('.github/workflows/foxy-github-release.yml')).replace(/\r\n/g, '\n');
  const qualification = await read('.github/workflows/agentshield-cross-platform.yml');
  assert.equal(qualification.split('.github/workflows/foxy-github-release.yml').length - 1, 2,
    'Push and PR qualification filters must run when the owner-gated GitHub release workflow changes.');
  assert.ok(workflow.includes('workflow_dispatch:'));
  assert.ok(workflow.includes('confirm_github_release:'));
  assert.ok(workflow.includes('confirm_independent_security_review:'));
  assert.ok(workflow.includes('confirm_real_host_acceptance:'));
  assert.ok(workflow.includes('confirm_tag_ruleset_no_bypass_actors:'));
  assert.ok(workflow.includes('FOXY_CONFIRM_NO_BYPASS'));
  assert.ok(workflow.includes('default: false'));
  assert.ok(workflow.includes('refs/tags/foxy-v*'));
  assert.ok(workflow.includes('merge-base --is-ancestor'));
  assert.ok(workflow.includes('environment:') && workflow.includes('name: foxy-github-release'));
  assert.ok(workflow.includes('required_reviewers'));
  assert.ok(workflow.includes('prevent_self_review!==true'));
  assert.ok(workflow.includes('deployment-branch-policies?per_page=100'));
  assert.ok(workflow.includes('policy.name==="foxy-v*"'));
  assert.ok(workflow.includes('Foxy immutable beta tags'));
  assert.ok(workflow.includes('ruleset.target!=="tag"'));
  assert.ok(workflow.includes('refs/tags/foxy-v*'));
  assert.ok(workflow.includes('ruleTypes.includes("deletion")'));
  assert.ok(workflow.includes('ruleTypes.includes("non_fast_forward")'));
  assert.ok(workflow.includes('bypass.length!==0'));
  assert.ok(workflow.includes('permissions:\n      actions: read\n      contents: write'));
  assert.ok(!workflow.includes('administration: read'),
    'GITHUB_TOKEN permissions must use only documented workflow scopes.');
  assert.ok(workflow.includes('const bypass=ruleset.bypass_actors;'),
    'The publisher must fail closed if GitHub does not expose the tag ruleset bypass list.');
  assert.ok(workflow.includes('if: ${{ inputs.confirm_github_release == true'));
  assert.ok(workflow.includes('inputs.confirm_tag_ruleset_no_bypass_actors == true'));
  assert.ok(workflow.includes('gh release upload "$tag" "$FOXY_ARCHIVE"'));
  assert.ok(workflow.includes('draft=true') && workflow.includes('prerelease=true'));
  assert.ok(workflow.includes('draft=false'));
  assert.ok(workflow.includes('a.digest!=="sha256:"+process.env.FOXY_EXPECTED_SHA'),
    'Release publishing must reject an asset whose GitHub SHA-256 digest differs from the verified archive.');
  assert.ok(workflow.includes('report.gitRevision !== sha'));
  assert.ok(workflow.includes('const installerVersion = installerSource.match'));
  assert.ok(workflow.includes('public Foxy page version must match exactly'));
  assert.ok(workflow.includes('const expectedArchiveName ='));
  assert.ok(workflow.includes('report.packageFileDigests.length !== 33'));
  assert.ok(workflow.includes('verifyPackageFileManifest'));
  assert.ok(workflow.includes('result.published !== false'));
  assert.ok(workflow.includes('owner-attested'));
  assert.equal(workflow.split('ref: ${{ github.sha }}').length - 1, 3);
  assert.ok(!workflow.includes('npm publish'));
  assert.ok(!workflow.split(String.fromCharCode(10)).some(line => /^  (?:push|release):$/.test(line)));
});

test('all repository workflow actions are pinned to immutable 40-character commits', async () => {
  const directory = path.join(root, '.github', 'workflows');
  const files = (await readdir(directory)).filter(file => /\.ya?ml$/i.test(file)).sort();
  assert.ok(files.length > 0, 'The workflow audit must enumerate repository workflow files.');
  const floating = [];
  let actionCount = 0;
  for (const file of files) {
    const source = await readFile(path.join(directory, file), 'utf8');
    for (const match of source.matchAll(/^\s*uses:\s*([^\s#]+)/gm)) {
      const action = match[1];
      if (action.startsWith('./')) continue;
      actionCount += 1;
      const revision = action.slice(action.lastIndexOf('@') + 1);
      if (!/^[a-f0-9]{40}$/i.test(revision)) floating.push(file + ': ' + action);
    }
  }
  assert.ok(actionCount > 0, 'The workflow audit must inspect external actions.');
  assert.deepEqual(floating, [], 'Every external GitHub Action must use an immutable commit SHA.');
});

test('Foxy self-update installs the exact validated npm version, never a mutable beta tag', async () => {
  const cli = await read('artifacts/api-server/scripts/vibesane.mjs');
  const start = cli.indexOf('async function updateGlobal');
  const end = cli.indexOf('async function uninstallWorkspace', start);
  assert.ok(start >= 0 && end > start, 'Foxy updater function must be present.');
  const updater = cli.slice(start, end);
  assert.ok(updater.includes('typeof publishedVersion !== \'string\''));
  assert.ok(updater.includes('semverPattern.test(publishedVersion)'));
  assert.ok(updater.includes('`@vibesane/foxy@${publishedVersion}`'));
  assert.ok(updater.includes("'view', '@vibesane/foxy@beta'"),
    'Foxy updater must resolve the official beta dist-tag before selecting a version.');
  const installStart = updater.indexOf("'install', '--global'");
  const installEnd = updater.indexOf('], npmOptions);', installStart);
  assert.ok(installStart >= 0 && installEnd > installStart, 'Global npm install arguments must be present.');
  const installArgs = updater.slice(installStart, installEnd);
  assert.ok(installArgs.includes('`@vibesane/foxy@${publishedVersion}`'));
  assert.ok(!installArgs.includes('@vibesane/foxy@beta'),
    'Foxy updater must install the resolved exact version, not the mutable beta tag.');
});
