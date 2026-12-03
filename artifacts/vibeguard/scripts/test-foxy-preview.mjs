#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = resolve(here, '../dist/public');
const html = await readFile(resolve(siteDir, 'foxy/index.html'), 'utf8');
const metadata = JSON.parse(await readFile(resolve(siteDir, 'foxy-build-meta.json'), 'utf8'));

assert.match(html, /<title>Foxy by VibeSane/);
assert.match(html, /<link rel="canonical" href="https:\/\/vibesane\.app\/foxy"/);
assert.match(html, /property="og:url" content="https:\/\/vibesane\.app\/foxy"/);
assert.match(html, /name="twitter:title" content="Foxy by VibeSane/);
assert.match(html, /<script[^>]+src=["']\/assets\//i);
assert.doesNotMatch(html, /\/src\/main\.tsx/);
assert.equal(metadata.product, 'Foxy');
const expectedSourceRevision = process.env.FOXY_SOURCE_SHA || process.env.GITHUB_SHA || 'local-build';
assert.equal(metadata.sourceRevision, expectedSourceRevision, 'The preview provenance must match the exact verified source revision.');
assert.equal(metadata.application, 'VibeSane');
assert.equal(metadata.installEnabled, process.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true');
if (metadata.environment === 'staging') assert.equal(metadata.installEnabled, false);

console.log('Foxy static preview contract passed.');
