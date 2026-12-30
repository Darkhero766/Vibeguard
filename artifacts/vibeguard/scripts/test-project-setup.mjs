import { checkHistory, clearScore, nextReview, scoreDeductions } from '../src/lib/dashboardInsights.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appInstallUrl,
  baselineResult,
  githubChoices,
  githubReturn,
  matchesBaseline,
  projectList,
  projectRequest,
  readDashboard,
  recentCheck,
  dashboardPreview,
  forgetCheck,
  rememberCheck,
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

test('temporary network and gateway failures recover with GET only', async (t) => {
  const responses = [
    new TypeError('Failed to fetch'),
    new Response('', { status: 503 }),
    Response.json({ repositories: [p] }),
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.cache, 'no-store');
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  const data = await readDashboard('/api/protection', 'test', new AbortController().signal);
  assert.deepEqual(projectList(data), [p]);
  assert.equal(fetch.mock.callCount(), 3);
});

test('do not replay failed setup, authentication, rate limits or invalid data', async (t) => {
  const responses = [
    new TypeError('Failed to fetch'),
    ...[401, 403, 404, 429, 200].map((status) => new Response('invalid', { status })),
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  await assert.rejects(
    projectRequest('/api/github/app/complete', 'test', { installationId: 1 }),
    TypeError,
  );
  assert.equal(fetch.mock.callCount(), 1);
  for (const status of [401, 403, 404, 429, 200]) {
    await assert.rejects(readDashboard('/api/github/app/repos', 'test', new AbortController().signal), {
      status,
    });
  }
  assert.equal(fetch.mock.callCount(), 6);
});

test('cancelling during backoff stops reads from the previous session', async (t) => {
  const owner = new AbortController();
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('offline');
  });
  const read = readDashboard('/api/protection', 'test', owner.signal);
  await new Promise((resolve) => setImmediate(resolve));
  owner.abort();
  await assert.rejects(read, { name: 'AbortError' });
  await assert.rejects(readDashboard('/api/protection', 'test', owner.signal), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 1);
});

test('an exhausted deadline ends a slow read without more requests', async (t) => {
  const deadline = new AbortController();
  t.mock.method(AbortSignal, 'timeout', (ms) =>
    ms === 90_000 ? deadline.signal : new AbortController().signal,
  );
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    (_url, { signal }) =>
      new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
      ),
  );
  const read = readDashboard('/api/protection', 'test', new AbortController().signal);
  deadline.abort(new DOMException('deadline', 'TimeoutError'));
  await assert.rejects(read, { name: 'TimeoutError' });
  assert.equal(fetch.mock.callCount(), 1);
});

test('the next review prioritizes severity and only uses available evidence', () => {
  const { report } = result();
  assert.equal(nextReview(p, report).finding.title, 'Sample');
  assert.deepEqual(nextReview({ ...p, criticalCount: 2 }, null), {
    severity: 'Critical', count: 2, finding: undefined,
  });
  assert.equal(nextReview({ ...p, highCount: 0, mediumCount: 3 }, null).severity, 'Medium');
  assert.equal(nextReview({ ...p, highCount: 0 }, null).severity, null);
});

test('progress shows measured changes in chronological order within each window', () => {
  const now = Date.parse('2026-02-01T00:00:00Z');
  const event = (age, status, findingsCount) => ({
    event: 'push', createdAt: new Date(now - age * 86400000).toISOString(), status, findingsCount,
  });
  const changes = [
    event(0, 'success', 0),
    event(10, 'neutral', 1),
    event(7, 'failure', 2),
    event(31, 'failure', 9),
    { ...event(2, 'neutral', 1), event: 'pull_request' },
  ];
  assert.deepEqual(checkHistory(changes, 7, now).points.map(p => p.count), [2, 1, 0]);
  assert.deepEqual(checkHistory(changes, 30, now).points.map(p => p.count), [1, 2, 1, 0]);
  const unavailable = [
    event(0, 'failure', 0),
    event(0, 'pending', 0),
    event(-1, 'success', 0),
    event(0, 'success', -1),
    { ...changes[0], createdAt: 'invalid' },
    { ...changes[0], event: 'baseline' },
  ];
  assert.deepEqual(checkHistory(unavailable, 7, now), { points: [], excluded: 6 });
});

test('saved check is tab and user scoped, minimal, expires and clears on invalidation', (t) => {
  const storage = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  t.after(() => { delete globalThis.sessionStorage; });
  let now = Date.parse('2026-01-02T03:04:05Z');
  t.mock.method(Date, 'now', () => now);
  rememberCheck('first', p);
  assert.deepEqual(recentCheck('first'), {
    savedAt: now, repo: p.repo, checkedAt: p.lastEventAt, findings: 1, changeOnly: false,
  });
  assert.equal(recentCheck('other'), null);
  const key = storageKey('first', '', 'recent-check');
  const original = recentCheck('first');
  for (const altered of [{ repo: 'https://example.test' }, { savedAt: now + 1 }, { findings: -4 }]) {
    writeTab(key, { ...original, ...altered });
    assert.equal(recentCheck('first'), null);
  }
  rememberCheck('first', p);
  now += 30 * 60000;
  assert.equal(recentCheck('first'), null);
  assert.equal(storage.size, 0);
  rememberCheck('first', p);
  rememberCheck('first');
  assert.equal(recentCheck('first'), null);
});

test('new tabs get only the last count, check type and timestamps until logout or expiry', (t) => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  t.after(() => { delete globalThis.localStorage; });
  let now = Date.parse('2026-01-02T03:04:05Z');
  t.mock.method(Date, 'now', () => now);
  rememberCheck('first', p);
  const key = storageKey('first', '', 'preview-v1');
  const saved = JSON.parse(storage.get(key));
  assert.deepEqual(saved, {
    savedAt: now, checkedAt: new Date(p.lastEventAt).toISOString(), findings: 1, changeOnly: false,
  });
  assert.equal(dashboardPreview('other'), null);
  now += 4 * 3600000;
  assert.deepEqual(dashboardPreview('first'), { ...saved, repo: null });
  now += 20 * 3600000;
  assert.equal(dashboardPreview('first'), null);
  assert.equal(storage.size, 0);
  rememberCheck('first', p);
  forgetCheck('first');
  assert.equal(dashboardPreview('first'), null);
  storage.set(key, JSON.stringify({ ...saved, savedAt: now, findings: -1 }));
  assert.equal(dashboardPreview('first'), null);
  storage.set(key, 'not json');
  assert.equal(dashboardPreview('first'), null);
});

test('only a protected 100 with a matching, successful, empty check turns green', () => {
  const project = { ...p, highCount: 0, lastScore: 100 };
  const run = { kind: 'baseline', sha: p.lastSha, outcome: 'scanned', total: 0, recorded: 0 };
  assert.equal(clearScore(project, run), true);
  for (const kind of ['push', 'pull_request']) {
    const change = { ...project, lastEvent: kind };
    assert.equal(clearScore(change, { ...run, kind, outcome: 'success' }), true);
    for (const outcome of ['failure', 'neutral', 'incomplete', 'scanned', 'unconfirmed'])
      assert.equal(clearScore(change, { ...run, kind, outcome }), false);
  }
  assert.equal(clearScore(project, undefined), false);
  for (const edit of [{ lastScore: 99 }, { status: 'paused' }, { mediumCount: 1 }])
    assert.equal(clearScore({ ...project, ...edit }, run), false);
  for (const edit of [
    { kind: 'push' }, { sha: 'b'.repeat(40) }, { total: 1 }, { total: 1, recorded: 1 },
    { outcome: 'incomplete' }, { outcome: 'unconfirmed' }, { outcome: 'success' },
  ]) assert.equal(clearScore(project, { ...run, ...edit }), false);
});

test('deductions explain the recorded score without overwriting inconsistent or capped values', () => {
  const change = { ...p, lastEvent: 'push', lastScore: 66, mediumCount: 6 };
  assert.equal(scoreDeductions(change), '1 high −10 · 6 medium −24');
  assert.equal(scoreDeductions({ ...change, criticalCount: 1, lastScore: 48 }), '1 critical −18 · 1 high −10 · 6 medium −24');
  assert.equal(scoreDeductions({ ...change, lastScore: 70 }), '');
  assert.equal(scoreDeductions({ ...change, criticalCount: 10, lastScore: 0 }), '');
});
