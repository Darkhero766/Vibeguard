#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENTSHIELD_VERSION } from '../../api-server/scripts/agentshield-version.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const endpoint = process.argv[2] || process.env.FOXY_INSTALLER_URL || 'https://vibesane.app/install.sh';
const sourcePath = resolve(here, '../public/install.sh');
const source = await readFile(sourcePath);
const sourceText = source.toString('utf8');
const expectedVersion = "readonly VERSION='" + AGENTSHIELD_VERSION + "'";
const expectedPin = sourceText.match(/readonly EXPECTED_PACKAGE_CONTENT_SHA256='([a-f0-9]{64})'/);
assert.ok(!sourceText.includes('\r') && sourceText.startsWith('#!/usr/bin/env bash\n'),
  'Reviewed source must be an LF-only Bash installer.');
assert.ok(sourceText.includes(expectedVersion), 'Installer version must match the canonical package version.');
assert.ok(expectedPin, 'Installer must carry a 64-character canonical package-content SHA-256 pin.');

let current = new URL(endpoint);
assert.equal(current.protocol, 'https:', 'Installer endpoint must use HTTPS.');
assert.ok(['vibesane.app', 'www.vibesane.app'].includes(current.hostname),
  'Installer endpoint must use the official VibeSane website host.');
let response;
for (let redirects = 0; redirects <= 3; redirects++) {
  response = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    assert.ok(location, 'Redirect response must include Location.');
    const next = new URL(location, current);
    assert.equal(next.protocol, 'https:', 'Installer redirect must not downgrade to HTTP.');
    assert.ok(['vibesane.app', 'www.vibesane.app'].includes(next.hostname),
      'Installer redirect must remain on the official VibeSane website.');
    current = next;
    continue;
  }
  break;
}
assert.ok(response, 'Installer endpoint returned no response.');
assert.equal(response.status, 200, 'Public installer endpoint must return HTTP 200.');
assert.ok(!(response.headers.get('content-type') || '').toLowerCase().includes('text/html'),
  'Public installer endpoint must not return HTML.');
const deployed = Buffer.from(await response.arrayBuffer());
assert.ok(deployed.length > 0 && deployed.length <= 256_000, 'Public installer size is outside the expected range.');
assert.deepEqual(deployed, source, 'Public installer bytes differ from the reviewed repository installer.');
console.log(JSON.stringify({
  status: 'public_installer_verified',
  endpoint: current.toString(),
  version: AGENTSHIELD_VERSION,
  bytes: deployed.length,
  packageContentSha256: expectedPin[1],
  exactSourceMatch: true,
}, null, 2));
