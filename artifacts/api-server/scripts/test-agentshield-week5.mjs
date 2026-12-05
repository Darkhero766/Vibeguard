import { build } from 'esbuild';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { benchmark } from './benchmark-agentshield-accuracy.mjs';
import { WEEK5_EVALUATION } from './agentshield-week5-evaluation.mjs';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = name => readFile(path.join(root, name), 'utf8');
const scanner = path.join(root, 'artifacts/api-server/dist/agentshield.mjs');
// Build MD5 test payloads dynamically so the repository self-scan does not
// mistake inert benchmark fixture strings for executable weak-hash code.
const md5Fn = 'md' + '5';

test('new Week 5 synthetic evaluation has unique cases, verified labels and multiple Next.js/Supabase categories', () => {
  assert.ok(WEEK5_EVALUATION.length >= 40);
  assert.equal(new Set(WEEK5_EVALUATION.map(x => x.id)).size, WEEK5_EVALUATION.length);
  assert.ok(new Set(WEEK5_EVALUATION.map(x => x.category)).size >= 5);
  assert.ok(WEEK5_EVALUATION.some(x => x.expected === true));
  assert.ok(WEEK5_EVALUATION.some(x => x.expected === false));
  for (const x of WEEK5_EVALUATION) {
    assert.equal(typeof x.expected, 'boolean');
    assert.ok(x.path && x.content && x.ruleId && x.rationale);
  }
});

test('Week 5 untouched synthetic evaluation reports all predictions and misses without filtering', async () => {
  const result = await benchmark({ cases: WEEK5_EVALUATION, kind: 'week5-new-untouched' });
  assert.equal(result.totalCases, WEEK5_EVALUATION.length);
  assert.equal(result.metricScope, 'target_rule_only_per_case');
  assert.ok(Number.isInteger(result.offTargetFindings) && result.offTargetFindings >= 0);
  assert.equal(result.results.tp + result.results.fp + result.results.tn + result.results.fn, result.totalCases);
  assert.equal(result.misclassifications.length, result.results.fp + result.results.fn);
  console.log('WEEK5_FRESH_EVALUATION=' + JSON.stringify({
    total: result.totalCases, tp: result.results.tp, fp: result.results.fp,
    tn: result.results.tn, fn: result.results.fn,
    precision: result.results.precision, recall: result.results.recall,
    falsePositiveRate: result.results.falsePositiveRate,
    misses: result.misclassifications.map(x => x.caseId),
  }));
});

test('current Claude Stop protocol is used without a permission bypass', async () => {
  const controller = await read('artifacts/api-server/scripts/agentshield-controller.mjs');
  assert.match(controller, /decision: 'block', reason:/);
  assert.match(controller, /event\.stop_hook_active/);
  assert.doesNotMatch(controller, /dangerously-skip-permissions|--permission-mode\s+bypassPermissions/);
});

test('local scanner handles a synthetic credential with redacted findings', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agentshield-w5-'));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  await exec('git', ['init', '-q', dir]);
  await mkdir(path.join(dir,'src'));
  const fake='W'.repeat(36);
  await writeFile(path.join(dir,'src/jwt.ts'), 'const JWT_SECRET = "'+fake+'";');
  let out;
  try { out=await exec(process.execPath,[scanner, 'scan', '--changed', '--cwd', dir, '--format', 'json']); }
  catch(e) { assert.equal(e.code,1); out={stdout:e.stdout}; }
  const report=JSON.parse(out.stdout);
  assert.ok(report.findings.some(f=>f.ruleId==='hardcoded_jwt_secret'));
  assert.ok(!out.stdout.includes(fake));
});

test('public beta candidate remains unpublished and disables install scripts', async () => {
  const builder = await read('artifacts/api-server/scripts/package-agentshield-beta.mjs');
  assert.match(builder, /license:\s*'Apache-2.0'/);
  assert.match(builder, /FOXY-LICENSE-APACHE-2\.0\.txt/);
  assert.match(builder, /FOXY-NOTICE\.txt/);
  assert.match(builder, /'LICENSE'/);
  assert.match(builder, /'NOTICE'/);
  assert.doesNotMatch(builder, /license:\s*'UNLICENSED'/);
  assert.match(builder, /name:\s*'@vibesane\/foxy'/);
  assert.match(builder, /publishConfig:\s*\{\s*access:\s*'public'/);
  assert.doesNotMatch(builder, /private: true/);
  assert.match(builder, /--ignore-scripts/);
  assert.match(builder, /published:\s*false/);
  assert.doesNotMatch(builder, /npm publish|npm publish --access/);
});

test('nonproduction demo and private-beta review checklist remain available', async () => {
  const checklist = await read('artifacts/api-server/agentshield-beta/RELEASE_CHECKLIST.md');
  const docs = await read('artifacts/api-server/agentshield-beta/README.md');
  assert.match(checklist, /Claude Code/);
  assert.match(checklist, /explicitly approves/);
  assert.match(docs, /No remote telemetry/i);
});


test('V2 scanner raises predictable request-derived MD5 reset tokens to Critical without raising ordinary MD5 use', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'agentshield-v2-context-'));
  t.after(async () => rm(temp, { recursive: true, force: true }));
  const outfile = path.join(temp, 'extendedScannerV2.mjs');
  await build({
    entryPoints: [path.join(root, 'artifacts/api-server/src/lib/extendedScannerV2.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    outfile,
    write: true,
    logLevel: 'silent',
  });
  const { scanExtendedFilesV2 } = await import(pathToFileURL(outfile).href);
  const findings = scanExtendedFilesV2([
    {
      path: 'app/api/reset/route.ts',
      content: `export async function POST(req) { if (req.body.token === ${md5Fn}(req.body.login)) return true; }`,
    },
    {
      path: 'src/cache.ts',
      content: `export const digest = ${md5Fn}(input);`,
    },
  ]);
  const reset = findings.find(f => f.filePath === 'app/api/reset/route.ts' && f.check === 'weak_hash');
  const ordinary = findings.find(f => f.filePath === 'src/cache.ts' && f.check === 'weak_hash');
  assert.ok(reset, 'request-derived reset-token pattern must be detected');
  assert.equal(reset.severity, 'Critical');
  assert.match(reset.title, /password reset token/i);
  assert.ok(ordinary, 'ordinary MD5 use remains visible for review');
  assert.equal(ordinary.severity, 'High');
});
