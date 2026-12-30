#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../src');
const [page, app, nav, footer, installer, versionSource, sitemap, seoGenerator, styles, archivedConcept] = await Promise.all([
  readFile(resolve(src, 'pages/FoxyPage.tsx'), 'utf8'),
  readFile(resolve(src, 'App.tsx'), 'utf8'),
  readFile(resolve(src, 'components/Nav.tsx'), 'utf8'),
  readFile(resolve(src, 'components/Footer.tsx'), 'utf8'),
  readFile(resolve(here, '../public/install.sh'), 'utf8'),
  readFile(resolve(here, 'published-foxy-version.mjs'), 'utf8'),
  readFile(resolve(here, '../public/sitemap.xml'), 'utf8'),
  readFile(resolve(here, 'generate-seo-pages.mjs'), 'utf8'),
  readFile(resolve(here, '../src/index.css'), 'utf8'),
  readFile(resolve(here, '../../../docs/design/FOXY_VIOLET_ORBITAL_CONCEPT_ON_HOLD.md'), 'utf8'),
]);

const version = versionSource.match(/PUBLISHED_FOXY_VERSION\s*=\s*'([^']+)'/)?.[1];
assert.ok(version, 'The canonical Foxy package version must be present.');
assert.ok(page.includes('Beta ' + version), 'The website beta version must match the canonical package version.');
assert.ok(installer.includes("readonly VERSION='" + version + "'"), 'The curl installer must pin the same package version.');
assert.ok(page.includes('foxy login') && page.includes('/settings#foxy-account')
  && page.includes('foxy account') && page.includes('foxy logout'), 'Keep browser pairing and disconnect instructions discoverable.');
const pinnedPackageContentSha256 = installer.match(/^readonly EXPECTED_PACKAGE_CONTENT_SHA256='([a-f0-9]{64})'$/m)?.[1];
assert.ok(pinnedPackageContentSha256, 'The public installer must contain a valid measured package-content SHA-256 pin.');
assert.ok(page.includes('24.22.3+') && page.includes('26.13.1+'), 'The public page must advertise the patched Node.js LTS floors.');
assert.ok(page.includes("VITE_FOXY_BETA_INSTALL_ENABLED === 'true'"), 'Public installation must require an explicit build-time opt-in.');
assert.ok(page.includes('Installation is disabled for this deployment'), 'The page must state when installation is unavailable.');
assert.ok(page.includes('No precision, recall, or vulnerability-free claim is published'), 'The public page must not imply unmeasured scanner accuracy.');
assert.match(page, /read-only/i, 'The page must explain the read-only MCP boundary.');
assert.ok(page.includes('cooperative'), 'The page must disclose the cooperative completion-gate limitation.');
assert.ok(page.includes('foxy-home-title') && page.includes('foxy-home-feature-section'), 'Foxy must match the current VibeSane homepage section system.');
assert.ok(page.includes('cooperative') && page.includes('No precision, recall, or vulnerability-free claim is published'), 'Foxy must preserve completion-gate and scanner-accuracy caveats.');
assert.ok(page.includes('foxy-proof-card') && !page.includes('HomeThreeDMark'), 'Hero uses the flat example card.');
assert.ok(styles.includes('Bebas+Neue') && styles.includes("var(--app-font-display)") && styles.includes(".foxy-home"), 'Foxy typography must use the VibeSane homepage display and mono font tokens.');
assert.ok(styles.includes('.foxy-proof-card') && !styles.includes('foxy-home-stack-float'), 'Card uses static depth.');
assert.ok(styles.includes('@media (prefers-reduced-motion: reduce)'), 'The Foxy 3D motion must respect reduced-motion preferences.');
assert.ok(page.includes('Codex CLI') && page.includes('Claude Code') && page.includes('Cursor'), 'The target host integrations must be visible.');
assert.ok(page.includes('Get Foxy for your agent') && page.includes('id="install"'), 'The hero install CTA must navigate to the installer panel.');
assert.ok(page.includes('aria-labelledby="foxy-agent-target-label"') && page.includes('id="foxy-agent-target-label"'), 'The host selector must be labelled for assistive technology.');
assert.ok(page.includes('INSTALL_COMMANDS'), 'The page must expose a host-specific one-command installer map.');
assert.ok(page.includes("auto: 'curl -fsSL https://vibesane.app/install.sh | bash'"), 'Keep the permanent command as the default.');
for (const host of ['auto', 'codex', 'claude', 'cursor']) {
  assert.ok(page.includes('--agent ' + host), 'The one-command installer must support the ' + host + ' target.');
}
assert.ok(page.includes('Copy one-command installer'), 'The verified-release install CTA must be present.');
assert.ok(page.includes('Install unlocks after verified release'), 'The install action must remain locked before public release.');
assert.ok(app.includes("path === '/foxy'") && app.includes('FoxyPage'), 'The application router must expose /foxy.');
assert.ok(nav.includes("href=\"/foxy\""), 'The primary navigation must link to Foxy.');
assert.ok(footer.includes("href=\"/foxy\""), 'The footer must link to Foxy.');
assert.ok(sitemap.includes('https://vibesane.app/foxy'), 'The sitemap must expose the Foxy product route.');
assert.ok(seoGenerator.includes("path: '/foxy'"), 'The production static-site build must emit a physical /foxy/index.html for direct navigation.');
assert.ok(seoGenerator.includes('Foxy by VibeSane — Local-first security for AI coding agents'), 'The generated production Foxy route must have its own canonical page title.');
assert.ok(!page.includes('VITE_FOXY_BETA_INSTALL_ENABLED === true'), 'The installer opt-in must use an exact string comparison.');
assert.ok(archivedConcept.includes('ON HOLD') && archivedConcept.includes('775be90b4c2b8aa52e658b1d8b9dc1ccfd604fd2'), 'The unapproved violet/orbital design must remain archived and recoverable.');

assert.ok(page.includes('foxy-home-review-demo') && page.includes('ILLUSTRATIVE PRODUCT PREVIEW') && page.includes('NO LIVE SCAN'), 'The product walkthrough must be clearly marked as illustrative, not live scan evidence.');
assert.ok(page.includes('INSTALL COMMAND PREVIEW') && page.includes('This deployment has disabled the copy button.'), 'The install panel must distinguish an unpublished command preview from an active installer.');
assert.ok(styles.includes('.foxy-home-review-demo') && styles.includes('.foxy-home-review-finding') && styles.includes('foxy-home-review-body'), 'The product walkthrough must have responsive, scoped review-workbench styling.');

console.log('Foxy website source contract passed.');
