// Exercise the real Express router with in-memory database and identity boundaries.
import { build } from 'esbuild';
import express from 'express';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createHash } from 'node:crypto';

const result = await build({
  entryPoints: ['src/routes/foxy.ts'], bundle: true, platform: 'node', format: 'cjs',
  external: ['express', '@workspace/db', '../middlewares/auth', '../middlewares/rateLimit'],
  write: false,
});
const saved = [];
const mocks = {
  '@workspace/db': { pool: { query: async (_, args) => saved.push(args) } },
  '../middlewares/auth': { requireAuth(req, res, next) {
    if (req.headers.authorization !== 'Bearer fixture') return res.sendStatus(401);
    req.userId = 'test-owner';
    next();
  } },
  '../middlewares/rateLimit': { rateLimit: () => (_, __, next) => next() },
};
const require = createRequire(import.meta.url);
const mod = {};
Object.assign(process.env, { FOXY_ACCOUNT_ENABLED: 'true', FOXY_FREE_MONTHLY_LIMIT: '50', FOXY_PRO_MONTHLY_LIMIT: '500' });
new Function('module', 'require', result.outputFiles[0].text)(mod, id => mocks[id] ?? require(id));
const server = express().use(express.json(), mod.exports.default).listen(0, '127.0.0.1');
await once(server, 'listening');
const post = (name, body, signed = false) => fetch('http://127.0.0.1:' + server.address().port + '/foxy/' + name, {
  method: 'POST', headers: { 'content-type': 'application/json', ...(signed ? { authorization: 'Bearer fixture' } : {}) },
  body: JSON.stringify(body),
});
const now = Date.now;
try {
  const hash = createHash('sha256').update('fixture').digest('hex');
  assert.equal((await post('pair', { hash: 'short' })).status, 400);
  const pair = await (await post('pair', { hash })).json();
  assert.match(pair.code, /^[a-f0-9]{12}$/);
  assert.equal((await post('approve', pair)).status, 401);
  const approvals = await Promise.all([post('approve', pair, true), post('approve', pair, true)]);
  assert.deepEqual(approvals.map(r => r.status).sort(), [204, 410]);
  const expired = await (await post('pair', { hash })).json();
  Date.now = () => now() + 301000;
  assert.equal((await post('approve', expired, true)).status, 410);
  assert.deepEqual(saved, [['test-owner', hash]]);
  console.log('Pairing validation, auth, concurrent redemption, ownership and expiry passed.');
} finally {
  Date.now = now;
  server.close();
}
