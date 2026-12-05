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
import {
  verifyMainBranchProtection,
  verifyReleaseEnvironment,
  verifyImmutableBetaTagRuleset,
  verifyMergedPullRequestReview,
  verifyExternalAccuracyReleaseEvidence,
} from './foxy-release-governance.mjs';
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
  assert.equal(CAPABILITIES.packageVersion, AGENTSHIELD_VERSION);
  assert.ok(CAPABILITIES.experimentalAst.shippingNote.includes(AGENTSHIELD_VERSION));
  assert.ok(!CAPABILITIES.experimentalAst.shippingNote.includes('0.7.0-beta.3'));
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

test('release tag parser extracts the exact package version', async () => {
  const source = await read('artifacts/api-server/scripts/agentshield-version.mjs');
  const match = source.match(/AGENTSHIELD_VERSION\s*=\s*'([^']+)'/);
  assert.ok(match, 'Package version source must contain the expected named constant.');
  assert.equal(match[1], AGENTSHIELD_VERSION);
});


test('Foxy GitHub Releases bootstrap has an owner-gated, exact-source prerelease pipeline', async () => {
  const workflow = (await read('.github/workflows/foxy-github-release.yml')).replace(/\r\n/g, '\n');
  const qualification = await read('.github/workflows/agentshield-cross-platform.yml');
  const externalBenchmark = await read('.github/workflows/foxy-external-benchmark.yml');
  assert.ok(externalBenchmark.includes('"docs/FOXY*"'),
    'Release documentation changes must re-run the benchmark so the report remains bound to the exact PR head.');
  assert.ok(externalBenchmark.includes('"artifacts/api-server/release-evidence/foxy-beta6/**"'),
    'Benchmark evidence-pipeline changes must re-run the exact-head benchmark.');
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
  assert.ok(workflow.includes('FOXY_GOVERNANCE_READ_TOKEN'));
  assert.ok(workflow.includes('name: Node 26 LTS runtime compatibility (${{ matrix.os }})'));
  assert.ok(qualification.includes('name: Foxy runtime compatibility (Node 26 LTS) (${{ matrix.os }})'));


  assert.ok(workflow.includes('node-version: "26.14.0"'));
  assert.ok(workflow.includes('needs: [qualify, runtime-compatibility]'));
  assert.ok(qualification.includes('node-version: "24.23.0"'));
  assert.ok(externalBenchmark.includes('node-version: "24.23.0"'));
  assert.ok(qualification.includes('needs: runtime-compatibility'));
  assert.ok(workflow.includes('branches/main/protection'));
  assert.ok(workflow.includes('confirm_environment_foxy_v_is_tag_only'));
  assert.ok(workflow.includes('FOXY_CONFIRM_ENVIRONMENT_TAG_ONLY'));
  assert.ok(workflow.includes('verifyMainBranchProtection'));
  assert.ok(workflow.includes('verifyReleaseEnvironment'));
  assert.ok(workflow.includes('verifyImmutableBetaTagRuleset'));
  assert.ok(workflow.includes('verifyMergedPullRequestReview'));
  assert.ok(workflow.includes('pull-requests: read'));
  assert.ok(workflow.includes('pulls/$release_pr/reviews?per_page=100'));
  assert.ok(workflow.includes('FOXY_RELEASE_SHA'));
  const governance = await read('artifacts/api-server/scripts/foxy-release-governance.mjs');
  assert.ok(governance.includes('Foxy runtime compatibility (Node 26 LTS)'));
  assert.ok(governance.includes('reviews.required_approving_review_count'));
  assert.ok(governance.includes('reviews.dismiss_stale_reviews !== true'));
  assert.ok(governance.includes('reviews.require_last_push_approval !== true'));
  assert.ok(governance.includes('protection.enforce_admins?.enabled !== true'));
  assert.ok(governance.includes('protection.allow_force_pushes'));
  assert.ok(governance.includes('protection.allow_deletions'));
  assert.ok(governance.includes('required_conversation_resolution?.enabled !== true'));
  assert.ok(governance.includes('checks.strict !== true'));
  assert.ok(governance.includes('ownerConfirmedTagOnly !== true'));
  assert.ok(governance.includes('ownerConfirmedNoBypass !== true'));
  assert.ok(governance.includes('review.commit_id !== pr.head.sha'),
    'The approval filter must reject reviews not tied to the exact final PR head.');
  assert.ok(governance.includes('review.state !== "APPROVED"'),
    'The approval filter must reject reviews that are not approvals.');
  assert.ok(governance.includes('review.user.login === pr.user?.login'),
    'The approval filter must reject the PR author.');
  assert.ok(governance.includes('review.user?.type !== "User"'),
    'The approval filter must reject bot and non-human review actors.');
  assert.ok(governance.includes('Foxy immutable beta tags'));
  assert.ok(workflow.includes('(cd artifacts/api-server && node ./scripts/package-agentshield-beta.mjs)'),
    'Release packaging must run from the API-server directory to reproduce the qualification package manifest.');
  assert.ok(workflow.includes('const packageFailures = []'),
    'Release packaging must emit condition-specific integrity diagnostics.');
  assert.ok(governance.includes('verifyExternalAccuracyReleaseEvidence'));
  assert.ok(workflow.includes('Recompute signed external scanner accuracy evidence against the release binary'));
  assert.ok(workflow.includes('FOXY_REVIEWER_TRUST_STORE_SHA256'));
  assert.ok(workflow.includes('FOXY_EXPECTED_REVIEWER_TRUST_SHA256'));
  assert.ok(workflow.includes('approvedPrHeadSha: process.env.FOXY_REVIEWED_HEAD_SHA'),
    'The score evidence must record the exact reviewed PR head.');
  assert.ok(workflow.includes('score-agentshield-external.mjs "$report" "$adjudication" "$reviewer_trust"'));
  assert.ok(workflow.includes('package/dist/agentshield.mjs'));
  assert.ok(workflow.includes('external-benchmark-score-report.json'));
  assert.ok(workflow.includes('external-benchmark-adjudication.json'));
  assert.ok(workflow.includes('benchmark-reviewer-trust.json'));
  assert.equal(qualification.split('artifacts/api-server/release-evidence/**').length - 1, 2,
    'Push and PR qualification must run when committed adjudication evidence changes.');
  const scorer = await read('artifacts/api-server/scripts/score-agentshield-external.mjs');
  assert.ok(scorer.includes('scannerBinarySha256: report.scannerBinarySha256'));
  assert.ok(scorer.includes('verifiedPositiveCases: knownCaseKeys.size'));
  const accuracyEvidenceReadme = await read('artifacts/api-server/release-evidence/foxy-beta6/README.md');
  assert.ok(accuracyEvidenceReadme.includes('Do not add example labels, fabricated cases, or a placeholder score.'));

  assert.ok(workflow.includes('refs/tags/foxy-v*'));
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
  assert.ok(governance.includes('typeVerification: "owner-attested"'));
  assert.equal(workflow.split('ref: ${{ github.sha }}').length - 1, 5);
  assert.ok(!workflow.includes('npm publish'));
  assert.ok(!workflow.split(String.fromCharCode(10)).some(line => /^  (?:push|release):$/.test(line)));
});


test('Foxy-owned workflow actions are pinned to immutable 40-character commits', async () => {
  const files = [
    '.github/workflows/agentshield-cross-platform.yml',
    '.github/workflows/foxy-github-release.yml',
    '.github/workflows/foxy-mcp-beta.yml',
  ];
  const floating = [];
  let actionCount = 0;
  for (const file of files) {
    const source = await read(file);
    for (const match of source.matchAll(/^\s*uses:\s*([^\s#]+)/gm)) {
      const action = match[1];
      if (action.startsWith('./')) continue;
      actionCount += 1;
      const revision = action.slice(action.lastIndexOf('@') + 1);
      if (!/^[a-f0-9]{40}$/i.test(revision)) floating.push(file + ': ' + action);
    }
  }
  assert.ok(actionCount > 0, 'The Foxy workflow audit must inspect external actions.');
  assert.deepEqual(floating, [], 'Every external action in the Foxy release and qualification workflows must use an immutable SHA.');
});



function validMainProtection() {
  return {
    summary: { name: 'main', protected: true },
    protection: {
      enforce_admins: { enabled: true },
      allow_force_pushes: { enabled: false },
      allow_deletions: { enabled: false },
      required_conversation_resolution: { enabled: true },
      required_pull_request_reviews: {
        required_approving_review_count: 1,
        dismiss_stale_reviews: true,
        require_last_push_approval: true,
        bypass_pull_request_allowances: { users: [], teams: [], apps: [] },
      },
      required_status_checks: {
        strict: true,
        contexts: [
          'Foxy release qualification (ubuntu-latest)',
          'Foxy release qualification (macos-latest)',
          'Foxy release qualification (windows-latest)',
          'Foxy runtime compatibility (Node 26 LTS) (ubuntu-latest)',
          'Foxy runtime compatibility (Node 26 LTS) (macos-latest)',
          'Foxy runtime compatibility (Node 26 LTS) (windows-latest)',
        ],
      },
    },
  };
}

function validReleaseEnvironment() {
  return {
    name: 'foxy-github-release',
    protection_rules: [{
      type: 'required_reviewers',
      reviewers: [{ type: 'User', id: 42 }],
      prevent_self_review: true,
    }],
    deployment_branch_policy: {
      custom_branch_policies: true,
      protected_branches: false,
    },
  };
}

function validEnvironmentPolicies() {
  return { branch_policies: [{ name: 'foxy-v*' }] };
}

function validBetaTagRuleset() {
  return {
    name: 'Foxy immutable beta tags',
    target: 'tag',
    enforcement: 'active',
    conditions: { ref_name: { include: ['refs/tags/foxy-v*'], exclude: [] } },
    rules: [{ type: 'deletion' }, { type: 'non_fast_forward' }],
    bypass_actors: [],
  };
}

test('release governance verifier accepts only fully protected main policy', () => {
  const result = verifyMainBranchProtection(validMainProtection().summary, validMainProtection().protection);
  assert.equal(result.verified, true);
  assert.equal(result.requiredApprovals, 1);
  assert.equal(result.latestPushApproval, true);
  assert.equal(result.enforceAdmins, true);

  const noApproval = validMainProtection();
  noApproval.protection.required_pull_request_reviews.required_approving_review_count = 0;
  assert.throws(() => verifyMainBranchProtection(noApproval.summary, noApproval.protection), /approving pull-request reviews/);

  const staleReview = validMainProtection();
  staleReview.protection.required_pull_request_reviews.dismiss_stale_reviews = false;
  assert.throws(() => verifyMainBranchProtection(staleReview.summary, staleReview.protection), /dismiss stale approvals/);

  const lastPush = validMainProtection();
  lastPush.protection.required_pull_request_reviews.require_last_push_approval = false;
  assert.throws(() => verifyMainBranchProtection(lastPush.summary, lastPush.protection), /latest reviewable push/);

  const adminBypass = validMainProtection();
  adminBypass.protection.enforce_admins.enabled = false;
  assert.throws(() => verifyMainBranchProtection(adminBypass.summary, adminBypass.protection), /administrators/);

  const forcePush = validMainProtection();
  forcePush.protection.allow_force_pushes.enabled = true;
  assert.throws(() => verifyMainBranchProtection(forcePush.summary, forcePush.protection), /Force pushes/);

  const deleteBranch = validMainProtection();
  deleteBranch.protection.allow_deletions = { enabled: true };
  assert.throws(() => verifyMainBranchProtection(deleteBranch.summary, deleteBranch.protection), /Deletion of main/);

  const bypass = validMainProtection();
  bypass.protection.required_pull_request_reviews.bypass_pull_request_allowances.apps = ['automation'];
  assert.throws(() => verifyMainBranchProtection(bypass.summary, bypass.protection), /explicitly expose empty user, team and app pull-request review bypass lists/);

  const missingReviewBypass = validMainProtection();
  delete missingReviewBypass.protection.required_pull_request_reviews.bypass_pull_request_allowances;
  assert.throws(() => verifyMainBranchProtection(missingReviewBypass.summary, missingReviewBypass.protection), /explicitly expose empty/);

  const staleChecks = validMainProtection();
  staleChecks.protection.required_status_checks.strict = false;
  assert.throws(() => verifyMainBranchProtection(staleChecks.summary, staleChecks.protection), /strict up-to-date/);

  const missingCheck = validMainProtection();
  missingCheck.protection.required_status_checks.contexts.pop();
  assert.throws(() => verifyMainBranchProtection(missingCheck.summary, missingCheck.protection), /missing required Foxy qualification checks/);
  assert.throws(() => verifyMainBranchProtection(validMainProtection().summary, null), /detailed main branch-protection response/);
  const unresolved = validMainProtection();
  unresolved.protection.required_conversation_resolution.enabled = false;
  assert.throws(() => verifyMainBranchProtection(unresolved.summary, unresolved.protection), /conversations to be resolved/);
  assert.throws(() => verifyReleaseEnvironment(validReleaseEnvironment(), validEnvironmentPolicies(), false), /created as type=tag/);

});

test('release environment permits exactly one protected foxy-v* tag deployment policy', () => {
  const result = verifyReleaseEnvironment(validReleaseEnvironment(), validEnvironmentPolicies(), true);
  assert.equal(result.verified, true);
  assert.deepEqual(result.deploymentPolicy, { name: 'foxy-v*', type: 'tag', typeVerification: 'owner-attested' });

  const selfReview = validReleaseEnvironment();
  selfReview.protection_rules[0].prevent_self_review = false;
  assert.throws(() => verifyReleaseEnvironment(selfReview, validEnvironmentPolicies(), true), /prevent self-review/);

  const wrongPattern = validEnvironmentPolicies();
  wrongPattern.branch_policies[0].name = 'main';
  assert.throws(() => verifyReleaseEnvironment(validReleaseEnvironment(), wrongPattern, true), /exactly one deployment policy/);

  const broadPolicy = validEnvironmentPolicies();
  broadPolicy.branch_policies.push({ name: 'main', type: 'branch' });
  assert.throws(() => verifyReleaseEnvironment(validReleaseEnvironment(), broadPolicy, true), /exactly one deployment policy/);
});

test('immutable beta tag verifier rejects missing protections, exclusions and bypass actors', () => {
  const result = verifyImmutableBetaTagRuleset(validBetaTagRuleset(), true);
  assert.equal(result.verified, true);
  assert.equal(result.bypassActors, 0);

  const bypass = validBetaTagRuleset();
  bypass.bypass_actors = [{ actor_id: 1 }];
  assert.throws(() => verifyImmutableBetaTagRuleset(bypass, true), /bypass actors/);

  const missingBypassField = validBetaTagRuleset();
  delete missingBypassField.bypass_actors;
  assert.equal(verifyImmutableBetaTagRuleset(missingBypassField, true).verified, true,
    'Read-only GitHub ruleset responses omit bypass_actors; the owner must attest that the UI list is empty.');
  assert.throws(() => verifyImmutableBetaTagRuleset(missingBypassField, false), /owner must attest/);

  const wrongScope = validBetaTagRuleset();
  wrongScope.conditions.ref_name.include = ['refs/tags/*'];
  assert.throws(() => verifyImmutableBetaTagRuleset(wrongScope, true), /only refs\/tags\/foxy-v\*/);

  const missingDeleteRule = validBetaTagRuleset();
  missingDeleteRule.rules = [{ type: 'non_fast_forward' }];
  assert.throws(() => verifyImmutableBetaTagRuleset(missingDeleteRule, true), /block deletion/);

  assert.throws(() => verifyImmutableBetaTagRuleset(validBetaTagRuleset(), false), /owner must attest/);
});


function validMergedFoxyPullRequest() {
  return {
    number: 74,
    state: 'closed',
    merged: true,
    merge_commit_sha: 'a'.repeat(40),
    head: { sha: 'b'.repeat(40) },
    base: { ref: 'main' },
    user: { login: 'Darkhero766' },
  };
}

function validHumanApproval() {
  return {
    state: 'APPROVED',
    commit_id: 'b'.repeat(40),
    submitted_at: '2026-12-02T12:00:00Z',
    body: [
      'Foxy independent security review',
      'Reviewed head SHA: ' + 'b'.repeat(40),
      'Package manifest SHA-256: ' + 'c'.repeat(64),
      'Scope inspected: workspace boundaries, MCP, SQLite queue, installer and release workflows',
      'Tests executed: exact-source regression suite and synthetic exploit reproductions',
      'Findings: reviewed all Critical/High candidates; remaining items listed below',
      'Critical/High disposition: none-open',
      'Residual risks: documented unsupported language analysis and host acceptance limits',
      'Verdict: APPROVE',
    ].join('\\n'),
    user: { login: 'independent-reviewer', type: 'User' },
    author_association: 'COLLABORATOR',
    repository_permission: 'write',
  };
}

test('release requires an independent human approval on the exact merged PR head', () => {
  const pr = validMergedFoxyPullRequest();
  const pages = [[
    {
      state: 'APPROVED',
      commit_id: 'b'.repeat(40),
      submitted_at: '2026-12-02T11:00:00Z',
      user: { login: 'Darkhero766', type: 'User' },
    },
    validHumanApproval(),
  ]];
  const result = verifyMergedPullRequestReview(pr, pages, 'a'.repeat(40), 'c'.repeat(64), 74);
  assert.equal(result.verified, true);
  assert.deepEqual(result.reviewerLogins, ['independent-reviewer']);

  assert.throws(() => verifyMergedPullRequestReview(pr, [[]], 'c'.repeat(40), 'c'.repeat(64), 74), /merge commit/);
  assert.throws(() => verifyMergedPullRequestReview(pr, [[{
    ...validHumanApproval(), commit_id: 'c'.repeat(40),
  }]], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  assert.throws(() => verifyMergedPullRequestReview(pr, [[{
    ...validHumanApproval(), user: { login: 'Darkhero766', type: 'User' },
  }]], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  assert.throws(() => verifyMergedPullRequestReview(pr, [[{
    ...validHumanApproval(), user: { login: 'foxy-review-bot[bot]', type: 'Bot' },
  }]], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  assert.throws(() => verifyMergedPullRequestReview(pr, [[{
    ...validHumanApproval(), author_association: 'NONE',
  }]], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  assert.throws(() => verifyMergedPullRequestReview(pr, [[{
    ...validHumanApproval(), repository_permission: 'read',
  }]], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  const stale = [...pages[0], {
    state: 'CHANGES_REQUESTED',
    commit_id: 'b'.repeat(40),
    submitted_at: '2026-12-02T13:00:00Z',
    user: { login: 'independent-reviewer', type: 'User' },
  }];
  assert.throws(() => verifyMergedPullRequestReview(pr, [stale], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  const notMerged = { ...pr, merged: false };
  assert.throws(() => verifyMergedPullRequestReview(notMerged, pages, 'a'.repeat(40), 'c'.repeat(64), 74), /merged PR/);

  assert.throws(() => verifyMergedPullRequestReview(pr, [[{
    ...validHumanApproval(), body: 'Verdict: APPROVE',
  }]], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  assert.throws(() => verifyMergedPullRequestReview(pr, [[{
    ...validHumanApproval(), body: validHumanApproval().body.replace('none-open', 'one open critical'),
  }]], 'a'.repeat(40), 'c'.repeat(64), 74), /non-author human/);
  assert.throws(() => verifyMergedPullRequestReview(pr, pages, 'a'.repeat(40), 'bad-digest', 74), /package-content SHA-256/);
});


function validExternalAccuracyReleaseScore() {
  return {
    schemaVersion: 1,
    benchmarkType: 'independently_adjudicated_external_project_accuracy',
    releaseEvidenceReadyForHumanDecision: true,
    blockers: [],
    scannerRevision: 'a'.repeat(40),
    scannerBinarySha256: 'b'.repeat(64),
    datasetManifestSha256: 'c'.repeat(64),
    sourceReportSha256: 'd'.repeat(64),
    adjudicationPayloadSha256: 'e'.repeat(64),
    reviewerIdentityVerification: { verifiedReviewerIds: ['reviewer-a', 'reviewer-b'] },
    verifiedPositiveCases: 30,
    negativeControls: { reviewed: 30, specificity: 0.99 },
    totals: { tp: 27, fp: 1, fn: 3, uncertain: 0, duplicates: 2 },
    criticalHighPrecision: 0.96,
    precision: 0.96,
    recall: 0.9,
    perRule: { rule_a: {} },
    perSeverity: { High: {} },
    perRuleSeverity: { 'rule_a|High': {} },
    metrics: {
      scanFailureRate: 0,
      coverage: { projectStatuses: { failed: 0 } },
    },
  };
}

test('external accuracy release gate binds signed adjudication to exact scanner and dataset', () => {
  const score = validExternalAccuracyReleaseScore();
  const result = verifyExternalAccuracyReleaseEvidence(score, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40));
  assert.equal(result.verified, true);
  assert.equal(result.verifiedPositiveCases, 30);
  assert.equal(result.negativeControls, 30);

  assert.throws(() => verifyExternalAccuracyReleaseEvidence(score, 'f'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /scanner shipped/);
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(score, 'b'.repeat(64), 'f'.repeat(64), 'a'.repeat(40)), /dataset/);
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(score, 'b'.repeat(64), 'c'.repeat(64), 'f'.repeat(40)), /exact PR head/);

  const noSecondReviewer = validExternalAccuracyReleaseScore();
  noSecondReviewer.reviewerIdentityVerification.verifiedReviewerIds = ['reviewer-a', 'reviewer-a'];
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(noSecondReviewer, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /two independently trusted/);

  const tooFewPositives = validExternalAccuracyReleaseScore();
  tooFewPositives.verifiedPositiveCases = 29;
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(tooFewPositives, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /30 independently verified positive/);

  const tooFewNegatives = validExternalAccuracyReleaseScore();
  tooFewNegatives.negativeControls.reviewed = 29;
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(tooFewNegatives, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /30 independently verified positive/);

  const poorCriticalHigh = validExternalAccuracyReleaseScore();
  poorCriticalHigh.criticalHighPrecision = 0.89;
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(poorCriticalHigh, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /90%/);

  const uncertain = validExternalAccuracyReleaseScore();
  uncertain.totals.uncertain = 1;
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(uncertain, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /uncertain alerts/);

  const scanFailure = validExternalAccuracyReleaseScore();
  scanFailure.metrics.scanFailureRate = 0.1;
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(scanFailure, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /scan failures/);

  const blockers = validExternalAccuracyReleaseScore();
  blockers.blockers = ['Missing signoff'];
  assert.throws(() => verifyExternalAccuracyReleaseEvidence(blockers, 'b'.repeat(64), 'c'.repeat(64), 'a'.repeat(40)), /unresolved adjudication blockers/);
});
