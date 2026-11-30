import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile, chmod, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = await readFile(path.join(root, 'dist', 'public', 'foxy', 'index.html'), 'utf8');
const shellInstaller = await readFile(path.join(root, 'public', 'install.sh'), 'utf8');
const powershellInstaller = await readFile(path.join(root, 'public', 'install.ps1'), 'utf8');
const qualificationWorkflow = await readFile(path.resolve(root, '../..', '.github', 'workflows', 'agentshield-cross-platform.yml'), 'utf8');
const releaseWorkflow = await readFile(path.resolve(root, '../..', '.github', 'workflows', 'foxy-github-release.yml'), 'utf8');
assert.equal(qualificationWorkflow.split('artifacts/vibeguard/public/**').length - 1, 2,
  'Both push and pull-request qualification filters must include public bootstrap scripts.');
const releaseBuildJob = releaseWorkflow.split('  build-release-archive:\n')[1]?.split('\n  publish-github-release:\n')[0] ?? '';
const releasePublishJob = releaseWorkflow.split('  publish-github-release:\n')[1] ?? '';
const requiredReleaseAttestations = [
  'inputs.confirm_github_release == true',
  'inputs.confirm_independent_security_review == true',
  'inputs.confirm_real_host_acceptance == true',
  'inputs.confirm_tag_ruleset_no_bypass_actors == true',
  'inputs.confirm_distribution_rights == true',
  'inputs.confirm_operational_rollback == true',
];
assert.equal((releaseWorkflow.match(/type: boolean/g) || []).length, requiredReleaseAttestations.length,
  'The release workflow must expose exactly six explicit owner attestation inputs.');
assert.equal((releaseWorkflow.match(/default: false/g) || []).length, requiredReleaseAttestations.length,
  'Every owner attestation must remain default-false.');
for (const input of requiredReleaseAttestations) {
  assert.ok(releasePublishJob.includes(input), 'The publish job must require ' + input + '.');
}
assert.ok(releaseBuildJob.includes('id-token: write') && releaseBuildJob.includes('attestations: write'),
  'The single release archive build must have only the permissions needed to sign its provenance.');
assert.ok(releaseBuildJob.includes('uses: actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6')
  && releaseBuildJob.includes('subject-path:')
  && releaseBuildJob.includes('create-storage-record: false'),
  'The release archive must receive pinned, signed SLSA provenance without an unnecessary storage record.');
assert.ok(releasePublishJob.includes('attestations: read') && releasePublishJob.includes('gh attestation verify'),
  'Release publication must require attestation read access and cryptographic provenance verification.');
assert.ok(releasePublishJob.includes('--signer-workflow "$signer_workflow"')
  && releasePublishJob.includes('--source-digest "$FOXY_SHA"')
  && releasePublishJob.includes('--source-ref "$FOXY_REF"')
  && releasePublishJob.includes('--deny-self-hosted-runners')
  && releasePublishJob.includes('--predicate-type "https://slsa.dev/provenance/v1"')
  && releasePublishJob.includes('minimum_version="2.102.1"'),
  'Attestation verification must pin the signer workflow, exact source commit/ref and patched GitHub CLI floor.');
assert.ok(releasePublishJob.includes('gh release upload "$tag" "$FOXY_ARCHIVE" "$FOXY_EVIDENCE"')
  && releasePublishJob.includes('FOXY_EVIDENCE_SHA')
  && releasePublishJob.includes('foxy-release-evidence.json')
  && releasePublishJob.includes('browser_download_url')
  && releasePublishJob.includes('Published prerelease does not match the verified archive and evidence sidecar.'),
  'The release must publish and verify the source-matched evidence sidecar both before and after publication.');
assert.ok(releasePublishJob.includes('Signed SLSA v1 build provenance')
  && releasePublishJob.includes('foxy-release-evidence.json'),
  'Published release notes must expose the provenance verification and evidence sidecar to consumers.');
assert.ok(releaseWorkflow.includes('confirm_distribution_rights:')
  && releaseWorkflow.includes('default: false')
  && releaseWorkflow.includes('inputs.confirm_distribution_rights == true')
  && releasePublishJob.includes('Distribution rights and third-party notices were owner-confirmed'),
  'Public release must require an explicit owner distribution-rights attestation and record it in release notes.');
assert.ok(releaseWorkflow.includes('confirm_operational_rollback:')
  && releaseWorkflow.includes('inputs.confirm_operational_rollback == true')
  && releasePublishJob.includes('installer shutdown and superseding-release rollback procedures were owner-confirmed'),
  'Public release must require an explicit owner incident and rollback-plan attestation.');
assert.ok(shellInstaller.startsWith('#!/usr/bin/env bash') && shellInstaller.includes('set -Eeuo pipefail'));
assert.ok(shellInstaller.includes('https://api.github.com/repos/$REPO/releases/tags/$TAG'));
assert.ok(shellInstaller.includes('https://github.com/$REPO/releases/download/$TAG'));
assert.ok(shellInstaller.includes('ASSET_DIGEST=') && shellInstaller.includes('sha256:'));
assert.ok(shellInstaller.includes('tar -tvzf') && shellInstaller.includes('Unsafe path, link or special archive entry'));
assert.ok(shellInstaller.includes('package/LICENSE') && shellInstaller.includes('package/NOTICE')
  && shellInstaller.includes('package/THIRD_PARTY_NOTICES.txt'));
assert.ok(shellInstaller.includes('m.license!=="Apache-2.0"') && shellInstaller.includes('Node.js 24.15+'));
assert.ok(shellInstaller.includes('Review and approve the exact configuration plan'));
assert.ok(shellInstaller.includes('FOXY_COMMAND="$FOXY_BIN/foxy"'),
  'POSIX bootstrap must select the exact verified user-local launcher.');
assert.ok(shellInstaller.includes('"$FOXY_COMMAND" install "$@"'),
  'POSIX bootstrap must invoke the installed launcher for consent-first setup.');
assert.doesNotMatch(shellInstaller, /\"\$COMMAND\"/,
  'POSIX bootstrap must not depend on an undefined or inherited COMMAND variable.');
assert.ok(shellInstaller.includes('write_shim foxy scripts/vibesane.mjs'));
assert.ok(shellInstaller.includes('write_shim vibesane scripts/vibesane.mjs'));
assert.ok(shellInstaller.includes('write_shim vibesane-mcp scripts/agentshield-mcp-stdio.mjs'));
assert.ok(shellInstaller.includes('write_shim vibesane-cursor-stop scripts/agentshield-cursor-stop.mjs'));
assert.ok(shellInstaller.includes('package/scripts/agentshield-cursor-stop.mjs'));
assert.doesNotMatch(shellInstaller, /npm\s+(?:install|view|publish)/i,
  'The POSIX bootstrap must not depend on npm or run package lifecycle scripts.');
assert.ok(powershellInstaller.includes("https://registry.npmjs.org")
  && powershellInstaller.includes("$NpmPath view \"$PackageName@$Channel\"")
  && powershellInstaller.includes("Get-Command 'npm.cmd'"));
assert.ok(powershellInstaller.includes('--ignore-scripts') && powershellInstaller.includes('& $FoxyCommand install --agent $Agent'));
assert.ok(powershellInstaller.includes('$PublishedVersionJson =') && powershellInstaller.includes('"$PackageName@$PublishedVersion"'));
assert.ok(powershellInstaller.includes('$SemverPattern') && powershellInstaller.includes('invalid version'));
assert.doesNotMatch(powershellInstaller, /install[^\n]*\$PackageName@\$Channel/,
  'PowerShell bootstrap must install the resolved version, never a mutable dist-tag.');
assert.ok(powershellInstaller.includes('Node.js 24.15.0 or newer') && !powershellInstaller.includes('--yes'));
const powershellSemverSource = powershellInstaller.match(/\$SemverPattern = '([^']+)'/)?.[1];
assert.ok(powershellSemverSource, 'PowerShell bootstrap must contain a version validator.');
const powershellSemver = new RegExp(powershellSemverSource);
for (const version of ['0.7.0-beta.6', '1.2.3']) {
  assert.ok(powershellSemver.test(version), 'PowerShell bootstrap must accept valid versions.');
}
assert.ok(!powershellSemver.test('0.7.0-beta.6; npm install attacker-package'),
  'PowerShell bootstrap must reject registry output that could alter the install command.');

const shellSyntax = spawnSync('bash', ['-n', path.join(root, 'public', 'install.sh')], {
  encoding: 'utf8', windowsHide: true,
});
if (process.platform === 'win32') {
  const gitBash = spawnSync('where.exe', ['bash.exe'], { encoding: 'utf8', windowsHide: true });
  assert.equal(gitBash.status, 0, 'Windows qualification requires Git Bash to execute the shared curl installer.');
  const gitBashFixture = await mkdtemp(path.join(os.tmpdir(), 'foxy-gitbash-'));
  try {
    const gitBashHome = path.join(gitBashFixture, 'home');
    const gitBashLog = path.join(gitBashFixture, 'curl.log');
    await mkdir(gitBashHome, { recursive: true });
    const toPosixPath = (nativePath) => {
      const normalized = nativePath.replaceAll('\\', '/');
      const match = normalized.match(/^([A-Za-z]):(\/.*)$/);
      assert.ok(match, 'Expected a drive-qualified Windows path for Git Bash: ' + nativePath);
      return '/' + match[1].toLowerCase() + match[2];
    };
    const curlJson = '{"tag_name":"foxy-v0.7.0-beta.6","draft":false,"prerelease":true,"assets":[]}';
    const bashCommand = [
      `function curl() { printf '%s\\n' "$*" >> "$FOXY_TEST_LOG"; printf '%s\\n' '${curlJson}'; }`,
      'export -f curl',
      'bash "$FOXY_INSTALL_SCRIPT"',
    ].join('; ');
    const gitBashResult = spawnSync('bash', ['-c', bashCommand], {
      cwd: gitBashFixture,
      env: {
        ...process.env,
        HOME: toPosixPath(gitBashHome),
        FOXY_TEST_LOG: toPosixPath(gitBashLog),
        FOXY_INSTALL_SCRIPT: toPosixPath(path.join(root, 'public', 'install.sh')),
      },
      encoding: 'utf8', windowsHide: true, timeout: 30_000,
    });
    assert.equal(gitBashResult.status, 2,
      'Windows Git Bash must execute the curl bootstrap and fail closed on missing verified release asset: '
        + gitBashResult.stderr);
    assert.match(gitBashResult.stderr, /GitHub release metadata failed verification/i);
    const gitBashCalls = await readFile(gitBashLog, 'utf8');
    assert.equal(gitBashCalls.trim().split(/\r?\n/).length, 1,
      'Windows Git Bash bootstrap must stop after one invalid release metadata request.');
    assert.match(gitBashCalls,
      /api\.github\.com\/repos\/Darkhero766\/Vibeguard\/releases\/tags\/foxy-v0\.7\.0-beta\.6/);
    assert.doesNotMatch(gitBashCalls, /\.tgz|npm/i,
      'Windows Git Bash bootstrap must not download a package or invoke npm after invalid metadata.');
    assert.equal((await readdir(gitBashHome)).length, 0,
      'Windows Git Bash bootstrap must not create installation state when release metadata is invalid.');
  } finally {
    await rm(gitBashFixture, { recursive: true, force: true });
  }
}

const bootstrapFixture = await mkdtemp(path.join(os.tmpdir(), 'foxy-bootstrap-guard-'));
try {
  const bin = path.join(bootstrapFixture, 'bin');
  const log = path.join(bootstrapFixture, 'bootstrap-invocations.log');
  await mkdir(bin, { recursive: true });
  const guardEnv = { ...process.env, PATH: bin + path.delimiter + (process.env.PATH || ''), FOXY_TEST_LOG: log };
  if (process.platform === 'win32') {
    const npmCmd = path.join(bin, 'npm.cmd');
    const gitCmd = path.join(bin, 'git.cmd');
    await writeFile(npmCmd, '@echo off\r\necho %*>> "%FOXY_TEST_LOG%"\r\nif /I "%~1"=="view" exit /b 1\r\nexit /b 99\r\n');
    await writeFile(gitCmd, '@echo off\r\nexit /b 0\r\n');
    const where = spawnSync('where.exe', ['pwsh'], { encoding: 'utf8', windowsHide: true });
    const pwsh = where.status === 0 ? where.stdout.split(/\r?\n/).map(x => x.trim()).find(Boolean) : null;
    assert.ok(pwsh, 'Windows CI must provide PowerShell 7 to validate the PowerShell bootstrap.');
    const windowsEnv = { ...process.env, PATH: bin + path.delimiter + (process.env.PATH || ''), FOXY_TEST_LOG: log };
    const result = spawnSync(pwsh, ['-NoProfile', '-File', path.join(root, 'public', 'install.ps1')], {
      cwd: bootstrapFixture, env: windowsEnv, encoding: 'utf8', windowsHide: true, timeout: 30_000,
    });
    assert.notEqual(result.status, 0, 'PowerShell bootstrap must stop when the official package does not exist.');
    assert.match(result.stderr + result.stdout, /not available on the official npm registry yet/i);
    const calls = await readFile(log, 'utf8');
    assert.match(calls, /^view @vibesane\/foxy@beta /m);
    assert.doesNotMatch(calls, /^install /m, 'PowerShell bootstrap must never install after registry lookup fails.');
  } else {
    await symlink(process.execPath, path.join(bin, 'node'));
    const curlStub = path.join(bin, 'curl');
    const stub = [
      '#!/bin/sh',
      'printf "%s\n" "$*" >> "$FOXY_TEST_LOG"',
      `printf '%s\n' '{"tag_name":"foxy-v0.7.0-beta.6","draft":false,"prerelease":true,"assets":[]}'`,
      'exit 0',
      '',
    ].join('\n');
    await writeFile(curlStub, stub);
    await chmod(curlStub, 0o755);
    const home = path.join(bootstrapFixture, 'home');
    await mkdir(home, { recursive: true });
    const result = spawnSync('/bin/bash', [path.join(root, 'public', 'install.sh')], {
      cwd: bootstrapFixture, env: { ...guardEnv, HOME: home }, encoding: 'utf8', timeout: 30_000,
    });
    assert.equal(result.status, 2, 'POSIX bootstrap must fail closed when the pinned release has no verified archive asset.');
    assert.match(result.stderr, /GitHub release metadata failed verification/i);
    const calls = await readFile(log, 'utf8');
    assert.equal(calls.trim().split(/\r?\n/).length, 1, 'Bootstrap must stop after one release metadata request.');
    assert.match(calls, /api\.github\.com\/repos\/Darkhero766\/Vibeguard\/releases\/tags\/foxy-v0\.7\.0-beta\.6/);
    assert.doesNotMatch(calls, /npm|\.tgz/, 'No package download or npm install may follow an invalid release response.');
    assert.equal((await readdir(home)).length, 0, 'A missing verified release asset must not create installation state.');
  }
} finally {
  await rm(bootstrapFixture, { recursive: true, force: true });
}
// Exercise the complete successful POSIX path with a synthetic, signed-by-metadata
// release fixture. This verifies checksum handling, safe extraction and every launcher
// without publishing or contacting a real release.
if (process.platform !== 'win32') {
  const successFixture = await mkdtemp(path.join(os.tmpdir(), 'foxy-bootstrap-success-'));
  try {
    const bin = path.join(successFixture, 'bin');
    const home = path.join(successFixture, 'home');
    const packageRoot = path.join(successFixture, 'package');
    const archivePath = path.join(successFixture, 'vibesane-foxy-0.7.0-beta.6.tgz');
    const cliLog = path.join(successFixture, 'cli-args.json');
    const curlLog = path.join(successFixture, 'curl.log');
    await mkdir(bin, { recursive: true });
    await mkdir(home, { recursive: true });
    await mkdir(path.join(packageRoot, 'scripts'), { recursive: true });
    await mkdir(path.join(packageRoot, 'dist'), { recursive: true });
    await symlink(process.execPath, path.join(bin, 'node'));
    await writeFile(path.join(bin, 'git'), '#!/bin/sh\nexit 0\n');
    await chmod(path.join(bin, 'git'), 0o755);
    await writeFile(path.join(packageRoot, 'package.json'), JSON.stringify({
      name: '@vibesane/foxy',
      version: '0.7.0-beta.6',
      license: 'Apache-2.0',
      engines: { node: '>=24.15.0' },
      bin: {
        foxy: './scripts/vibesane.mjs',
        vibesane: './scripts/vibesane.mjs',
        'vibesane-mcp': './scripts/agentshield-mcp-stdio.mjs',
        'vibesane-cursor-stop': './scripts/agentshield-cursor-stop.mjs',
      },
    }));
    await writeFile(path.join(packageRoot, 'LICENSE'), 'Apache License 2.0 fixture');
    await writeFile(path.join(packageRoot, 'NOTICE'), 'Copyright Md Faizal');
    await writeFile(path.join(packageRoot, 'THIRD_PARTY_NOTICES.txt'), 'Third-party notices fixture');
    const command = "import fs from 'node:fs'; fs.writeFileSync(process.env.FOXY_TEST_CLI_LOG, JSON.stringify(process.argv.slice(2)));";
    await writeFile(path.join(packageRoot, 'scripts', 'vibesane.mjs'), command);
    await writeFile(path.join(packageRoot, 'scripts', 'agentshield-mcp-stdio.mjs'), command);
    await writeFile(path.join(packageRoot, 'scripts', 'agentshield-cursor-stop.mjs'), command);
    await writeFile(path.join(packageRoot, 'dist', 'agentshield.mjs'), 'export {};');
    for (let index = 0; index < 24; index += 1) {
      await writeFile(path.join(packageRoot, 'fixture-' + index + '.txt'), 'fixture ' + index);
    }
    const tar = spawnSync('tar', ['-czf', archivePath, '-C', successFixture, 'package'], {
      encoding: 'utf8',
    });
    assert.equal(tar.status, 0, 'Synthetic Foxy package archive must build: ' + tar.stderr);
    const digest = createHash('sha256').update(await readFile(archivePath)).digest('hex');
    const releaseBase = 'https://github.com/Darkhero766/Vibeguard/releases/download/foxy-v0.7.0-beta.6';
    const release = JSON.stringify({
      tag_name: 'foxy-v0.7.0-beta.6',
      draft: false,
      prerelease: true,
      assets: [{
        name: 'vibesane-foxy-0.7.0-beta.6.tgz',
        state: 'uploaded',
        size: (await stat(archivePath)).size,
        browser_download_url: releaseBase + '/vibesane-foxy-0.7.0-beta.6.tgz',
        digest: 'sha256:' + digest,
      }],
    });
    const curlStub = [
      '#!/bin/sh',
      'printf "%s\\n" "$*" >> "$FOXY_TEST_CURL_LOG"',
      'url=""; output=""',
      'while [ "$#" -gt 0 ]; do',
      '  case "$1" in --output) output="$2"; shift 2 ;; *) url="$1"; shift ;; esac',
      'done',
      'case "$url" in',
      '  *api.github.com*) printf "%s\\n" "$FOXY_TEST_RELEASE_JSON" ;;',
      '  *vibesane-foxy-0.7.0-beta.6.tgz) cp "$FOXY_TEST_ARCHIVE" "$output" ;;',
      '  *) exit 22 ;;',
      'esac',
    ].join('\n');
    const curlPath = path.join(bin, 'curl');
    await writeFile(curlPath, curlStub);
    await chmod(curlPath, 0o755);
    const env = {
      ...process.env,
      PATH: bin + path.delimiter + (process.env.PATH || ''),
      HOME: home,
      FOXY_TEST_RELEASE_JSON: release,
      FOXY_TEST_ARCHIVE: archivePath,
      FOXY_TEST_CLI_LOG: cliLog,
      FOXY_TEST_CURL_LOG: curlLog,
    };
    const result = spawnSync('/bin/bash', [path.join(root, 'public', 'install.sh'), '--dry-run'], {
      cwd: successFixture, env, encoding: 'utf8', timeout: 30_000,
    });
    assert.equal(result.status, 0, 'Bash bootstrap must install without requiring a controlling terminal: ' + result.stderr);
    assert.match(result.stdout, /Foxy 0.7.0-beta.6 installed for this user/);
    assert.match(result.stdout, /No interactive terminal was detected/);
    await assert.rejects(readFile(cliLog, 'utf8'), { code: 'ENOENT' });
    const launcherDir = path.join(home, '.local', 'bin');
    for (const launcher of ['foxy', 'vibesane', 'vibesane-mcp', 'vibesane-cursor-stop']) {
      const launcherPath = path.join(launcherDir, launcher);
      const info = await stat(launcherPath);
      assert.ok(info.isFile() && (info.mode & 0o111) !== 0, launcher + ' launcher must be executable.');
    }
    const mcpShim = await readFile(path.join(launcherDir, 'vibesane-mcp'), 'utf8');
    const cursorShim = await readFile(path.join(launcherDir, 'vibesane-cursor-stop'), 'utf8');
    assert.ok(mcpShim.includes('agentshield-mcp-stdio.mjs'));
    assert.ok(cursorShim.includes('agentshield-cursor-stop.mjs'));
    const releaseHome = path.join(home, '.local', 'share', 'foxy', 'releases', '0.7.0-beta.6');
    assert.ok((await stat(path.join(releaseHome, 'LICENSE'))).isFile());
    assert.ok((await stat(path.join(releaseHome, 'THIRD_PARTY_NOTICES.txt'))).isFile());
    const installedCli = spawnSync(path.join(launcherDir, 'foxy'), ['install', '--dry-run'], {
      cwd: successFixture, env, encoding: 'utf8', timeout: 30_000,
    });
    assert.equal(installedCli.status, 0, 'The installed CLI must remain callable after non-interactive bootstrap: ' + installedCli.stderr);
    assert.deepEqual(JSON.parse(await readFile(cliLog, 'utf8')), ['install', '--dry-run']);
    const curlCalls = await readFile(curlLog, 'utf8');
    assert.equal(curlCalls.trim().split(/\r?\n/).length, 2, 'Bootstrap must make one metadata call and one pinned archive download.');
    assert.doesNotMatch(curlCalls, /npm/i, 'Successful POSIX bootstrap must not invoke npm.');
    await chmod(releaseHome, 0o777);
    await chmod(path.join(releaseHome, 'scripts', 'vibesane.mjs'), 0o666);
    const repeat = spawnSync('/bin/bash', [path.join(root, 'public', 'install.sh'), '--dry-run'], {
      cwd: successFixture, env, encoding: 'utf8', timeout: 30_000,
    });
    assert.equal(repeat.status, 0, 'An unchanged verified installation must be idempotent: ' + repeat.stderr);
    assert.equal((await stat(releaseHome)).mode & 0o077, 0,
      'An idempotent reinstall must re-secure the existing release directory.');
    assert.equal((await stat(path.join(releaseHome, 'scripts', 'vibesane.mjs'))).mode & 0o077, 0,
      'An idempotent reinstall must re-secure previously permissive package files.');
    const cliLogBeforeTamper = await readFile(cliLog, 'utf8');
    await writeFile(path.join(releaseHome, 'scripts', 'vibesane.mjs'), 'tampered same-version package file');
    const tampered = spawnSync('/bin/bash', [path.join(root, 'public', 'install.sh'), '--dry-run'], {
      cwd: successFixture, env, encoding: 'utf8', timeout: 30_000,
    });
    assert.equal(tampered.status, 2, 'A modified same-version installation must be refused.');
    assert.match(tampered.stderr, /Existing Foxy release content does not match the verified archive/);
    assert.equal(await readFile(cliLog, 'utf8'), cliLogBeforeTamper,
      'A tampered installed CLI must not be executed during a repeat install.');
  } finally {
    await rm(successFixture, { recursive: true, force: true });
  }
}


if (process.platform === 'win32') {
  const escapedPath = path.join(root, 'public', 'install.ps1').replaceAll("'", "''");
  const parse = spawnSync('pwsh', ['-NoProfile', '-Command',
    "$tokens = $null; $errors = $null; [System.Management.Automation.Language.Parser]::ParseFile('"
      + escapedPath + "', [ref]$tokens, [ref]$errors) | Out-Null; if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_.Message }; exit 1 }"],
  { encoding: 'utf8', windowsHide: true });
  assert.equal(parse.status, 0, 'PowerShell bootstrap has a syntax error: ' + (parse.stderr || parse.stdout));
} else {
  const parse = spawnSync('bash', ['-n', path.join(root, 'public', 'install.sh')],
    { encoding: 'utf8', windowsHide: true });
  assert.equal(parse.status, 0, 'POSIX bootstrap has a syntax error: ' + (parse.stderr || parse.stdout));
}


const agentShieldHtml = await readFile(path.join(root, 'dist', 'public', 'agentshield', 'index.html'), 'utf8');
const scannerCatalog = await readFile(path.resolve(root, '../api-server/src/lib/securityCheckCatalog.ts'), 'utf8');
const mainPageSource = await readFile(path.join(root, 'src', 'AppOriginal.tsx'), 'utf8');
const foxyPageSource = await readFile(path.join(root, 'src', 'pages', 'FoxyPage.tsx'), 'utf8');
const dashboardSource = await readFile(path.join(root, 'src', 'components', 'SecurityDashboard.tsx'), 'utf8');
const themeSource = await readFile(path.join(root, 'src', 'index.css'), 'utf8');
const accentTokenMatches = themeSource.match(/--accent: 81 83% 68%/g) || [];
assert.equal(accentTokenMatches.length, 2, 'Light and dark theme accent tokens must both use lime.');
assert.ok(mainPageSource.includes('bg-accent p-8 text-[#0b1112]'), 'Lime landing CTA must use a dark readable foreground.');
assert.ok(mainPageSource.includes('text-[#46544a]') && mainPageSource.includes('text-[#5a5144]'), 'Light clean/upgrade cards must use dark readable body text.');
assert.ok(dashboardSource.includes("isClear ? 'text-[#0b1112]' : 'text-foreground'"), 'Clean dashboard repository card must use a dark readable foreground.');
assert.ok(dashboardSource.includes("isClear ? 'text-[#59665d]' : 'text-muted-foreground'"), 'Clean dashboard labels must use a dark readable foreground.');
const catalogRuleCount = (scannerCatalog.match(/^\s*\{ id:/gm) || []).length;
assert.equal(catalogRuleCount, 54, 'Catalog rule count changed; update the customer-facing count intentionally.');
assert.ok(mainPageSource.includes("label: '54 security checks'"), 'Main homepage must show the catalog-backed security rule count.');
assert.ok(mainPageSource.includes('54 checks. The signals that actually matter.'), 'Homepage checks section must match the catalog count.');
assert.ok(mainPageSource.includes('Fifty-four focused rules'), 'Homepage description must match the catalog count.');
assert.ok(dashboardSource.includes('54 checks, one clear signal.'), 'Signed-in dashboard must match the catalog count.');
assert.ok(themeSource.includes('54 CHECKS. ONE SECURITY PERIMETER.') && themeSource.includes('SCAN // 54') && themeSource.includes('54 RULES ACTIVE'), 'Animated security console labels must match the catalog count.');
assert.ok(foxyPageSource.includes("VITE_FOXY_BETA_INSTALL_ENABLED === 'true'"), 'Live beta install must require explicit publication approval flag.');
assert.ok(foxyPageSource.includes('disabled={!canCopyInstallCommand}'), 'Install command copy control must be disabled while the package is unpublished.');
assert.ok(foxyPageSource.includes('if (!canCopyInstallCommand) return;'), 'Clipboard action must fail closed while the beta installation flag is disabled.');
assert.ok(foxyPageSource.includes("const FOXY_INSTALL_COMMAND = 'curl -fsSL https://vibesane.app/install.sh | bash';"));
assert.ok(foxyPageSource.includes('Windows 10/11 (Git Bash)'));
assert.ok(foxyPageSource.includes('const canCopyInstallCommand = FOXY_BETA_INSTALL_ENABLED;'));
assert.ok(foxyPageSource.includes('FOXY_BETA_INSTALL_ENABLED ? "available" : "not published yet"'), 'Foxy availability copy must follow the GitHub-release publication gate.');
assert.ok(!foxyPageSource.includes('The npm package remains unpublished') && !foxyPageSource.includes('The npm package is not published'), 'The curl-first GitHub release page must not misstate the npm channel as its release source.');
assert.ok(!html.includes('The npm package is not published') && html.includes('The GitHub beta release asset is not published yet.'), 'The static SEO preview must describe the GitHub release channel, not the deferred npm channel.');
assert.ok(foxyPageSource.includes("useState<InstallPlatform>('unix')"));
assert.ok(foxyPageSource.includes('selectedPlatform === \'windows\''));
assert.ok(foxyPageSource.includes('foxy-install-platform'));
assert.ok(foxyPageSource.includes("useState<InstallAgent>('auto')"), 'Install flow must default to safe auto-detection.');
assert.ok(foxyPageSource.includes("' -s -- --agent ' + selectedAgent"), 'Explicit POSIX host selection must append supported installer arguments.');
assert.ok(!foxyPageSource.includes('FOXY_WINDOWS_INSTALL_COMMAND'), 'The Windows one-line path must remain deferred for the curl-first release.');
assert.ok(foxyPageSource.includes('navigator.clipboard.writeText(installCommand)'), 'The install action must copy the exact selected command.');
assert.ok(foxyPageSource.includes('id="foxy-install-agent"'), 'The host selector must have a stable accessible label target.');
assert.ok(foxyPageSource.includes('installAgentOptions.map'), 'The host selector must be rendered from the supported-host option registry.');

const uiSource = mainPageSource + dashboardSource + themeSource;
const legacyCountLabels = ['51 checks', '51 security checks', '50 CHECKS', 'SCAN // 50', '50 RULES ACTIVE'];
assert.ok(!legacyCountLabels.some((label) => uiSource.includes(label)), 'Legacy scanner count remains in the UI.');

for (const token of [
  '<title>Foxy — Local-First MCP Security for AI Coding Agents | VibeSane</title>',
  'Security context for your AI agent.', 'Not extra authority.',
  'Claude Code', 'Codex CLI', 'Cursor', 'Gemini CLI', 'Roo Code', 'GitHub Copilot',
  'foxy install --agent auto', 'foxy doctor', 'curl -fsSL https://vibesane.app/install.sh | bash', 'Windows 10/11 (Git Bash)',
  'Scanning does not modify application source files or execute project code', 'After explicit consent, setup may write Foxy-managed project MCP configuration and .git/info/exclude metadata', 'Foxy also maintains its own local scan, baseline and queue state',
  'No shell, patch, commit, or deploy tools are exposed', 'canonical Git root',
  '479 / 479', 'Regression suite', 'Windows + macOS + Ubuntu/Linux', '10 tools', '33 files',
  'real-host acceptance', 'independent security review',
  'https://github.com/Darkhero766/Vibeguard/actions/runs/46169706820',
  'https://github.com/Darkhero766/Vibeguard/pull/70', 'https://github.com/Darkhero766/Vibeguard/actions/runs/46169706820', '2a0405717fd3a8873e74eded393de73a286c70fd71a2626c24cab841cc7a95fa', 'Install MCP', 'Available after GitHub beta release', 'GitHub beta release asset is not published yet', 'not published yet', 'Auto-detection is recommended', 'macOS / Linux', 'Windows PowerShell', '--agent codex', 'chat.mcp.workspaceRootConfig.enabled', '.mcp.json',
]) assert.ok(html.includes(token), 'Foxy SEO route is missing: ' + token);

assert.ok(!/read-only MCP/i.test(html), 'Foxy page must distinguish repository read-only access from Foxy-managed local state.');
assert.match(html, /<main id="main-content"/);
assert.match(html, /id="install"/);
assert.match(html, /id="connect"/);
assert.match(html, /id="security-model"/);
assert.match(html, /id="qualification"/);
assert.match(html, /application\/ld\+json/);
assert.match(html, /<link rel="canonical" href="https:\/\/vibesane\.app\/foxy"/);
assert.match(html, /max-w-\[1180px\]/);
assert.match(html, /font-sans/);
assert.ok(html.includes('Node.js 24.15+'), 'Static Foxy page must state the supported Node.js runtime.');
assert.ok(html.includes('Beta.6 passed the three-platform automated matrix.'), 'Foxy page must advertise the current qualified candidate.');
assert.ok(!html.includes('beta.5 exact-source CI pending'), 'Stale beta.5 qualification copy must not remain on the public page.');
assert.ok(!html.includes('The current beta.5 candidate adds'), 'Stale beta.5 release copy must not remain on the public page.');
assert.ok(html.includes('curl -fsSL https://vibesane.app/install.sh | bash'), 'The future POSIX one-command bootstrap must be shown.');
assert.ok(html.includes('Windows 10/11 (Git Bash)'), 'Static preview must document the shared Bash bootstrap for Windows.');
assert.ok(html.includes('Available after GitHub beta release'), 'The install action must remain gated until the GitHub beta asset is approved.');
assert.ok(html.includes('#0b1112') && html.includes('#c7f36a'), 'Static page must match the graphite/lime visual system.');
assert.ok(!html.includes('Node.js 20+'), 'Static page must not advertise the obsolete runtime floor.');
assert.ok(!html.includes('The current candidate passed automated release qualification'), 'Historical beta.4 CI must not be attributed to beta.5.');
assert.ok(agentShieldHtml.includes('Node.js 24.15.0 or newer'), 'AgentShield SEO route must state the package runtime floor.');
assert.ok(agentShieldHtml.includes('automated release matrix covers Windows, macOS and Ubuntu/Linux'), 'AgentShield SEO route must describe the current three-platform automated matrix.');
assert.ok(!agentShieldHtml.includes('Node.js 20+'), 'AgentShield SEO route must not advertise the obsolete runtime floor.');
assert.ok(!agentShieldHtml.includes('Windows/macOS qualification is pending'), 'AgentShield SEO route must not describe the qualification as pending.');
assert.ok(agentShieldHtml.includes('live authenticated Claude Code validation'), 'AgentShield SEO route must retain the live-host release gate.');
console.log('Foxy page route, responsive theme, qualification evidence, semantics and metadata passed.');
