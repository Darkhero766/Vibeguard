// Offline HTTP contract. Supabase, GitHub and the pool are fixtures. SQL runs only in the opt-in disposable database test.
import { build } from 'esbuild';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import express from 'express';
import { createHmac } from 'node:crypto';

const uid = '00000000-0000-4000-8000-000000000001',
  id = '00000000-0000-4000-8000-000000000002',
  sha = 'a'.repeat(40);
const p = { owner: uid, id, status: 'protected', repo: 'org/shop' };
const calls = [];
let configured = false,
  conflict = false,
  down = false;
let partial = false,
  baselines = 0;
const results = [];
const db = {
  logger: { warn() {}, info() {}, error() {} },
  async recordProtectionEvent() {},
  async scanDelta() {
    return { findings: [f], changedFiles: 1, filesScanned: 1 };
  },
  async saveProtectedRepository() {
    baselines++;
    return p;
  },
  pool: {
    async query(sql, params) {
      if (sql.includes('api_rate_limits')) return { rows: [{ request_count: 1 }] };
      if (configured && sql.startsWith('select version,policy'))
        return { rows: [{ policy, version: 1, cadence: 'off', due: null }] };
      if (down) throw Error('private database error');
      calls.push([sql, params]);
      assert.deepEqual(params.slice(0, 2), [id, uid]);
      return {
        rowCount: conflict ? 0 : 1,
        rows: sql.includes('insert into vs_workspace.runs') ? [{ id }] : [],
      };
    },
  },
  async getProtectedRepository(repo) {
    return repo === 'org/shop' ? p : null;
  },
  async getInstallationIdForUser() {
    return 5;
  },
  async getInstallationToken() {
    return 'fixture';
  },
};
const bundle = await build({
  stdin: {
    contents:
      "export {default as webhook} from './src/routes/githubWebhook'; export {default as protection} from './src/routes/protection'; export {default as router} from './src/routes/workspace'; export * from './src/lib/workspace';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  external: ['express', 'zod', 'pino'],
  plugins: [
    {
      name: 'local-dependencies',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^@workspace\/db$|\/lib\/(protectionStore|githubApp|github|plan|prScanDelta|logger)$/,
          },
          () => ({ path: 'fixture', namespace: 'memory' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'memory' }, () => ({ contents: 'module.exports=fixtures' }));
      },
    },
  ],
});
const mod = { exports: {} };
const service = async (url, opts) => {
  if (url === 'https://auth.test/auth/v1/user')
    return Response.json({ id: opts.headers.Authorization === 'Bearer owner' ? uid : 'other' });
  const prefix = 'https://api.github.com/repos/org/shop';
  if (url === prefix + '/check-runs') return Response.json({ id: 45 });
  if (url === prefix + '/check-runs/45') {
    results.push(JSON.parse(opts.body));
    return Response.json({});
  }
  if (url === prefix) return Response.json({ default_branch: 'main' });
  if (url === prefix + '/commits/main') return Response.json({ sha });
  if (url === prefix + '/git/trees/' + sha + '?recursive=1')
    return Response.json({ tree: [{ path: 'src/greeting.ts', type: 'blob', sha, size: 50 }] });
  if (url === prefix + '/git/blobs/' + sha)
    return partial
      ? new Response('', { status: 404 })
      : Response.json({
          encoding: 'base64',
          content: Buffer.from('export const hello = "hello";').toString('base64'),
        });
  assert.ok(url.startsWith('https://api.github.com/repos/org/shop/pulls?'));
  return Response.json([
    {
      number: 1,
      title: 'Sample',
      state: 'open',
      head: { sha, ref: 'feature' },
      base: { sha: 'b'.repeat(40) },
      merged_at: null,
      body: 'private',
    },
  ]);
};
new Function('module', 'exports', 'require', 'fixtures', 'fetch', 'process', bundle.outputFiles[0].text)(
  mod,
  mod.exports,
  createRequire(import.meta.url),
  db,
  service,
  {
    env: {
      GITHUB_APP_WEBHOOK_SECRET: 'fixture-only',
      NODE_ENV: 'production',
      SUPABASE_URL: 'https://auth.test',
      SUPABASE_ANON_KEY: 'fixture',
    },
  },
);
const { router, locations, defaults, conclusion, policySchema, saveRun } = mod.exports;
const app = express();
app.use(
  express.json({
    verify(req, res, buf) {
      req.rawBody = buf;
    },
  }),
);
app.use((req, res, next) => {
  req.log = { error: () => {} };
  next();
});
app.use(router);
app.use(mod.exports.protection);
app.use(mod.exports.webhook);
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
after(() => server.close());
function request(view, body, user = 'owner', repo = p.repo) {
  return fetch(
    'http://127.0.0.1:' +
      server.address().port +
      '/workspace/' +
      view +
      (view.includes('?') ? '&' : '?') +
      'repo=' +
      encodeURIComponent(repo),
    {
      headers: {
        ...(user ? { Authorization: 'Bearer ' + user } : {}),
        'Content-Type': 'application/json',
      },
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    },
  );
}
const f = {
  severity: 'Medium',
  filePath: 'app.ts',
  line: 2,
  check: 'cookie_insecure',
  description: 'private secret',
};
const policy = { ...defaults, block: [f.check] };
test('rule evaluation, exact exceptions, expiry and immutable high/critical floor', () => {
  assert.equal(conclusion([], policy), 'success');
  assert.equal(conclusion([f], defaults), 'neutral');
  assert.equal(conclusion([f], policy), 'failure');
  const x = {
    ...policy,
    exceptions: [
      { rule: f.check, path: 'app.ts', reason: 'fixture', until: new Date(1000).toISOString() },
    ],
  };
  assert.equal(conclusion([f], x, 999), 'neutral');
  assert.equal(conclusion([f], x, 1000), 'failure');
  assert.equal(conclusion([{ ...f, filePath: 'x/app.ts' }], x, 999), 'failure');
  for (const severity of ['High', 'Critical'])
    assert.equal(conclusion([{ ...f, severity }], x, 999), 'failure');
  assert.throws(() => policySchema.parse({ ...policy, block: ['bogus'] }));
});
test('location serialization excludes snippets, orders by severity and caps rows', async () => {
  const many = [...Array(550).fill(f), { ...f, severity: 'Critical' }];
  const kept = locations(many);
  assert.equal(kept.length, 500);
  assert.equal(kept[0].severity, 'Critical');
  assert.equal(locations([{ ...f, filePath: 'a'.repeat(1025) }]).length, 0);
  await saveRun(p, { sha, kind: 'push', outcome: 'failure', findings: many });
  const [, params] = calls.at(-1);
  assert.deepEqual(params.slice(8, 10), [551, 500]);
  assert.ok(!params[10].includes('private'));
});
test('no cross-account reads or writes, unauthenticated access or traversal', async () => {
  const before = calls.length;
  for (const view of ['summary', 'items', 'pulls', 'metrics', 'activity', 'settings', 'triage']) {
    const res = await request(view, ['settings', 'triage'].includes(view) ? {} : undefined, 'other');
    assert.equal(res.status, 404);
  }
  assert.equal((await request('summary', undefined, '')).status, 401);
  assert.equal((await request('summary', undefined, 'owner', '../x')).status, 400);
  assert.equal(before, calls.length);
});
test('summary defaults, private headers, paging, aggregation and PR matching', async () => {
  const res = await request('summary');
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.deepEqual((await res.json()).config.policy, defaults);
  assert.equal((await request('summary?before=oops')).status, 400);
  assert.equal((await request('metrics?days=0')).status, 400);
  assert.equal((await request('metrics?days=30')).status, 200);
  const data = await (await request('pulls?tab=open&page=1')).json();
  assert.equal(data.pulls[0].run, null);
  assert.equal(data.pulls[0].body, undefined);
  assert.match(calls.at(-1)[0], /pr=p.number and sha=p.sha and base_sha=p.base/);
});
test('invalid inputs rejected, compare-and-set conflict and service errors explicit', async () => {
  const update = { run: id, n: 0, version: 0, state: 'resolved' };
  assert.equal((await request('triage', { ...update, state: 'verified' })).status, 400);
  assert.equal((await request('triage', update)).status, 200);
  assert.match(calls.at(-1)[0], /insert into vs_workspace.activity/);
  const settings = { policy, cadence: 'weekly', version: 0 };
  assert.equal((await request('settings', settings)).status, 200);
  assert.equal((await request('settings', { ...settings, cadence: 'never' })).status, 400);
  conflict = true;
  assert.equal((await request('settings', settings)).status, 409);
  assert.equal((await request('triage', update)).status, 409);
  conflict = false;
  down = true;
  const err = await request('summary');
  assert.equal(err.status, 503);
  assert.ok(!(await err.text()).includes('private'));
  down = false;
});
test('pinned rescan, incomplete input preserves baseline, and cross-owner rejection', async () => {
  const check = async (user = 'owner') =>
    fetch('http://127.0.0.1:' + server.address().port + '/protection', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace: true, repoUrl: 'https://github.com/org/shop' }),
    });
  assert.equal((await check('other')).status, 409);
  const complete = await (await check()).json();
  assert.equal(complete.runId, id);
  assert.equal(complete.baseline.sha, sha);
  assert.equal(complete.baseline.filesScanned, 1);
  assert.equal(baselines, 1);
  partial = true;
  const incomplete = await (await check()).json();
  assert.equal(incomplete.partial, true);
  assert.equal(baselines, 1);
  assert.equal(calls.at(-1)[1][7], 'incomplete');
  partial = false;
});
test('signed PR delivery applies the saved rule to GitHub and archives the correct comparison', async () => {
  configured = true;
  const body = JSON.stringify({
    action: 'opened',
    repository: { full_name: 'org/shop' },
    installation: { id: 5 },
    pull_request: { number: 124, head: { sha }, base: { sha: 'b'.repeat(40) } },
  });
  const deliver = (secret) =>
    fetch('http://127.0.0.1:' + server.address().port + '/github/webhook', {
      method: 'POST',
      headers: {
        'x-github-event': 'pull_request',
        'x-github-delivery': 'delivery1',
        'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
        'Content-Type': 'application/json',
      },
      body,
    });
  assert.equal((await deliver('invalid')).status, 401);
  assert.equal(results.length, 0);
  assert.equal((await deliver('fixture-only')).status, 202);
  for (let i = 0; i < 50 && !results.length; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(results[0].conclusion, 'failure');
  assert.deepEqual(calls.at(-1)[1].slice(2, 8), [
    sha,
    'pull_request',
    124,
    'b'.repeat(40),
    'delivery1',
    'failure',
  ]);
  configured = false;
});
test('concurrent HTTP summary reads against fixture services', async () => {
  const total = Number(process.env.WORKSPACE_REQUESTS ?? 50);
  let index = 0;
  const timings = [];
  const start = performance.now();
  await Promise.all(
    Array.from({ length: 25 }, async () => {
      while (index++ < total) {
        const t = performance.now();
        const res = await request('summary');
        assert.equal(res.status, 200);
        assert.equal((await res.json()).repo, p.repo);
        timings.push(performance.now() - t);
      }
    }),
  );
  assert.equal(timings.length, total);
  timings.sort((a, b) => a - b);
  console.log({
    total,
    elapsed: Math.round(performance.now() - start),
    p50: timings[Math.floor(total * 0.5)],
    p95: timings[Math.floor(total * 0.95)],
  });
});

test(
  'opt-in disposable PostgreSQL migration, archive, triage, analytics and report collection',
  {
    skip:
      process.env.WORKSPACE_TEST_POSTGRES !== '1' &&
      'Set WORKSPACE_TEST_POSTGRES=1 with an empty local workspace_test database',
  },
  async () => {
    const { readFile } = await import('node:fs/promises');
    const { Client } = createRequire(new URL('../../../lib/db/package.json', import.meta.url))('pg');
    const client = new Client({
      host: '127.0.0.1',
      port: 5432,
      database: 'workspace_test',
      user: 'postgres',
      connectionTimeoutMillis: 3000,
    });
    await client.connect();
    const prev = db.pool.query;
    try {
      await client.query('BEGIN');
      await client.query("set local statement_timeout='5s'");
      await client.query(
        'create table public.protected_repositories(id uuid primary key,owner uuid not null)',
      );
      await client.query('insert into public.protected_repositories values ($1,$2)', [id, uid]);
      for (const role of ['anon', 'authenticated']) {
        if (!(await client.query('select 1 from pg_roles where rolname=$1', [role])).rowCount)
          await client.query('create role ' + role + ' nologin');
      }
      const migration = await readFile(
        new URL('../../../supabase/migrations/202612240001_security_workspace.sql', import.meta.url),
        'utf8',
      );
      const sql = migration.replace(/^begin;$/m, '').replace(/^commit;$/m, '');
      assert.doesNotMatch(sql, /^(begin|commit);$/im);
      await client.query(sql);
      db.pool.query = (sql, params) =>
        sql.includes('api_rate_limits')
          ? Promise.resolve({ rows: [{ request_count: 1 }] })
          : client.query(sql, params);
      const input = {
        kind: 'pull_request',
        sha,
        base: 'b'.repeat(40),
        pr: 1,
        outcome: 'neutral',
        findings: [f],
        delivery: 'one',
      };
      const run = await saveRun(p, input);
      assert.ok(run);
      assert.equal(await saveRun(p, input), undefined);
      assert.equal((await (await request('summary')).json()).runs.length, 1);
      assert.equal((await (await request('run?run=' + run)).json()).id, run);
      assert.equal((await (await request('items?run=' + run)).json()).items[0].rule, f.check);
      assert.equal((await (await request('pulls?tab=open&page=1')).json()).pulls[0].run.id, run);
      assert.equal((await request('triage', { run, n: 0, state: 'resolved', version: 0 })).status, 200);
      assert.equal((await request('triage', { run, n: 0, state: 'open', version: 0 })).status, 409);
      assert.equal((await (await request('activity')).json()).activity.length, 1);
      assert.equal((await (await request('metrics?days=30')).json()).states[0].amount, 1);
      assert.equal((await request('settings', { version: 0, policy, cadence: 'weekly' })).status, 200);
      assert.equal((await request('settings', { version: 0, policy, cadence: 'off' })).status, 409);
      assert.equal((await request('settings', { version: 1, policy, cadence: 'weekly' })).status, 200);
      await client.query(
        "update vs_workspace.settings set due=now(); update vs_workspace.runs set created=now()-interval '1 day'",
      );
      await client.query('select vs_workspace.collect_reports()');
      await client.query('select vs_workspace.collect_reports()');
      const { reports } = await (await request('metrics?days=30')).json();
      assert.equal(reports.length, 1);
      assert.equal(reports[0].observations, 1);
    } finally {
      db.pool.query = prev;
      await client.query('rollback');
      await client.end();
    }
  },
);
