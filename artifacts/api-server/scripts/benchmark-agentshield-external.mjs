#!/usr/bin/env node
// Source-only, exact-commit external benchmark runner. Never runs project code.
import { spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile, readFile, readdir, rename } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(apiDir, '../..');
const manifestPath = path.join(scriptDir, 'benchmark-external-projects.v1.json');
const scannerPath = path.join(apiDir, 'dist', 'agentshield.mjs');
const MAX_FILES = 200;
const MAX_CONCURRENT_PROJECTS = 4;
const SELECTION_METHOD = 'sha256_priority_sample_without_replacement';
const MAX_FILE_BYTES = 1_000_000;
const MAX_TOTAL_BYTES = 8_000_000;
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|pyi?|sql|json|ya?ml)$/i;
const ENV_FILE = /(^|\/)\.env(?:\.[\w-]+)?$/i;
const SOURCE_LIKE = /\.(?:[cm]?[jt]sx?|pyi?|sql|json|ya?ml|go|rs|php|java|rb|cs|c|cc|cpp|h|hpp|kt|kts|swift|sh)$/i;
const IGNORED = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'coverage', 'vendor']);

export function safeRepoPath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0')) return false;
  const normalized = value.replaceAll('\\', '/');
  return !normalized.startsWith('/') && !/^[A-Za-z]:/.test(normalized)
    && !normalized.split('/').some(part => part === '..' || part === '');
}

export function isIgnoredRepoPath(value) {
  return value.replaceAll('\\', '/').split('/').some(part => IGNORED.has(part));
}

export function sourceCategory(repoPath) {
  const normalized = String(repoPath || '').replaceAll('\\', '/').toLowerCase();
  if (/\.(?:[cm]?[jt]sx?)$/.test(normalized)) return 'javascript_typescript';
  if (/\.(?:py|pyi)$/.test(normalized)) return 'python';
  if (/\.sql$/.test(normalized)) return 'sql';
  return 'configuration_environment';
}

export function isSupportedSourcePath(value) {
  const normalized = value.replaceAll('\\', '/');
  return safeRepoPath(normalized) && !isIgnoredRepoPath(normalized)
    && (SOURCE_FILE.test(normalized) || ENV_FILE.test(normalized));
}

export function selectSourceEntries(treeEntries, limits = {}) {
  const maxFiles = limits.maxFiles ?? MAX_FILES;
  const maxFileBytes = limits.maxFileBytes ?? MAX_FILE_BYTES;
  const maxTotalBytes = limits.maxTotalBytes ?? MAX_TOTAL_BYTES;
  const valid = [];
  const ignored = [];
  const unsupported = [];
  const symlinks = [];
  for (const entry of treeEntries) {
    if (entry?.type !== 'blob') continue;
    const p = entry.path;
    if (!safeRepoPath(p)) throw new Error('Unsafe path reported by source tree.');
    if (isIgnoredRepoPath(p)) {
      if (SOURCE_LIKE.test(p)) ignored.push(p);
      continue;
    }
    if (SOURCE_FILE.test(p) || ENV_FILE.test(p)) {
      if (entry.mode === '120000') { symlinks.push(p); continue; }
      valid.push(entry);
    } else if (SOURCE_LIKE.test(p)) unsupported.push(p);
  }
  valid.sort((a, b) => a.path.localeCompare(b.path));
  const selectionSeed = typeof limits.selectionSeed === 'string' && limits.selectionSeed.length
    ? limits.selectionSeed : 'foxy-external-source-v1';
  // SHA-256 priority sampling removes lexical-prefix bias while remaining reproducible
  // for an exact project commit. It is a bounded sample, not a probability-weighted
  // estimator; coverage and selection metadata are always emitted with the report.
  const ranked = valid.map(entry => ({
    entry,
    priority: createHash('sha256').update(selectionSeed + '\0' + entry.path).digest('hex'),
  })).sort((a, b) => a.priority.localeCompare(b.priority) || a.entry.path.localeCompare(b.entry.path));
  const selected = [];
  const skipped = { fileLimit: [], fileTooLarge: [], byteLimit: [], missingSize: [] };
  let totalBytes = 0;
  for (const candidate of ranked) {
    const entry = candidate.entry;
    const size = Number(entry.size);
    if (!Number.isSafeInteger(size) || size < 0) {
      skipped.missingSize.push(entry.path);
      continue;
    }
    if (size > maxFileBytes) {
      skipped.fileTooLarge.push(entry.path);
      continue;
    }
    if (selected.length >= maxFiles) {
      skipped.fileLimit.push(entry.path);
      continue;
    }
    if (totalBytes + size > maxTotalBytes) {
      skipped.byteLimit.push(entry.path);
      continue;
    }
    selected.push(entry);
    totalBytes += size;
  }
  selected.sort((a, b) => a.path.localeCompare(b.path));
  const categoryCounts = new Map();
  for (const entry of valid) {
    const category = sourceCategory(entry.path);
    const current = categoryCounts.get(category) || { candidates: 0, selected: 0, candidateBytes: 0, selectedBytes: 0 };
    current.candidates += 1;
    if (Number.isSafeInteger(entry.size) && entry.size >= 0) current.candidateBytes += entry.size;
    categoryCounts.set(category, current);
  }
  for (const entry of selected) {
    const current = categoryCounts.get(sourceCategory(entry.path));
    current.selected += 1;
    current.selectedBytes += Number.isSafeInteger(entry.size) && entry.size >= 0 ? entry.size : 0;
  }
  const selectionBySourceCategory = Object.fromEntries([...categoryCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([category, counts]) => [category, {
      supportedCandidateFiles: counts.candidates,
      scannedFiles: counts.selected,
      fileCoverageRatio: counts.candidates ? counts.selected / counts.candidates : null,
      supportedCandidateBytes: counts.candidateBytes,
      scannedBytes: counts.selectedBytes,
      byteCoverageRatio: counts.candidateBytes ? counts.selectedBytes / counts.candidateBytes : null,
      populationInferenceAllowed: false,
    }]));
  return {
    candidates: valid,
    selected,
    candidateBytes: valid.reduce((sum, entry) => sum + (Number.isSafeInteger(entry.size) ? entry.size : 0), 0),
    selectedBytes: totalBytes,
    selectionMethod: SELECTION_METHOD,
    selectionSeed,
    selectionBySourceCategory,
    ignored,
    unsupported,
    symlinks,
    skipped,
  };
}

export async function mapWithConcurrency(items, concurrency, mapper) {
  if (!Array.isArray(items)) throw new TypeError('items must be an array');
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw new RangeError('concurrency must be a positive safe integer');
  }
  if (typeof mapper !== 'function') throw new TypeError('mapper must be a function');
  const results = new Array(items.length);
  let nextIndex = 0;
  const worker = async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

/**
 * Persist one completed project result as an atomic, source-free checkpoint.
 * The benchmark artifact can still be diagnosed when a runner is cancelled
 * before the consolidated report is written.
 */
export async function writeProjectCheckpoint(outputDirectory, project) {
  if (!project || typeof project !== 'object' || !/^[A-Z]\\d{2}$/.test(project.id || '')) {
    throw new TypeError('Project checkpoint requires a valid frozen project ID.');
  }
  await mkdir(outputDirectory, { recursive: true });
  const destination = path.join(outputDirectory, 'progress-' + project.id + '.json');
  const temporary = destination + '.tmp';
  const payload = JSON.stringify({ schemaVersion: 1, project }, null, 2) + '\\n';
  await writeFile(temporary, payload, { mode: 0o600, flag: 'wx' });
  try {
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return destination;
}

export function reconcileScannedFiles(scannerReport, providedFiles) {
  if (!scannerReport || !Array.isArray(scannerReport.scannedPaths)
    || !Number.isSafeInteger(scannerReport.filesScanned)
    || scannerReport.filesScanned !== scannerReport.scannedPaths.length) {
    throw new Error('Scanner report has no consistent filesScanned/scannedPaths inventory.');
  }
  const byPath = new Map();
  for (const file of providedFiles) {
    if (!safeRepoPath(file.path) || byPath.has(file.path)) {
      throw new Error('Provided source inventory has an unsafe or duplicate path.');
    }
    byPath.set(file.path, file);
  }
  const seen = new Set();
  return scannerReport.scannedPaths.map(sourcePath => {
    if (!safeRepoPath(sourcePath) || seen.has(sourcePath) || !byPath.has(sourcePath)) {
      throw new Error('Scanner reported an unsafe, duplicate or unprovided scanned path.');
    }
    seen.add(sourcePath);
    return byPath.get(sourcePath);
  });
}

export function stableFindingId(projectId, commit, finding) {
  const value = [
    projectId, commit, finding.ruleId, finding.filePath, finding.line, finding.severity, finding.title,
  ].map(value => String(value ?? '')).join('\0');
  return createHash('sha256').update(value).digest('hex');
}

function gitEnv(home) {
  const env = { ...process.env };
  delete env.FOXY_BENCHMARK_GITHUB_TOKEN;
  return {
    ...env,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, 'gitconfig-empty'),
    GIT_TERMINAL_PROMPT: '0',
    GIT_LFS_SKIP_SMUDGE: '1',
    GIT_OPTIONAL_LOCKS: '0',
  };
}

async function git(args, cwd, env, timeout = 60000) {
  return exec('git', ['-c', 'core.hooksPath=' + path.join(path.dirname(cwd), 'no-hooks'), '-C', cwd, ...args], {
    cwd, env, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true,
  });
}

async function readBlobsBatch(repoPath, entries, env) {
  if (!entries.length) return [];
  const child = spawn('git', ['-c', 'core.hooksPath=' + path.join(path.dirname(repoPath), 'no-hooks'),
    '-C', repoPath, 'cat-file', '--batch'], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const chunks = [];
  const errors = [];
  let outputBytes = 0;
  child.stdout.on('data', chunk => {
    outputBytes += chunk.length;
    if (outputBytes > MAX_TOTAL_BYTES + 1024 * 1024) child.kill('SIGKILL');
    else chunks.push(chunk);
  });
  child.stderr.on('data', chunk => errors.push(chunk));
  const completion = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => code === 0
      ? resolve()
      : reject(new Error('Git blob batch failed with exit ' + code + ': ' +
        Buffer.concat(errors).toString('utf8').slice(0, 400))));
  });
  child.stdin.end(entries.map(entry => entry.sha + '\n').join(''));
  await completion;
  const output = Buffer.concat(chunks);
  const blobs = [];
  let offset = 0;
  for (const expected of entries) {
    const endHeader = output.indexOf(10, offset);
    if (endHeader < 0) throw new Error('Malformed git cat-file batch header.');
    const header = output.subarray(offset, endHeader).toString('utf8').trim().split(' ');
    if (header[1] !== 'blob' || !/^\d+$/.test(header[2] || '')) {
      throw new Error('Missing or non-blob object in pinned source tree.');
    }
    const size = Number(header[2]);
    const start = endHeader + 1;
    const end = start + size;
    if (!Number.isSafeInteger(size) || end >= output.length || output[end] !== 10) {
      throw new Error('Malformed or truncated Git blob response.');
    }
    blobs.push({ entry: expected, content: output.subarray(start, end) });
    offset = end + 1;
  }
  if (offset !== output.length) throw new Error('Unexpected trailing data in Git blob batch.');
  return blobs;
}

async function githubJson(url, description) {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Foxy-External-Benchmark/1.0',
      ...(process.env.FOXY_BENCHMARK_GITHUB_TOKEN
        ? { Authorization: 'Bearer ' + process.env.FOXY_BENCHMARK_GITHUB_TOKEN }
        : {}),
    },
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error('GitHub ' + description + ' API returned HTTP ' + response.status);
  return response.json();
}

export async function fetchTree(project) {
  // Git Trees API expects a tree SHA, not a commit SHA. Resolve the exact
  // pinned commit first and then request its root tree recursively.
  const base = 'https://api.github.com/repos/' + project.repository;
  const commitData = await githubJson(base + '/git/commits/' + project.commit, 'commit');
  if (commitData.sha !== project.commit || !/^[a-f0-9]{40}$/i.test(commitData.tree?.sha || '')) {
    throw new Error('GitHub returned commit metadata that does not match the frozen SHA.');
  }
  const tree = await githubJson(base + '/git/trees/' + commitData.tree.sha + '?recursive=1', 'tree');
  if (!Array.isArray(tree.tree) || tree.sha !== commitData.tree.sha) {
    throw new Error('GitHub returned an unexpected root tree for the pinned commit.');
  }
  return { ...tree, pinnedCommitSha: commitData.sha };
}

async function scanProject(project, tempRoot, manifest) {
  const started = performance.now();
  const projectRoot = path.join(tempRoot, project.id);
  const objectRoot = path.join(projectRoot, 'objects');
  const scanRoot = path.join(projectRoot, 'scan');
  await mkdir(objectRoot, { recursive: true });
  await mkdir(scanRoot, { recursive: true });
  const home = path.join(projectRoot, 'home');
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'gitconfig-empty'), '');
  const env = gitEnv(home);
  const repoUrl = 'https://github.com/' + project.repository + '.git';

  const tree = await fetchTree(project);
  const treeSelection = selectSourceEntries(tree.tree, { selectionSeed: project.commit });
  const licenseFile = tree.tree.find(entry => entry.type === 'blob' && entry.mode !== '120000'
    && !entry.path.includes('/') && /^(license|licence|copying)(\..*)?$/i.test(entry.path));
  await git(['init', '--quiet'], objectRoot, env);
  await git(['remote', 'add', 'origin', repoUrl], objectRoot, env);
  await git(['fetch', '--quiet', '--no-tags', '--depth=1', '--filter=blob:none', 'origin', project.commit], objectRoot, env, 180000);
  const fetched = (await git(['rev-parse', 'FETCH_HEAD'], objectRoot, env)).stdout.trim();
  if (fetched !== project.commit) throw new Error('Fetched commit SHA did not match the frozen manifest pin.');

  const blobEntries = await readBlobsBatch(objectRoot, treeSelection.selected, env);
  const safeFiles = [];
  const skippedAfterFetch = { lfsPointers: [], invalidUtf8: [] };
  for (const item of blobEntries) {
    const rel = item.entry.path.replaceAll('\\', '/');
    if (!safeRepoPath(rel)) throw new Error('Unsafe source path rejected before write.');
    if (item.content.subarray(0, 80).toString('utf8').startsWith('version https://git-lfs.github.com/spec/v1')) {
      skippedAfterFetch.lfsPointers.push(rel);
      continue;
    }
    let source;
    try { source = new TextDecoder('utf-8', { fatal: true }).decode(item.content); }
    catch {
      skippedAfterFetch.invalidUtf8.push(rel);
      continue;
    }
    const destination = path.join(scanRoot, ...rel.split('/'));
    const relative = path.relative(scanRoot, destination);
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
      throw new Error('Source path escaped the isolated scan workspace.');
    }
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, source, { mode: 0o600, flag: 'wx' });
    safeFiles.push({ path: rel, bytes: item.content.length, lines: source.length ? source.split('\n').length : 0 });
  }

  await git(['init', '--quiet'], scanRoot, env);
  let scannerStatus = 'not_run';
  let scannerReport = null;
  let scannedFiles = [];
  let scanError = null;
  if (safeFiles.length) {
    try {
      const result = await exec(process.execPath, [scannerPath, 'scan', '--all', '--max-files', String(MAX_FILES), '--format', 'json', '--cwd', scanRoot], {
        cwd: repoRoot, env: { ...env, NODE_OPTIONS: '' }, encoding: 'utf8',
        timeout: 180000, maxBuffer: 4 * 1024 * 1024, windowsHide: true,
      });
      scannerReport = JSON.parse(result.stdout);
    } catch (error) {
      if ([1, 2].includes(Number(error?.code)) && typeof error?.stdout === 'string') {
        try { scannerReport = JSON.parse(error.stdout); }
        catch { scanError = 'Scanner returned invalid JSON.'; }
      } else {
        scanError = 'Scanner process failed: ' + String(error?.message || error).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 240);
      }
    }
    scannerStatus = scannerReport?.status || (scanError ? 'error' : 'unknown');
    if (scannerStatus !== 'error' && scannerReport) {
      try {
        scannedFiles = reconcileScannedFiles(scannerReport, safeFiles);
      } catch (error) {
        scannerStatus = 'error';
        scanError = String(error?.message || 'Scanner coverage inventory validation failed.').replace(/[\\x00-\\x1f\\x7f]/g, ' ').slice(0, 240);
      }
    }
    if (scannerStatus === 'error') scanError = scanError || String(scannerReport?.error || 'Scanner reported error.').slice(0, 240);
  } else {
    scannerStatus = 'no_supported_source_files';
  }

  const rawFindings = Array.isArray(scannerReport?.findings) ? scannerReport.findings : [];
  const scannedPathSet = new Set(scannedFiles.map(file => file.path));
  const findings = rawFindings.map(f => ({
    alertId: stableFindingId(project.id, project.commit, f),
    ruleId: String(f.ruleId || 'unknown').slice(0, 100),
    severity: String(f.severity || 'Unknown').slice(0, 30),
    confidence: String(f.confidence || 'unrated').slice(0, 30),
    engine: String(f.engine || 'unknown').slice(0, 80),
    title: String(f.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 240),
    description: String(f.description || '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 700),
    path: String(f.filePath || '').replaceAll('\\', '/').slice(0, 500),
    line: Number(f.line) || 1,
  }));
  const findingOutsideCoverage = findings.some(finding => !scannedPathSet.has(finding.path));
  if (findingOutsideCoverage) {
    scanError = scanError || 'Scanner returned a finding outside its verified scanned-path inventory.';
  }
  const selectedByteCount = scannedFiles.reduce((sum, file) => sum + file.bytes, 0);
  const skippedSourceCount = treeSelection.candidates.length - scannedFiles.length;
  const scannerSkippedFiles = safeFiles.filter(file => !scannedPathSet.has(file.path));
  const scannerComplete = scannerStatus === 'complete' && scannedFiles.length === safeFiles.length;
  const sampleComplete = !tree.truncated && skippedSourceCount === 0
    && treeSelection.unsupported.length === 0 && treeSelection.symlinks.length === 0
    && treeSelection.ignored.length === 0 && scannerComplete;
  const status = scanError ? 'failed'
    : scannerStatus === 'no_supported_source_files' ? 'no_supported_source_files'
      : sampleComplete ? 'complete' : 'partial_coverage';

  return {
    id: project.id,
    repository: project.repository,
    commit: project.commit,
    commitDate: project.commitDate,
    cohort: project.cohort,
    role: project.cohort === 'vulnerable_training_lab'
      ? 'known_intentionally_vulnerable_training_application_but_rule_ground_truth_pending'
      : 'unlabeled_natural_project_not_assumed_clean',
    licenseSpdxFromFrozenMetadata: project.licenseSpdx,
    licenseFilePathAtRepositoryRoot: licenseFile?.path || null,
    licenseReviewStatus: licenseFile ? 'metadata_and_root_file_found_legal_review_pending' : 'license_file_not_found_manual_review_required',
    treeEntryCount: tree.tree.length,
    treeTruncated: Boolean(tree.truncated),
    fileSelectionMethod: treeSelection.selectionMethod,
    fileSelectionSeed: treeSelection.selectionSeed,
    supportedCandidateFileCount: treeSelection.candidates.length,
    selectionBySourceCategory: treeSelection.selectionBySourceCategory,
    sampleDesign: {
      method: SELECTION_METHOD,
      inferenceAllowed: false,
      rationale: 'Deterministic hash-priority discovery sample with hard file/byte caps; source-category ratios are descriptive only and are not probability-weighted.',
    },
    supportedCandidateBytes: treeSelection.candidateBytes,
    selectedFileCount: treeSelection.selected.length,
    providedFileCount: safeFiles.length,
    scannedFileCount: scannedFiles.length,
    scannedPaths: scannedFiles.map(file => file.path),
    scannerSkippedFileCount: scannerSkippedFiles.length,
    scannerSkippedPaths: scannerSkippedFiles.map(file => file.path),
    scannedBytes: selectedByteCount,
    scannedLines: scannedFiles.reduce((sum, file) => sum + file.lines, 0),
    fileCoverageRatio: treeSelection.candidates.length
      ? scannedFiles.length / treeSelection.candidates.length : null,
    byteCoverageRatio: treeSelection.candidateBytes
      ? selectedByteCount / treeSelection.candidateBytes : null,
    unsupportedSourceFileCount: treeSelection.unsupported.length,
    ignoredSourceFileCount: treeSelection.ignored.length,
    symlinkSourceFileCount: treeSelection.symlinks.length,
    sourceExclusions: {
      unsupported: { total: treeSelection.unsupported.length, paths: treeSelection.unsupported.slice(0, 500), truncated: treeSelection.unsupported.length > 500 },
      ignored: { total: treeSelection.ignored.length, paths: treeSelection.ignored.slice(0, 500), truncated: treeSelection.ignored.length > 500 },
      symlinks: { total: treeSelection.symlinks.length, paths: treeSelection.symlinks.slice(0, 500), truncated: treeSelection.symlinks.length > 500 },
    },
    skipped: {
      fileLimit: { total: treeSelection.skipped.fileLimit.length, paths: treeSelection.skipped.fileLimit.slice(0, 500), truncated: treeSelection.skipped.fileLimit.length > 500 },
      fileTooLarge: { total: treeSelection.skipped.fileTooLarge.length, paths: treeSelection.skipped.fileTooLarge.slice(0, 500), truncated: treeSelection.skipped.fileTooLarge.length > 500 },
      byteLimit: { total: treeSelection.skipped.byteLimit.length, paths: treeSelection.skipped.byteLimit.slice(0, 500), truncated: treeSelection.skipped.byteLimit.length > 500 },
      missingSize: { total: treeSelection.skipped.missingSize.length, paths: treeSelection.skipped.missingSize.slice(0, 500), truncated: treeSelection.skipped.missingSize.length > 500 },
      lfsPointers: { total: skippedAfterFetch.lfsPointers.length, paths: skippedAfterFetch.lfsPointers.slice(0, 500), truncated: skippedAfterFetch.lfsPointers.length > 500 },
      invalidUtf8: { total: skippedAfterFetch.invalidUtf8.length, paths: skippedAfterFetch.invalidUtf8.slice(0, 500), truncated: skippedAfterFetch.invalidUtf8.length > 500 },
      scannerSkipped: { total: scannerSkippedFiles.length, paths: scannerSkippedFiles.slice(0, 500).map(file => file.path), truncated: scannerSkippedFiles.length > 500 },
    },
    scannerStatus,
    status,
    scanDurationMs: Math.round(performance.now() - started),
    findingCount: findings.length,
    findings,
    error: scanError,
    sourceHandling: {
      method: 'GitHub tree metadata plus shallow partial Git fetch of exact commit and Git blob batch retrieval',
      projectCodeExecuted: false,
      projectDependenciesInstalled: false,
      projectScriptsRun: false,
      submodulesFetched: false,
      rawSourceIncludedInReport: false,
    },
  };
}

async function main() {
  const runStartedAt = new Date().toISOString();
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.policy?.maxSupportedFilesPerProject !== MAX_FILES
    || manifest.policy?.maxScannerFilesPerProject !== MAX_FILES
    || manifest.policy?.maxConcurrentProjects !== MAX_CONCURRENT_PROJECTS
    || manifest.policy?.fileSelectionMethod !== SELECTION_METHOD
    || manifest.policy?.maxFileBytes !== MAX_FILE_BYTES
    || manifest.policy?.maxTotalBytesPerProject !== MAX_TOTAL_BYTES
    || manifest.policy?.executeProjectCode !== false
    || manifest.policy?.installProjectDependencies !== false
    || manifest.policy?.submodules !== false) {
    throw new Error('Frozen benchmark manifest and runner safety limits do not match.');
  }
  if (!Array.isArray(manifest.projects) || manifest.projects.length !== 30
    || new Set(manifest.projects.map(p => p.id)).size !== 30) {
    throw new Error('Frozen external benchmark manifest must contain exactly 30 unique project IDs.');
  }
  for (const project of manifest.projects) {
    if (!/^[A-Z]\d{2}$/.test(project.id)
      || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(project.repository)
      || !/^[a-f0-9]{40}$/i.test(project.commit)
      || !project.licenseSpdx) {
      throw new Error('Invalid or unpinned project in frozen manifest: ' + String(project.id));
    }
  }
  const scannerBytes = await readFile(scannerPath).catch(() => null);
  if (!scannerBytes) throw new Error('Build AgentShield before running the external benchmark.');
  const scannerBinarySha256 = createHash('sha256').update(scannerBytes).digest('hex');
  const manifestBytes = await readFile(manifestPath);
  const manifestSha256 = createHash('sha256').update(manifestBytes).digest('hex');
  const scannerRevision = process.env.GITHUB_SHA || (await exec('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, env: { ...process.env, FOXY_BENCHMARK_GITHUB_TOKEN: '' } })).stdout.trim();
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'foxy-external-'));
  const outputDir = process.env.FOXY_EXTERNAL_BENCHMARK_OUTPUT
    ? path.resolve(process.env.FOXY_EXTERNAL_BENCHMARK_OUTPUT)
    : await mkdtemp(path.join(os.tmpdir(), 'foxy-external-output-'));
  await mkdir(outputDir, { recursive: true });
  const progressStatePath = path.join(outputDir, 'progress-run.json');
  await writeFile(progressStatePath, JSON.stringify({
    schemaVersion: 1,
    state: 'running',
    startedAt: runStartedAt,
    scannerRevision,
    scannerBinarySha256,
    datasetManifestSha256: manifestSha256,
    datasetId: manifest.datasetId,
    expectedProjects: manifest.projects.map(project => project.id),
    note: 'Per-project progress-*.json files are completed, source-free scan checkpoints; missing files were not completed.',
  }, null, 2) + '\\n', { mode: 0o600 });
  let projects = [];
  try {
    projects = await mapWithConcurrency(manifest.projects, MAX_CONCURRENT_PROJECTS, async project => {
      console.log('External source scan ' + project.id + ' ' + project.repository + ' @ ' + project.commit);
      let result;
      try {
        result = await scanProject(project, tempRoot, manifest);
      } catch (error) {
        result = {
          id: project.id, repository: project.repository, commit: project.commit,
          commitDate: project.commitDate, cohort: project.cohort, status: 'failed',
          scannerStatus: 'not_run', scanDurationMs: null, findingCount: 0, findings: [],
          scannedFileCount: 0, scannedPaths: [], scannedBytes: 0, scannedLines: 0,
          supportedCandidateFileCount: 0, supportedCandidateBytes: 0,
          error: String(error?.message || error).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 280),
          sourceHandling: { projectCodeExecuted: false, projectDependenciesInstalled: false, projectScriptsRun: false, submodulesFetched: false, rawSourceIncludedInReport: false },
        };
      }
      console.log('  ' + result.id + ' ' + result.status + ' | files ' + String(result.scannedFileCount ?? 0)
        + '/' + String(result.supportedCandidateFileCount ?? 0)
        + ' | alerts ' + result.findingCount);
      await writeProjectCheckpoint(outputDir, result);
      return result;
    });
    await writeFile(progressStatePath, JSON.stringify({
      schemaVersion: 1,
      state: 'completed',
      startedAt: runStartedAt,
      completedAt: new Date().toISOString(),
      scannerRevision,
      scannerBinarySha256,
      datasetManifestSha256: manifestSha256,
      datasetId: manifest.datasetId,
      expectedProjects: manifest.projects.map(project => project.id),
      completedProjects: projects.map(project => project.id),
    }, null, 2) + '\\n', { mode: 0o600 });

    const alerts = projects.flatMap(project => project.findings.map(f => ({
      ...f, projectId: project.id, repository: project.repository, commit: project.commit,
    })));
    const report = {
      schemaVersion: 1,
      benchmarkType: 'pinned_external_project_alert_discovery_not_adjudicated_accuracy',
      datasetId: manifest.datasetId,
      frozenAt: manifest.frozenAt,
      datasetManifestSha256: manifestSha256,
      scannerRevision,
      scannerBinarySha256,
      scannerPath: 'artifacts/api-server/dist/agentshield.mjs',
      startedAt: runStartedAt,
      projectCount: projects.length,
      projectScanConcurrency: MAX_CONCURRENT_PROJECTS,
      summary: {
        completeProjects: projects.filter(p => p.status === 'complete').length,
        partialProjects: projects.filter(p => p.status === 'partial_coverage').length,
        failedProjects: projects.filter(p => p.status === 'failed').length,
        noSupportedSourceProjects: projects.filter(p => p.status === 'no_supported_source_files').length,
        scannedFiles: projects.reduce((sum, p) => sum + (p.scannedFileCount || 0), 0),
        supportedCandidateFiles: projects.reduce((sum, p) => sum + (p.supportedCandidateFileCount || 0), 0),
        scannedBytes: projects.reduce((sum, p) => sum + (p.scannedBytes || 0), 0),
        supportedCandidateBytes: projects.reduce((sum, p) => sum + (p.supportedCandidateBytes || 0), 0),
        findings: alerts.length,
        accuracyMetrics: null,
      },
      projects,
      alerts,
      limitations: [
        'This run discovers candidate alerts only. No TP, FP, FN or clean labels are assigned by the scanner or this script.',
        'The 27 natural-project samples are unlabeled and must not be treated as clean negative controls.',
        'The three vulnerable training applications are known intentionally vulnerable projects, but individual source vulnerabilities and rule matches still require independent evidence and adjudication.',
        'Partial coverage, unsupported files, ignored paths, symlinks, LFS pointers, file/byte caps and truncated GitHub trees are reported; a partial scan is not clean.',
        'A static alert is not exploit proof. No repository code, project scripts, package managers, tests, submodules or deployment steps are executed.',
        'The output intentionally excludes raw source code and secret values.',
        'The deterministic hash-priority sample is descriptive only; file/byte caps and post-fetch exclusions prevent probability-weighted population inference.',
        'Per-source-category file/byte coverage is reported to expose representation gaps; no population precision or recall claim is permitted from this discovery sample.',
      ],
    };
    const reportText = JSON.stringify(report, null, 2) + '\n';
    const reportSha256 = createHash('sha256').update(reportText).digest('hex');
    const adjudication = {
      schemaVersion: 1,
      datasetId: manifest.datasetId,
      datasetManifestSha256: manifestSha256,
      scannerRevision,
      scannerBinarySha256,
      reportSha256,
      status: 'template_only_unreviewed',
      reviewerInstructions: 'Two independent reviewers label every alert TP, FP, uncertain or duplicate. Disagreements require a third adjudicator. Known vulnerabilities and negative controls must bind to a project ID, exact pinned commit and a path in that project scannedPaths. Each known vulnerability requires two distinct reviewers, evidenceRef and scanDetected true/false; a missed case is an FN only when that exact path was scanned. Do not fill labels using scanner output alone.',
      alerts: alerts.map(alert => ({
        alertId: alert.alertId, projectId: alert.projectId, repository: alert.repository,
        commit: alert.commit, ruleId: alert.ruleId, severity: alert.severity,
        path: alert.path, line: alert.line,
        reviewer1: { reviewerId: null, label: 'not_reviewed', rationale: null, evidenceRef: null },
        reviewer2: { reviewerId: null, label: 'not_reviewed', rationale: null, evidenceRef: null },
        adjudicator: { reviewerId: null, label: 'not_reviewed', rationale: null, evidenceRef: null },
        canonicalAlertId: null,
      })),
      knownVulnerabilities: [],
      negativeControls: [],
      reviewerSignoff: { approved: false, independentReviewConfirmed: false, reviewers: [], signedAt: null, noReproducibleFalsePositiveFloods: false, notes: null, reviewAttestations: [] },
    };
    await writeFile(path.join(outputDir, 'external-benchmark-report.json'), reportText, { mode: 0o600 });
    await writeFile(path.join(outputDir, 'external-benchmark-report.sha256'), reportSha256 + '  external-benchmark-report.json\n');
    await writeFile(path.join(outputDir, 'external-benchmark-adjudication.template.json'),
      JSON.stringify(adjudication, null, 2) + '\n', { mode: 0o600 });
    const evidenceSources = [
      ['agentshield.mjs', scannerBytes],
      ['benchmark-external-projects.v1.json', manifestBytes],
      ['benchmark-agentshield-external.mjs', await readFile(fileURLToPath(import.meta.url))],
      ['score-agentshield-external.mjs', await readFile(path.join(scriptDir, 'score-agentshield-external.mjs'))],
      ['benchmark-reviewer-trust.template.json', await readFile(path.join(scriptDir, 'benchmark-reviewer-trust.template.json'))],
      ['verify-foxy-external-benchmark.mjs', await readFile(path.join(scriptDir, 'verify-foxy-external-benchmark.mjs'))],
    ];
    const evidenceFileHashes = {};
    for (const [name, bytes] of evidenceSources) {
      await writeFile(path.join(outputDir, name), bytes, { mode: 0o600 });
      evidenceFileHashes[name] = createHash('sha256').update(bytes).digest('hex');
    }
    evidenceFileHashes['external-benchmark-report.json'] = createHash('sha256').update(reportText).digest('hex');
    const reportSidecar = reportSha256 + '  external-benchmark-report.json\n';
    await writeFile(path.join(outputDir, 'external-benchmark-report.sha256'), reportSidecar, { mode: 0o600 });
    evidenceFileHashes['external-benchmark-report.sha256'] = createHash('sha256').update(reportSidecar).digest('hex');
    const adjudicationBytes = Buffer.from(JSON.stringify(adjudication, null, 2) + '\n', 'utf8');
    evidenceFileHashes['external-benchmark-adjudication.template.json'] = createHash('sha256').update(adjudicationBytes).digest('hex');
    // Bind progress checkpoints into the final evidence manifest as well.
    const progressFiles = (await readdir(outputDir)).filter(name =>
      name === 'progress-run.json' || /^progress-[A-Z]\\d{2}\\.json$/.test(name)).sort();
    for (const name of progressFiles) {
      evidenceFileHashes[name] = createHash('sha256').update(await readFile(path.join(outputDir, name))).digest('hex');
    }
    const evidenceManifest = {
      schemaVersion: 1, datasetId: report.datasetId, scannerRevision, scannerBinarySha256,
      datasetManifestSha256: manifestSha256, reportSha256, fileHashAlgorithm: 'sha256',
      files: evidenceFileHashes,
      downloadNote: 'GitHub Actions artifacts require authenticated repository access; use gh run download with a signed-in account.',
    };
    await writeFile(path.join(outputDir, 'benchmark-evidence-manifest.json'),
      JSON.stringify(evidenceManifest, null, 2) + '\n', { mode: 0o600 });
    console.log(JSON.stringify({
      datasetId: report.datasetId, scannerRevision, reportSha256,
      projectCount: projects.length, summary: report.summary,
      outputDir, issue62Closure: 'BLOCKED_PENDING_INDEPENDENT_ADJUDICATION_AND_SIGNOFF',
    }, null, 2));
    if (report.summary.failedProjects > 0) process.exitCode = 1;
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error('External benchmark failed closed: ' + String(error?.message || error));
    process.exitCode = 1;
  });
}
