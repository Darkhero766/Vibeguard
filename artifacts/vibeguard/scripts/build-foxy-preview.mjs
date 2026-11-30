#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = resolve(here, '../dist/public');
const sourcePath = resolve(siteDir, 'index.html');
const metadataPath = resolve(siteDir, 'foxy-build-meta.json');
const targetDir = resolve(siteDir, 'foxy');
const targetPath = resolve(targetDir, 'index.html');

const source = await readFile(sourcePath, 'utf8');
const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
if (metadata.environment === 'staging' && metadata.installEnabled === true) {
  throw new Error('Refusing to emit a staging Foxy page with installation enabled.');
}
if (!/<script[^>]+src=["']\/assets\//i.test(source)) {
  throw new Error('Cannot generate Foxy preview: expected root-relative Vite assets.');
}

const title = 'Foxy by VibeSane — Local-first security for AI coding agents';
const description = 'Foxy is a local-first security verification layer for AI coding workflows. Inspect changes, review findings, and verify remediation before delivery.';
let html = source;
html = html.replace(/<title>[^<]*<\/title>/i, '<title>' + title + '</title>');
html = html.replace(/<meta name=["']description["'] content=["'][^"']*["']\s*\/?\s*>/i,
  '<meta name="description" content="' + description + '" />');
html = html.replace(/<link rel=["']canonical["'] href=["'][^"']*["']\s*\/?\s*>/i,
  '<link rel="canonical" href="https://vibesane.app/foxy" />');
html = html.replace(/<meta property=["']og:title["'] content=["'][^"']*["']\s*\/?\s*>/i,
  '<meta property="og:title" content="' + title + '" />');
html = html.replace(/<meta property=["']og:description["'] content=["'][^"']*["']\s*\/?\s*>/i,
  '<meta property="og:description" content="' + description + '" />');
html = html.replace(/<meta property=["']og:url["'] content=["'][^"']*["']\\s*\\/?\\s*>/i,
  '<meta property="og:url" content="https://vibesane.app/foxy" />');
html = html.replace(/<meta name=["']twitter:title["'] content=["'][^"']*["']\\s*\\/?\\s*>/i,
  '<meta name="twitter:title" content="' + title + '" />');
html = html.replace(/<meta name=["']twitter:description["'] content=["'][^"']*["']\\s*\\/?\\s*>/i,
  '<meta name="twitter:description" content="' + description + '" />');

await mkdir(targetDir, { recursive: true });
await writeFile(targetPath, html, 'utf8');
console.log('Generated standalone Foxy page:', targetPath);
