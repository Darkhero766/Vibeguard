import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  safeRepoPath, isIgnoredRepoPath, isSupportedSourcePath, selectSourceEntries, sourceCategory, stableFindingId, fetchTree, mapWithConcurrency, reconcileScannedFiles, writeProjectCheckpoint,
} from './benchmark-agentshield-external.mjs';
import { wilsonInterval, scoreExternalBenchmark, safeEvidencePath, reviewerAttestationPayload, reviewerKeyFingerprint } from './score-agentshield-external.mjs';
import { verifyEvidenceBundle } from './verify-foxy-external-benchmark.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('evidence bundle verifier detects changes to scanner, manifest and report pins', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'foxy-evidence-verify-'));
  try {
    const scanner = Buffer.from('fixture scanner');
    const dataset = Buffer.from(JSON.stringify({ projects: [] }) + '\n');
    const scannerHash = createHash('sha256').update(scanner).digest('hex');
    const datasetHash = createHash('sha256').update(dataset).digest('hex');
    const report = { scannerRevision: 'a'.repeat(40), scannerBinarySha256: scannerHash,
      datasetManifestSha256: datasetHash, datasetId: 'fixture', summary: { accuracyMetrics: null }, alerts: [] };
    const reportBytes = Buffer.from(JSON.stringify(report, null, 2) + '\n');
    const reportHash = createHash('sha256').update(reportBytes).digest('hex');
    const adjudication = { status: 'template_only_unreviewed', reportSha256: reportHash,
      scannerRevision: report.scannerRevision, scannerBinarySha256: scannerHash, datasetManifestSha256: datasetHash };
    const content = {
      'external-benchmark-report.json': reportBytes,
      'external-benchmark-report.sha256': Buffer.from(reportHash + '  external-benchmark-report.json\n'),
      'external-benchmark-adjudication.template.json': Buffer.from(JSON.stringify(adjudication)),
      'agentshield.mjs': scanner, 'benchmark-external-projects.v1.json': dataset,
      'benchmark-agentshield-external.mjs': Buffer.from('runner'),
      'score-agentshield-external.mjs': Buffer.from('scorer'),
      'benchmark-reviewer-trust.template.json': Buffer.from(JSON.stringify({ schemaVersion: 1, reviewers: [] })),
      'verify-foxy-external-benchmark.mjs': Buffer.from('verifier'),
    };
    const hashes = {};
    for (const [name, bytes] of Object.entries(content)) {
      await writeFile(path.join(root, name), bytes);
      hashes[name] = createHash('sha256').update(bytes).digest('hex');
    }
    await writeFile(path.join(root, 'benchmark-evidence-manifest.json'), JSON.stringify({
      schemaVersion: 1, fileHashAlgorithm: 'sha256', datasetId: 'fixture',
      scannerRevision: report.scannerRevision, scannerBinarySha256: scannerHash,
      datasetManifestSha256: datasetHash, reportSha256: reportHash, files: hashes,
    }));
    assert.equal((await verifyEvidenceBundle(root, report.scannerRevision)).verified, true);
    await writeFile(path.join(root, 'agentshield.mjs'), 'tampered');
    await assert.rejects(() => verifyEvidenceBundle(root), /Evidence hash mismatch: agentshield.mjs/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('frozen external dataset has 30 unique immutable commits and explicit label classes', async () => {
  const manifest = JSON.parse(await readFile(path.join(here, 'benchmark-external-projects.v1.json'), 'utf8'));
  assert.equal(manifest.projects.length, 30);
  assert.equal(new Set(manifest.projects.map(p => p.id)).size, 30);
  assert.equal(manifest.policy.maxConcurrentProjects, 4);
  assert.equal(manifest.policy.maxScannerFilesPerProject, 200);
  assert.equal(manifest.projects.filter(p => p.cohort === 'vulnerable_training_lab').length, 3);
  assert.equal(manifest.projects.filter(p => p.cohort === 'unlabeled_natural_project').length, 27);
  for (const item of manifest.projects) {
    assert.match(item.commit, /^[a-f0-9]{40}$/);
    assert.ok(item.licenseSpdx);
  }
  assert.match(manifest.selectionMethod, /not presumed clean/i);
});

test('CLI bundle keeps the normal 100-file default and enables only explicit bounded 200-file full scans', async () => {
  const bundleDir = await mkdtemp(path.join(here, '.foxy-cli-test-'));
  const root = await mkdtemp(path.join(os.tmpdir(), 'foxy-cli-cap-'));
  try {
    const bundlePath = path.join(bundleDir, 'cli-test-bundle.mjs');
    await build({
      entryPoints: [path.join(here, 'agentshield-cli.mjs')],
      outfile: bundlePath,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node24',
      sourcemap: false,
      minify: false,
    });
    const cli = await import(pathToFileURL(bundlePath).href);
    assert.equal(cli.options(['scan', '--all']).maxFiles, 100);
    assert.equal(cli.options(['scan', '--all', '--max-files', '200']).maxFiles, 200);
    assert.throws(() => cli.options(['scan', '--all', '--max-files', '201']), /between 1 and 200/);
    assert.throws(() => cli.options(['scan', '--changed', '--max-files', '200']), /only supported with --all/);

    await import('node:child_process').then(({ execFileSync }) =>
      execFileSync('git', ['init', '--quiet'], { cwd: root }));
    await mkdir(path.join(root, 'src'), { recursive: true });
    await Promise.all(Array.from({ length: 150 }, (_, index) =>
      writeFile(path.join(root, 'src', 'file-' + String(index + 1).padStart(3, '0') + '.ts'),
        'export const value' + index + ' = ' + index + ';\n')));
    const defaultScan = await cli.loadFiles(cli.options(['scan', '--all', '--cwd', root]));
    assert.equal(defaultScan.files.length, 100);
    assert.equal(defaultScan.unsupportedChangedPaths.length, 50);
    const expandedScan = await cli.loadFiles(cli.options(['scan', '--all', '--max-files', '200', '--cwd', root]));
    assert.equal(expandedScan.files.length, 150);
    assert.equal(expandedScan.unsupportedChangedPaths.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(bundleDir, { recursive: true, force: true });
  }
});

test('full-scan file cap counts supported source files after filtering arbitrary Git entries', async () => {
  const bundleDir = await mkdtemp(path.join(here, '.foxy-cli-mixed-test-'));
  const root = await mkdtemp(path.join(os.tmpdir(), 'foxy-cli-mixed-cap-'));
  try {
    const bundlePath = path.join(bundleDir, 'cli-test-bundle.mjs');
    await build({ entryPoints: [path.join(here, 'agentshield-cli.mjs')], outfile: bundlePath,
      bundle: true, platform: 'node', format: 'esm', target: 'node24', sourcemap: false, minify: false });
    const cli = await import(pathToFileURL(bundlePath).href);
    await import('node:child_process').then(({ execFileSync }) => execFileSync('git', ['init', '--quiet'], { cwd: root }));
    await mkdir(path.join(root, 'docs'), { recursive: true });
    await mkdir(path.join(root, 'src'), { recursive: true });
    await Promise.all([
      ...Array.from({ length: 240 }, (_, i) => writeFile(path.join(root, 'docs', 'legacy-' + String(i + 1).padStart(3, '0') + '.go'), 'package docs\n')),
      ...Array.from({ length: 150 }, (_, i) => writeFile(path.join(root, 'src', 'file-' + String(i + 1).padStart(3, '0') + '.ts'), 'export const n' + i + ' = ' + i + ';\n')),
    ]);
    const result = await cli.loadFiles(cli.options(['scan', '--all', '--max-files', '200', '--cwd', root]));
    assert.equal(result.files.length, 150);
    assert.equal(result.selected, 150);
    assert.equal(result.unsupportedChangedPaths.length, 240);
    assert.equal(result.ignoredChangedPaths.length, 0);
    assert.equal(result.files.some(file => file.path.endsWith('.go')), false);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(bundleDir, { recursive: true, force: true });
  }
});

test('scanner-reported coverage is reconciled rather than inferred from staged files', () => {
  const provided = [
    { path: 'src/a.ts', bytes: 10, lines: 2 },
    { path: 'src/b.ts', bytes: 20, lines: 3 },
  ];
  const actual = reconcileScannedFiles({ filesScanned: 1, scannedPaths: ['src/b.ts'] }, provided);
  assert.deepEqual(actual.map(file => file.path), ['src/b.ts']);
  assert.throws(() => reconcileScannedFiles({ filesScanned: 2, scannedPaths: ['src/a.ts'] }, provided), /consistent filesScanned/);
  assert.throws(() => reconcileScannedFiles({ filesScanned: 1, scannedPaths: ['src/missing.ts'] }, provided), /unprovided scanned path/);
  assert.throws(() => reconcileScannedFiles({ filesScanned: 2, scannedPaths: ['src/a.ts', 'src/a.ts'] }, provided), /duplicate/);
});

test('completed project checkpoints are atomic, scoped and source-free JSON records', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'foxy-benchmark-checkpoint-'));
  try {
    const project = {
      id: 'P01',
      repository: 'example/project',
      commit: 'a'.repeat(40),
      status: 'partial_coverage',
      scannedFileCount: 3,
      findingCount: 1,
      findings: [{ alertId: 'b'.repeat(64), path: 'src/example.ts', line: 7, title: 'Synthetic finding' }],
      sourceHandling: { projectCodeExecuted: false, rawSourceIncludedInReport: false },
    };
    const checkpoint = await writeProjectCheckpoint(root, project);
    const parsed = JSON.parse(await readFile(checkpoint, 'utf8'));
    assert.equal(parsed.schemaVersion, 1);
    assert.deepEqual(parsed.project, project);
    assert.ok(checkpoint.endsWith('progress-P01.json'));
    await assert.rejects(
      () => writeProjectCheckpoint(root, { ...project, id: '../escape' }),
      /valid frozen project ID/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('bounded project concurrency preserves manifest order', async () => {
  let active = 0;
  let maxActive = 0;
  const input = Array.from({ length: 17 }, (_, i) => i);
  const result = await mapWithConcurrency(input, 4, async value => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await Promise.resolve();
    active -= 1;
    return value * 2;
  });
  assert.deepEqual(result, input.map(value => value * 2));
  assert.ok(maxActive <= 4);
  assert.ok(maxActive > 1);
});

test('scorer evidence paths reject POSIX and Windows traversal forms', () => {
  assert.equal(safeEvidencePath('src/server.ts'), true);
  assert.equal(safeEvidencePath('../escape.ts'), false);
  assert.equal(safeEvidencePath('src/../escape.ts'), false);
  assert.equal(safeEvidencePath("\\\\server\\share\\secret.ts"), false);
  assert.equal(safeEvidencePath("C:\\temp\\secret.ts"), false);
  assert.equal(safeEvidencePath("src\\..\\escape.ts"), false);
  assert.equal(safeEvidencePath(''), false);
});

test('repository path and source filters reject traversal and keep explicit scanner surface', () => {
  assert.equal(safeRepoPath('src/server.ts'), true);
  assert.equal(safeRepoPath('../escape.ts'), false);
  assert.equal(safeRepoPath('/absolute.ts'), false);
  assert.equal(safeRepoPath('src\\..\\escape.ts'), false);
  assert.equal(isIgnoredRepoPath('node_modules/pkg/index.ts'), true);
  assert.equal(isSupportedSourcePath('app/api/route.ts'), true);
  assert.equal(isSupportedSourcePath('.env.production'), true);
  assert.equal(isSupportedSourcePath('README.md'), false);
  assert.equal(isSupportedSourcePath('src/thing.php'), false);
});

test('tree selection enforces symlink, file-count, per-file and total-byte limits', () => {
  const entries = [
    { path: 'src/a.ts', mode: '100644', type: 'blob', size: 4, sha: 'a'.repeat(40) },
    { path: 'src/b.ts', mode: '100644', type: 'blob', size: 4, sha: 'b'.repeat(40) },
    { path: 'src/link.ts', mode: '120000', type: 'blob', size: 4, sha: 'c'.repeat(40) },
    { path: 'src/large.ts', mode: '100644', type: 'blob', size: 20, sha: 'd'.repeat(40) },
    { path: 'node_modules/pkg/index.ts', mode: '100644', type: 'blob', size: 3, sha: 'e'.repeat(40) },
    { path: 'src/thing.php', mode: '100644', type: 'blob', size: 3, sha: 'f'.repeat(40) },
  ];
  const result = selectSourceEntries(entries, { maxFiles: 1, maxFileBytes: 10, maxTotalBytes: 5, selectionSeed: 'fixture' });
  assert.deepEqual(result.selected.map(x => x.path), ['src/a.ts']);
  assert.deepEqual(result.symlinks, ['src/link.ts']);
  assert.deepEqual(result.skipped.fileTooLarge, ['src/large.ts']);
  assert.deepEqual(result.skipped.fileLimit, ['src/b.ts']);
  assert.deepEqual(result.ignored, ['node_modules/pkg/index.ts']);
  assert.deepEqual(result.unsupported, ['src/thing.php']);
  assert.equal(result.candidateBytes, 28);
  assert.equal(result.selectedBytes, 4);
  assert.equal(result.selectionMethod, 'sha256_priority_sample_without_replacement');
  assert.equal(result.selectionSeed, 'fixture');
  // a.ts, b.ts and oversized large.ts are safe supported candidates; link.ts is excluded as a symlink.
  assert.equal(result.selectionBySourceCategory.javascript_typescript.supportedCandidateFiles, 3);
  assert.equal(result.selectionBySourceCategory.javascript_typescript.scannedFiles, 1);
  assert.equal(result.selectionBySourceCategory.javascript_typescript.populationInferenceAllowed, false);
});

test('SHA-256 priority sampling is deterministic and avoids lexical-prefix bias', () => {
  const entries = Array.from({ length: 30 }, (_, i) => ({
    path: 'src/file-' + String(i + 1).padStart(2, '0') + '.ts',
    mode: '100644', type: 'blob', size: 10, sha: String(i + 1).padStart(40, '0'),
  }));
  const first = selectSourceEntries(entries, {
    maxFiles: 5, maxFileBytes: 100, maxTotalBytes: 100, selectionSeed: 'fixture-seed',
  });
  const replay = selectSourceEntries(entries, {
    maxFiles: 5, maxFileBytes: 100, maxTotalBytes: 100, selectionSeed: 'fixture-seed',
  });
  const alternate = selectSourceEntries(entries, {
    maxFiles: 5, maxFileBytes: 100, maxTotalBytes: 100, selectionSeed: 'different-seed',
  });
  assert.deepEqual(first.selected.map(x => x.path), replay.selected.map(x => x.path));
  assert.notDeepEqual(first.selected.map(x => x.path), entries.slice(0, 5).map(x => x.path));
  assert.notDeepEqual(first.selected.map(x => x.path), alternate.selected.map(x => x.path));
});

test('finding identifiers are stable and bound to scanner source revision', () => {
  const finding = { ruleId: 'hardcoded_secret', filePath: 'src/a.ts', line: 8, severity: 'High', title: 'Secret' };
  const first = stableFindingId('P01', 'a'.repeat(40), finding);
  assert.equal(first, stableFindingId('P01', 'a'.repeat(40), finding));
  assert.notEqual(first, stableFindingId('P01', 'b'.repeat(40), finding));
  assert.match(first, /^[a-f0-9]{64}$/);
});

test('Wilson intervals are bounded and undefined for empty denominators', () => {
  assert.equal(wilsonInterval(0, 0), null);
  const interval = wilsonInterval(9, 10);
  assert.ok(interval.lower < 0.9 && interval.upper > 0.9);
  assert.ok(interval.lower >= 0 && interval.upper <= 1);
});

test('score gate refuses unadjudicated output instead of fabricating accuracy', () => {
  const result = scoreExternalBenchmark({
    benchmarkType: 'pinned_external_project_alert_discovery_not_adjudicated_accuracy',
    projects: Array.from({ length: 30 }, (_, i) => ({
      id: 'P' + String(i + 1).padStart(2, '0'), status: 'partial_coverage',
      scannedFileCount: 0, scannedBytes: 0,
    })),
    alerts: [], datasetId: 'test', datasetManifestSha256: 'a'.repeat(64), scannerRevision: 'b'.repeat(40),
  }, {
    datasetId: 'test', datasetManifestSha256: 'a'.repeat(64), scannerRevision: 'b'.repeat(40),
    alerts: [], knownVulnerabilities: [], negativeControls: [],
    reviewerSignoff: { approved: false, reviewers: [], signedAt: null },
  });
  assert.equal(result.releaseEvidenceReadyForHumanDecision, false);
  assert.equal(result.precision, null);
  assert.equal(result.recall, null);
  assert.ok(result.blockers.some(x => /30 unique, independently verified positive/.test(x)));
  assert.ok(result.blockers.some(x => /30 unique, independently reviewed negative/.test(x)));
});


test('GitHub API commit-to-tree resolution requests the exact pinned root tree SHA', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const commitSha = 'a'.repeat(40);
  const treeSha = 'b'.repeat(40);
  globalThis.fetch = async url => {
    calls.push(String(url));
    const payload = calls.length === 1
      ? { sha: commitSha, tree: { sha: treeSha } }
      : { sha: treeSha, tree: [] };
    return new Response(JSON.stringify(payload), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const result = await fetchTree({ repository: 'example/project', commit: commitSha });
    assert.equal(result.sha, treeSha);
    assert.equal(result.pinnedCommitSha, commitSha);
    assert.match(calls[0], new RegExp('/git/commits/' + commitSha + '$'));
    assert.match(calls[1], new RegExp('/git/trees/' + treeSha + '\\?recursive=1$'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('scoring accepts complete path-bound evidence but rejects a false-negative label outside scanned paths', () => {
  const commit = 'a'.repeat(40);
  const paths = [
    ...Array.from({ length: 30 }, (_, i) => 'src/vuln-' + String(i + 1) + '.ts'),
    ...Array.from({ length: 30 }, (_, i) => 'src/negative-' + String(i + 1) + '.ts'),
  ];
  const projects = Array.from({ length: 30 }, (_, i) => ({
    id: 'P' + String(i + 1).padStart(2, '0'),
    repository: 'example/project-' + (i + 1),
    commit,
    status: 'complete',
    scannedPaths: i === 0 ? paths : [],
    scannedFileCount: i === 0 ? paths.length : 0,
    supportedCandidateFileCount: i === 0 ? paths.length : 0,
    scannedBytes: 6000,
    supportedCandidateBytes: 6000,
    scannedLines: 1000,
    scanDurationMs: 100,
  }));
  const finding = {
    alertId: 'alert-1', projectId: 'P01', repository: 'example/project-1',
    commit, ruleId: 'rule-x', severity: 'High', path: 'src/vuln-1.ts', line: 8,
  };
  const report = {
    benchmarkType: 'pinned_external_project_alert_discovery_not_adjudicated_accuracy',
    projects, alerts: [finding], datasetId: 'external-v1',
    datasetManifestSha256: 'b'.repeat(64), scannerRevision: 'c'.repeat(40),
    scannerBinarySha256: 'd'.repeat(64),
  };
  const adjudication = {
    datasetId: report.datasetId,
    datasetManifestSha256: report.datasetManifestSha256,
    scannerRevision: report.scannerRevision,
    scannerBinarySha256: report.scannerBinarySha256,
    reportSha256: 'e'.repeat(64),
    status: 'independently_reviewed',
    alerts: [{
      alertId: 'alert-1',
      reviewer1: { reviewerId: 'reviewer-a', label: 'TP', rationale: 'Confirmed source evidence', evidenceRef: 'source://p01/line1' },
      reviewer2: { reviewerId: 'reviewer-b', label: 'TP', rationale: 'Independent confirmation', evidenceRef: 'source://p01/line1' },
    }],
    knownVulnerabilities: Array.from({ length: 30 }, (_, i) => ({
      id: 'V' + String(i + 1).padStart(2, '0'),
      projectId: 'P01', commit, ruleId: 'rule-x', severity: 'High',
      path: paths[i], evidenceRef: 'source://p01/vuln-' + (i + 1),
      reviewer1Id: 'reviewer-a', reviewer2Id: 'reviewer-b',
      verified: true, scanDetected: i === 0,
      ...(i === 0 ? { matchedAlertId: 'alert-1' } : {}),
    })),
    negativeControls: Array.from({ length: 30 }, (_, i) => ({
      id: 'N' + String(i + 1).padStart(2, '0'),
      projectId: 'P01', commit, ruleId: 'rule-x', path: paths[30 + i],
      evidenceRef: 'source://p01/negative-' + (i + 1),
      reviewer1Id: 'reviewer-a', reviewer2Id: 'reviewer-b',
      verified: true, expectedNoFinding: true,
    })),
    reviewerSignoff: {
      approved: true, independentReviewConfirmed: true, reviewers: ['reviewer-a', 'reviewer-b'],
      signedAt: '2026-12-01T00:00:00.000Z',
      noReproducibleFalsePositiveFloods: true,
    },
  };
  const reviewers = ['reviewer-a', 'reviewer-b'].map(reviewerId => {
    const pair = generateKeyPairSync('ed25519');
    const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
    return { reviewerId, privateKey: pair.privateKey, publicKeyPem, keyId: reviewerKeyFingerprint(publicKeyPem) };
  });
  const trustStore = {
    schemaVersion: 1,
    reviewers: reviewers.map(r => ({ reviewerId: r.reviewerId, keyId: r.keyId, publicKeyPem: r.publicKeyPem, status: 'active' })),
  };
  const signAdjudication = value => {
    const payload = reviewerAttestationPayload(value);
    const payloadSha256 = createHash('sha256').update(payload).digest('hex');
    value.reviewerSignoff.reviewAttestations = reviewers.map(r => ({
      reviewerId: r.reviewerId, keyId: r.keyId, signedPayloadSha256: payloadSha256,
      signatureBase64: sign(null, payload, r.privateKey).toString('base64'),
    }));
    return value;
  };
  signAdjudication(adjudication);
  const accepted = scoreExternalBenchmark(report, adjudication, trustStore);
  assert.equal(accepted.releaseEvidenceReadyForHumanDecision, true);
  assert.equal(accepted.totals.tp, 1);
  assert.equal(accepted.totals.fn, 29);
  assert.equal(accepted.totals.fp, 0);
  assert.equal(accepted.precision, 1);
  assert.equal(accepted.recall, 1 / 30);
  assert.equal(accepted.scannerBinarySha256, report.scannerBinarySha256);
  assert.equal(accepted.datasetManifestSha256, report.datasetManifestSha256);
  assert.equal(accepted.verifiedPositiveCases, 30);
  assert.equal(accepted.sourceReportSha256, adjudication.reportSha256);
  assert.equal(accepted.adjudicationPayloadSha256.length, 64);
  assert.equal(accepted.reviewerIdentityVerification.verifiedReviewerIds.length, 2);

  const forged = structuredClone(adjudication);
  forged.reviewerSignoff.reviewAttestations[0].signatureBase64 = 'A'.repeat(88);
  const forgedScore = scoreExternalBenchmark(report, forged, trustStore);
  assert.equal(forgedScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(forgedScore.blockers.some(blocker => /invalid Ed25519 signature/.test(blocker)));

  const tampered = structuredClone(adjudication);
  tampered.knownVulnerabilities[1].path = 'src/not-scanned.ts';
  signAdjudication(tampered);
  const rejected = scoreExternalBenchmark(report, tampered, trustStore);
  assert.equal(rejected.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(rejected.blockers.some(blocker => /actually scanned safe path/.test(blocker)));

  const duplicatePositive = structuredClone(adjudication);
  duplicatePositive.knownVulnerabilities[1].path = paths[0];
  signAdjudication(duplicatePositive);
  const duplicatePositiveScore = scoreExternalBenchmark(report, duplicatePositive, trustStore);
  assert.equal(duplicatePositiveScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(duplicatePositiveScore.blockers.some(blocker => /repeats the same .*case/.test(blocker)));

  const duplicateNegative = structuredClone(adjudication);
  duplicateNegative.negativeControls[1].path = paths[30];
  signAdjudication(duplicateNegative);
  const duplicateNegativeScore = scoreExternalBenchmark(report, duplicateNegative, trustStore);
  assert.equal(duplicateNegativeScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(duplicateNegativeScore.blockers.some(blocker => /repeats the same .*case/.test(blocker)));

  const alertOutsideCoverage = structuredClone(report);
  alertOutsideCoverage.projects[0].scannedPaths = paths.slice(1);
  const outsideCoverageScore = scoreExternalBenchmark(alertOutsideCoverage, adjudication, trustStore);
  assert.equal(outsideCoverageScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(outsideCoverageScore.blockers.some(blocker => /scanned safe path/.test(blocker)));

  const unsafeNegative = structuredClone(adjudication);
  unsafeNegative.negativeControls[0].path = '../escape.ts';
  signAdjudication(unsafeNegative);
  const unsafeNegativeScore = scoreExternalBenchmark(report, unsafeNegative, trustStore);
  assert.equal(unsafeNegativeScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(unsafeNegativeScore.blockers.some(blocker => /safe path/.test(blocker)));

  const unsafePositive = structuredClone(adjudication);
  unsafePositive.knownVulnerabilities[0].path = 'src/../escape.ts';
  signAdjudication(unsafePositive);
  const unsafePositiveScore = scoreExternalBenchmark(report, unsafePositive, trustStore);
  assert.equal(unsafePositiveScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(unsafePositiveScore.blockers.some(blocker => /safe path/.test(blocker)));

  const reviewerCollision = structuredClone(adjudication);
  reviewerCollision.alerts[0].reviewer2.reviewerId = 'REVIEWER-A';
  signAdjudication(reviewerCollision);
  const reviewerCollisionScore = scoreExternalBenchmark(report, reviewerCollision, trustStore);
  assert.equal(reviewerCollisionScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(reviewerCollisionScore.blockers.some(blocker => /distinct reviewer identities/.test(blocker)));

  const duplicateCanonical = structuredClone(adjudication);
  duplicateCanonical.alerts[0].reviewer1.label = 'duplicate';
  duplicateCanonical.alerts[0].reviewer2.label = 'duplicate';
  duplicateCanonical.alerts[0].canonicalAlertId = 'missing-canonical';
  signAdjudication(duplicateCanonical);
  const duplicateCanonicalScore = scoreExternalBenchmark(report, duplicateCanonical, trustStore);
  assert.equal(duplicateCanonicalScore.releaseEvidenceReadyForHumanDecision, false);
  assert.ok(duplicateCanonicalScore.blockers.some(blocker => /canonical alert/.test(blocker)));
});
