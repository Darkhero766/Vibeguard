#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLISHED_FOXY_VERSION } from './published-foxy-version.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = resolve(here, '../dist/public');
const indexPath = resolve(siteDir, 'index.html');
const metadataPath = resolve(siteDir, 'foxy-build-meta.json');

const html = await readFile(indexPath, 'utf8');

const sourceInstallerPath = resolve(here, '../public/install.sh');
const builtInstallerPath = resolve(siteDir, 'install.sh');
const [sourceInstaller, builtInstaller] = await Promise.all([
  readFile(sourceInstallerPath, 'utf8'),
  readFile(builtInstallerPath, 'utf8'),
]);
if (builtInstaller !== sourceInstaller) {
  throw new Error('Vite output must serve the exact reviewed public/install.sh at /install.sh.');
}
if (builtInstaller.includes('\r')) {
  throw new Error('The reviewed public Bash installer must use LF line endings on every platform.');
}
if (!builtInstaller.startsWith('#!/usr/bin/env bash' + String.fromCharCode(10))) {
  throw new Error('The built /install.sh does not begin with the expected Bash shebang.');
}
if (!builtInstaller.includes("readonly VERSION='" + PUBLISHED_FOXY_VERSION + "'")) {
  throw new Error('The built /install.sh version differs from the canonical Foxy package version.');
}
if (!/readonly EXPECTED_PACKAGE_CONTENT_SHA256='[a-f0-9]{64}'/.test(builtInstaller)) {
  throw new Error('The built /install.sh is missing its canonical package-content SHA-256 pin.');
}
if (!/<script[^>]+src=["']\/assets\//i.test(html)) {
  throw new Error('Vite output is missing the root-served application bundle.');
}

const environment = process.env.VITE_DEPLOYMENT_ENV || 'development';
if (process.env.RENDER_SERVICE_ID === 'srv-dc06ihgjo6nc73f5a0qg' || environment === 'staging') {
  if (environment !== 'staging' ||
    process.env.VITE_API_BASE_URL?.replace(/\/$/,'')!=='https://vibesane-phase12-staging-api.onrender.com' ||
    process.env.VITE_SUPABASE_URL?.replace(/\/$/,'')!=='https://aojmjxxmsgnipbbrtvlz.supabase.co')
    throw Error('Unapproved staging endpoints');
}
const installEnabled = process.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true';
if (environment === 'staging' && installEnabled) {
  throw new Error('The Foxy public installer must remain disabled in staging builds.');
}

const metadata = {
  product: 'Foxy',
  application: 'VibeSane',
  release: PUBLISHED_FOXY_VERSION,
  environment,
  installEnabled,
  sourceRevision: process.env.FOXY_SOURCE_SHA || process.env.GITHUB_SHA || process.env.RENDER_GIT_COMMIT || 'local-build',
  generatedAt: new Date().toISOString(),
};
await mkdir(siteDir, { recursive: true });
await writeFile(metadataPath, JSON.stringify(metadata, null, 2) + '\n', { mode: 0o644 });
console.log('Staging post-build guard passed:', JSON.stringify({
  environment: metadata.environment,
  installEnabled: metadata.installEnabled,
  sourceRevision: metadata.sourceRevision,
}));
