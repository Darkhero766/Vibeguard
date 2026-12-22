import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appInstallUrl,
  baselineResult,
  githubChoices,
  githubReturn,
  matchesBaseline,
  projectList,
  publicWebsite,
  readTab,
  storageKey,
  validAudit,
  writeTab,
} from '../src/lib/projectSetup.ts';

const p = {
  repo: 'team/sample',
  repoUrl: 'https://github.com/team/sample',
  status: 'protected',
  lastScore: 90,
  lastSha: 'a'.repeat(40),
  criticalCount: 0,
  highCount: 1,
  mediumCount: 0,
  lastEvent: 'baseline',
  lastEventAt: '2026-01-01T00:00:00Z',
};
const scan = {
  filesScanned: 10,
  sha: p.lastSha,
  findings: [{ severity: 'High', title: 'Sample', filePath: 'src/index.ts' }],
};
const result = (repository = p, baseline = scan) => baselineResult(p.repoUrl, { repository, baseline });

test('a report is only available for the same project, revision, run and event', () => {
  const { report } = result();
  assert.equal(report.coverageStatus, 'unconfirmed');
  assert.ok(matchesBaseline(p, report));
  for (const edit of [
    { repo: 'x/y' },
    { lastSha: 'b'.repeat(40) },
    { lastEvent: 'pull_request' },
    { lastEventAt: '2026-01-02T00:00:00Z' },
    { mediumCount: 1 },
  ])
    assert.equal(matchesBaseline({ ...p, ...edit }, report), false);
});
test('incomplete, contradictory and empty baselines cannot confirm setup', () => {
  for (const edit of [
    { sha: 'b'.repeat(40) },
    { incomplete: true },
    { coverageStatus: 'partial' },
    { filesScanned: 0 },
    { findings: [] },
    { findings: null },
    { findings: [{ ...scan.findings[0], severity: 'Medium' }] },
  ])
    assert.throws(() => result(p, { ...scan, ...edit }));
  for (const edit of [{ status: 'paused' }, { repo: 'x/y' }, { lastScore: 101 }, { highCount: -1 }])
    assert.throws(() => result({ ...p, ...edit }));
  assert.throws(() => projectList({ repositories: null }));
});
test('repository choices reject ambiguous paths and preserve GitHub casing', () => {
  assert.deepEqual(githubChoices([{ fullName: 'Org/Name' }, { fullName: 'Org/Name' }]), ['Org/Name']);
  for (const fullName of ['../abc', 'org/..', 'org/project/other', 'user/project?x', 'org/#'])
    assert.throws(() => githubChoices([{ fullName }]));
});
test('only GitHub App installation redirects with state are accepted', () => {
  const good = 'https://github.com/apps/vibesane/installations/new?state=xyz';
  assert.equal(appInstallUrl(good), good);
  for (const bad of [
    good.split('?')[0],
    good.replace('github.com', 'github.com.example.test'),
    good.replace('https:', 'http:'),
    good.replace('apps/', 'login/'),
    good.replace('github.com', 'user@github.com'),
  ])
    assert.throws(() => appInstallUrl(bad));
});
test('a pending request, invalid callback and successful callback are distinct', () => {
  const parse = (query) => githubReturn(new URL('https://example.test/?' + query));
  assert.equal(parse('setup_action=request'), 'pending');
  assert.equal(parse('state=other'), null);
  assert.throws(() => parse('installation_id=2'));
  assert.throws(() => parse('installation_id=-1&state=abc'));
  assert.deepEqual(parse('installation_id=2&state=abc'), { installationId: 2, state: 'abc' });
});
test('SUE accepts an explicit HTTPS site and requires a populated report', () => {
  assert.equal(publicWebsite('https://example.test'), 'https://example.test/');
  for (const url of [
    'http://test.com',
    'https://user@example.test',
    'https://localhost',
    'https://127.0.0.1',
    'https://example.test?q=private',
    'https://example.test/#secret',
  ])
    assert.throws(() => publicWebsite(url));
  assert.equal(validAudit({ url: 'https://example.test', scannedAt: 'now', checks: [] }), false);
});
test('account, repository and report kind scope browser state and tolerate blocked storage', () => {
  const key = storageKey('a', p.repo, 'audit');
  assert.notEqual(key, storageKey('b', p.repo, 'audit'));
  assert.notEqual(key, storageKey('a', 'other/repo', 'audit'));
  assert.notEqual(key, storageKey('a', p.repo, 'baseline'));
  assert.equal(readTab(key), null);
  assert.equal(writeTab(key, {}), false);
});
