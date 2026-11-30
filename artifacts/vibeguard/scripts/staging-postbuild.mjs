#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = resolve(here, '../dist/public');
const indexPath = resolve(siteDir, 'index.html');
const metadataPath = resolve(siteDir, 'foxy-build-meta.json');

const html = await readFile(indexPath, 'utf8');
if (!/<script[^>]+src=["']\/assets\//i.test(html)) {
  throw new Error('Vite output is missing the root-served application bundle.');
}

const environment = process.env.VITE_DEPLOYMENT_ENV || 'development';
const installEnabled = process.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true';
if (environment === 'staging' && installEnabled) {
  throw new Error('The Foxy public installer must remain disabled in staging builds.');
}

const metadata = {
  product: 'Foxy',
  application: 'VibeSane',
  release: '0.7.0-beta.6',
  environment,
  installEnabled,
  sourceRevision: process.env.FOXY_SOURCE_SHA || process.env.GITHUB_SHA || 'local-build',
  generatedAt: new Date().toISOString(),
};
await mkdir(siteDir, { recursive: true });
await writeFile(metadataPath, JSON.stringify(metadata, null, 2) + '\n', { mode: 0o644 });
console.log('Staging post-build guard passed:', JSON.stringify({
  environment: metadata.environment,
  installEnabled: metadata.installEnabled,
  sourceRevision: metadata.sourceRevision,
}));
