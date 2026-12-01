import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  safeRepoPath, isIgnoredRepoPath, isSupportedSourcePath, selectSourceEntries, stableFindingId,
} from './benchmark-agentshield-external.mjs';
import { wilsonInterval, scoreExternalBenchmark } from './score-agentshield-external.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('frozen external dataset has 30 unique immutable commits and explicit label classes', async () => {
  const manifest = JSON.parse(await readFile(path.join(here, 'benchmark-external-projects.v1.json'), 'utf8'));
  assert.equal(manifest.projects.length, 30);
  assert.equal(new Set(manifest.projects.map(p => p.id)).size, 30);
  assert.equal(manifest.projects.filter(p => p.cohort === 'vulnerable_training_lab').length, 3);
  assert.equal(manifest.projects.filter(p => p.cohort === 'unlabeled_natural_project').length, 27);
  for (const item of manifest.projects) {
    assert.match(item.commit, /^[a-f0-9]{40}$/);
    assert.ok(item.licenseSpdx);
  }
  assert.match(manifest.selectionMethod, /not presumed clean/i);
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
  const result = selectSourceEntries(entries, { maxFiles: 1, maxFileBytes: 10, maxTotalBytes: 5 });
  assert.deepEqual(result.selected.map(x => x.path), ['src/a.ts']);
  assert.deepEqual(result.symlinks, ['src/link.ts']);
  assert.deepEqual(result.skipped.fileTooLarge, ['src/large.ts']);
  assert.deepEqual(result.skipped.fileLimit, ['src/b.ts']);
  assert.deepEqual(result.ignored, ['node_modules/pkg/index.ts']);
  assert.deepEqual(result.unsupported, ['src/thing.php']);
  assert.equal(result.candidateBytes, 28);
  assert.equal(result.selectedBytes, 4);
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
  assert.ok(result.blockers.some(x => /30 independently verified positive/.test(x)));
  assert.ok(result.blockers.some(x => /30 independently reviewed negative/.test(x)));
});
