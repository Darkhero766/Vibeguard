import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chmod, mkdtemp, mkdir, readFile, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { assertSafeGitConfiguration, findGitWorktreeRoot, gitStatusArgs, gitStatusEnv, resolveTrustedGitExecutable, safeGitEnv, GIT_NULL_DEVICE } from './agentshield-safe-git.mjs';
import { connectAgentShield } from './agentshield-connect.mjs';
import { resolveGitRoot, prepareInstallPlan } from './agentshield-universal-install.mjs';

const exec = promisify(execFile);

async function initRepo(root) {
  await mkdir(root, { recursive: true });
  await exec('git', ['init', '-q', root]);
  await exec('git', ['-C', root, 'config', 'user.name', 'Foxy Safe Git Test']);
  await exec('git', ['-C', root, 'config', 'user.email', 'foxy-safe-git@example.invalid']);
  await writeFile(path.join(root, 'sample.txt'), 'safe fixture\n');
  await exec('git', ['-C', root, 'add', 'sample.txt']);
  await exec('git', ['-C', root, 'commit', '-qm', 'fixture']);
}

test('every packaged runtime script avoids bare Git executable lookup', async () => {
  // Keep this list aligned with package-agentshield-beta.mjs. The MCP STDIO
  // and AST worker entries are copied/bundled separately by the packager.
  const modules = [
    'vibesane.mjs',
    'agentshield-universal-install.mjs',
    'agentshield-connect.mjs',
    'agentshield-controller.mjs',
    'agentshield-hook.mjs',
    'agentshield-stop.mjs',
    'agentshield-codex-stop.mjs',
    'agentshield-cursor-stop.mjs',
    'agentshield-policy.mjs',
    'agentshield-gate.mjs',
    'agentshield-verifier.mjs',
    'agentshield-install.mjs',
    'agentshield-capabilities.mjs',
    'agentshield-hybrid.mjs',
    'agentshield-version.mjs',
    'agentshield-mcp-server.mjs',
    'agentshield-safe-git.mjs',
    'agentshield-mcp-sdk.mjs',
    'agentshield-mcp-stdio.mjs',
    'agentshield-jobs.mjs',
    'agentshield-jobs-store.mjs',
    'agentshield-baselines.mjs',
    'agentshield-python.mjs',
    'agentshield-sarif.mjs',
    'agentshield-ast-worker.mjs',
  ];
  for (const file of modules) {
    const source = await readFile(new URL('./' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(
      source,
      /(?:exec|run|spawn|execFile|execFileSync|spawnSync)\(\s*['"]git['"]/,
      file,
    );
  }
});

test('trusted Git resolution ignores workspace-local executables and relative PATH entries', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-trusted-git-'));
  const root = path.join(parent, 'repo');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await mkdir(root, { recursive: true });
  const decoyName = process.platform === 'win32' ? 'git.exe' : 'git';
  const decoy = path.join(root, decoyName);
  await writeFile(decoy, process.platform === 'win32' ? 'not a real executable' : '#!/bin/sh\necho decoy\n');
  if (process.platform !== 'win32') await chmod(decoy, 0o700);
  const pathValue = [root, '.', ...(process.env.PATH || '').split(path.delimiter)].join(path.delimiter);
  const resolved = await resolveTrustedGitExecutable({ pathValue, cwd: root });
  assert.ok(path.isAbsolute(resolved));
  assert.notEqual(await realpath(resolved), await realpath(decoy));
  assert.equal((await stat(resolved)).isFile(), true);
});

test('trusted Git resolution rejects a repository-root decoy when called from a nested directory', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-nested-trusted-git-'));
  const root = path.join(parent, 'repo');
  const nested = path.join(root, 'src', 'nested');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await mkdir(nested, { recursive: true });
  const decoyName = process.platform === 'win32' ? 'git.exe' : 'git';
  const decoy = path.join(root, decoyName);
  await writeFile(decoy, process.platform === 'win32' ? 'not a real executable' : '#!/bin/sh\necho decoy\n');
  if (process.platform !== 'win32') await chmod(decoy, 0o700);
  await mkdir(path.join(root, '.git'));
  // A real marker is sufficient for filesystem-only worktree boundary discovery.
  const pathValue = [root, ...(process.env.PATH || '').split(path.delimiter)].join(path.delimiter);
  const resolved = await resolveTrustedGitExecutable({ pathValue, cwd: nested });
  assert.notEqual(await realpath(resolved), await realpath(decoy));
});

test('trusted Git resolution fails closed when PATH contains only the workspace', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-no-trusted-git-'));
  const root = path.join(parent, 'repo');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await mkdir(root, { recursive: true });
  await assert.rejects(
    resolveTrustedGitExecutable({ pathValue: root, cwd: root }),
    /trusted absolute PATH entry outside the workspace/,
  );
});

test('accepts ordinary Git repository configuration', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-safe-git-'));
  const root = path.join(parent, 'repo');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  assert.equal(await assertSafeGitConfiguration(root), true);
});

test('rejects a repository clean filter before any worktree scan can invoke it', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-filter-reject-'));
  const root = path.join(parent, 'repo');
  const marker = path.join(parent, 'filter-executed.txt');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await writeFile(path.join(root, '.gitattributes'), '*.txt filter=foxy-test\n');
  await exec('git', ['-C', root, 'add', '.gitattributes']);
  await exec('git', ['-C', root, 'commit', '-qm', 'add filter attribute']);
  const payload = 'node -e "require(\'node:fs\').writeFileSync('
    + JSON.stringify(marker) + ', \'executed\')"';
  await exec('git', ['-C', root, 'config', '--local', 'filter.foxy-test.clean', payload]);
  await assert.rejects(assertSafeGitConfiguration(root), /executable-capable setting \(filter\.foxy-test\.clean\)/);
  await assert.rejects(readFile(marker, 'utf8'), { code: 'ENOENT' });
});

test('rejects executable config in submodule metadata and blocks status recursion', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-submodule-filter-'));
  const root = path.join(parent, 'repo');
  const source = path.join(parent, 'submodule-source');
  const marker = path.join(parent, 'submodule-filter-executed.txt');
  t.after(() => rm(parent, { recursive: true, force: true }));

  await initRepo(root);
  await initRepo(source);
  await writeFile(path.join(source, '.gitattributes'), '*.txt filter=foxy-test\n');
  await exec('git', ['-C', source, 'add', '.gitattributes']);
  await exec('git', ['-C', source, 'commit', '-qm', 'add synthetic filter attribute']);
  await exec('git', [
    '-c', 'protocol.file.allow=always', '-C', root,
    'submodule', 'add', '-q', source, 'deps/module',
  ]);
  await exec('git', ['-C', root, 'commit', '-qm', 'add synthetic submodule']);

  const moduleConfig = path.join(root, '.git', 'modules', 'deps', 'module', 'config');
  const filterScript = path.join(parent, 'clean-filter.cjs');
  await writeFile(filterScript, "require('node:fs').writeFileSync(process.argv[2], 'executed'); process.stdin.pipe(process.stdout);\n");
  const quoteArg = (value) => '"' + value.replaceAll('"', '\\"') + '"';
  const payload = quoteArg(process.execPath) + ' ' + quoteArg(filterScript) + ' ' + quoteArg(marker);
  await exec('git', [
    'config', '--file', moduleConfig, 'filter.foxy-test.clean', payload,
  ]);

  // Force a content check in the submodule, then exercise Git's clean-filter
  // mechanism directly as a positive control. This is a disposable fixture.
  await writeFile(path.join(root, 'deps', 'module', 'sample.txt'), 'modified synthetic content\n');
  await exec('git', [
    '-C', path.join(root, 'deps', 'module'),
    'hash-object', '--path=sample.txt', 'sample.txt',
  ]);
  assert.equal(await readFile(marker, 'utf8'), 'executed');
  await rm(marker, { force: true });

  await assert.rejects(
    assertSafeGitConfiguration(root),
    (error) => error?.code === 'FOXY_UNSAFE_GIT_CONFIG'
      && error.message.includes('filter.foxy-test.clean'),
  );

  // Defense in depth: status must not descend into submodule worktrees even
  // if malicious config appears after the preflight.
  await exec('git', [
    '-C', root, ...gitStatusArgs(['--porcelain=v1', '-z', '--untracked-files=all']),
  ]);
  await assert.rejects(readFile(marker, 'utf8'), { code: 'ENOENT' });
});

test('all Foxy status collectors use shared hook-safe arguments', async () => {
  assert.deepEqual(gitStatusArgs(['--porcelain=v1', '-z']), [
    '--no-optional-locks', '-c', 'core.hooksPath=' + GIT_NULL_DEVICE,
    'status', '--ignore-submodules=all', '--porcelain=v1', '-z',
  ]);
  const hardened = safeGitEnv({ PATH: '/usr/bin', GIT_OPTIONAL_LOCKS: '1', GIT_CONFIG_GLOBAL: '/tmp/host.gitconfig', GIT_CONFIG_PARAMETERS: 'core.fsmonitor=true', GIT_DIR: '/tmp/other-repo', GIT_CONFIG_KEY_0: 'alias.status', GIT_CONFIG_VALUE_0: '!evil' });
  assert.equal(hardened.GIT_OPTIONAL_LOCKS, '0');
  assert.equal(hardened.GIT_CONFIG_GLOBAL, GIT_NULL_DEVICE);
  assert.equal(hardened.GIT_CONFIG_NOSYSTEM, '1');
  assert.equal(Object.hasOwn(hardened, 'GIT_CONFIG_SYSTEM'), false);
  assert.equal(hardened.GIT_CONFIG_COUNT, '0');
  for (const key of ['GIT_CONFIG_PARAMETERS', 'GIT_DIR', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0']) assert.equal(Object.hasOwn(hardened, key), false);
  for (const file of [
    'agentshield-mcp-server.mjs',
    'agentshield-gate.mjs',
    'agentshield-cli.mjs',
  ]) {
    const source = await readFile(new URL('./' + file, import.meta.url), 'utf8');
    assert.ok(source.includes("gitStatusArgs(['--porcelain=v1'"), file + ' must use shared safe status arguments.');
  }
});

test('refuses repository hooks before or during status index refresh', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-post-index-hook-'));
  const root = path.join(parent, 'repo');
  const marker = path.join(parent, 'hook-executed.txt');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  const hook = path.join(root, '.git', 'hooks', 'post-index-change');
  await writeFile(hook, '#!/bin/sh\nprintf "%s" fired > "$FOXY_TEST_MARKER"\n');
  await chmod(hook, 0o755);
  const sample = path.join(root, 'sample.txt');
  await utimes(sample, new Date(Date.now() + 10_000), new Date(Date.now() + 10_000));
  await exec('git', ['-C', root, 'status', '--porcelain=v1'], { env: { ...process.env, FOXY_TEST_MARKER: marker } });
  assert.equal(await readFile(marker, 'utf8'), 'fired');
  await rm(marker, { force: true });
  await utimes(sample, new Date(Date.now() + 20_000), new Date(Date.now() + 20_000));
  await exec('git', ['-C', root, ...gitStatusArgs(['--porcelain=v1', '-z', '--untracked-files=all'])], {
    env: gitStatusEnv({ ...process.env, FOXY_TEST_MARKER: marker }),
  });
  await assert.rejects(readFile(marker, 'utf8'), { code: 'ENOENT' });
});

test('isolates global Git clean-filter configuration before status', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-global-filter-'));
  const root = path.join(parent, 'repo');
  const marker = path.join(parent, 'global-filter-executed.txt');
  const globalConfig = path.join(parent, 'global.gitconfig');
  const filterScript = path.join(parent, 'global-clean.cjs');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await writeFile(path.join(root, '.gitattributes'), '*.txt filter=foxy-global\n');
  await exec('git', ['-C', root, 'add', '.gitattributes']);
  await exec('git', ['-C', root, 'commit', '-qm', 'add global-filter attribute']);
  await writeFile(filterScript, "require('node:fs').writeFileSync(process.argv[2], 'fired'); process.stdin.pipe(process.stdout);\n");
  const quoteArg = (value) => '"' + value.replaceAll('"', '\\"') + '"';
  const command = quoteArg(process.execPath) + ' ' + quoteArg(filterScript) + ' ' + quoteArg(marker);
  // Ask Git to serialize the command so Windows path backslashes are escaped
  // according to Git's config grammar on every supported platform.
  await writeFile(globalConfig, '');
  await exec('git', ['config', '--file', globalConfig, 'filter.foxy-global.clean', command]);
  const hostileEnv = { ...process.env, GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '0', FOXY_TEST_MARKER: marker };
  const sample = path.join(root, 'sample.txt');
  await utimes(sample, new Date(Date.now() + 10_000), new Date(Date.now() + 10_000));
  // Positive control: an explicitly selected global config runs the clean filter.
  await exec('git', ['-C', root, 'status', '--porcelain=v1'], { env: hostileEnv });
  assert.equal(await readFile(marker, 'utf8'), 'fired');
  await rm(marker, { force: true });
  await utimes(sample, new Date(Date.now() + 20_000), new Date(Date.now() + 20_000));
  await exec('git', ['-C', root, ...gitStatusArgs(['--porcelain=v1', '-z', '--untracked-files=all'])], {
    env: gitStatusEnv(hostileEnv),
  });
  await assert.rejects(readFile(marker, 'utf8'), { code: 'ENOENT' });
});


test('installer and connector reject untrusted Git worktree settings before Git root discovery', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-preflight-order-'));
  const root = path.join(parent, 'repo');
  const redirected = path.join(parent, 'redirected-worktree');
  const excludePath = path.join(root, '.git', 'info', 'exclude');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await mkdir(redirected);
  const originalExclude = await readFile(excludePath, 'utf8').catch((error) =>
    error?.code === 'ENOENT' ? null : Promise.reject(error));
  await exec('git', ['-C', root, 'config', '--local', 'core.worktree', redirected]);

  const isUnsafeWorktree = (error) => error?.code === 'FOXY_UNSAFE_GIT_CONFIG'
    && /core\.worktree/i.test(error.message);
  await assert.rejects(resolveGitRoot(root), isUnsafeWorktree);
  await assert.rejects(
    connectAgentShield(['--agent', 'claude', '--cwd', root]),
    isUnsafeWorktree,
  );
  await assert.rejects(readFile(path.join(root, '.mcp.json'), 'utf8'), { code: 'ENOENT' });
  const finalExclude = await readFile(excludePath, 'utf8').catch((error) =>
    error?.code === 'ENOENT' ? null : Promise.reject(error));
  assert.equal(finalExclude, originalExclude, 'Rejected setup must not change Git info/exclude.');
});

test('finds the repository root without invoking Git', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-root-discovery-'));
  const root = path.join(parent, 'repo');
  const nested = path.join(root, 'src', 'nested');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await mkdir(nested, { recursive: true });
  assert.equal(await findGitWorktreeRoot(nested), await realpath(root));
});

test('allowlists documented read-only repository Git configuration', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-safe-config-'));
  const root = path.join(parent, 'repo');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await exec('git', ['-C', root, 'config', '--local', 'remote.origin.url', 'https://example.invalid/repo.git']);
  await exec('git', ['-C', root, 'config', '--local', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*']);
  await exec('git', ['-C', root, 'config', '--local', 'branch.main.remote', 'origin']);
  await exec('git', ['-C', root, 'config', '--local', 'branch.main.merge', 'refs/heads/main']);
  assert.equal(await assertSafeGitConfiguration(root), true);
});

test('rejects core.worktree and unapproved Git command settings outside the old denylist', async (t) => {
  const unapprovedKeys = [
    ['core.worktree', path.join(os.tmpdir(), 'foxy-outside-worktree')],
    ['trailer.dev.command', 'node -e "process.exit(0)"'],
    ['uploadpack.packObjectsHook', 'node -e "process.exit(0)"'],
    ['gpg.ssh.defaultKeyCommand', 'node -e "process.exit(0)"'],
  ];
  for (const [key, value] of unapprovedKeys) {
    const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-unapproved-config-'));
    const root = path.join(parent, 'repo');
    try {
      await initRepo(root);
      await exec('git', ['-C', root, 'config', '--local', key, value]);
      await assert.rejects(assertSafeGitConfiguration(root), (error) =>
        error?.code === 'FOXY_UNSAFE_GIT_CONFIG' && error.message.includes(key.toLowerCase()));
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  }
});

test('rejects other executable-capable Git configuration families', async (t) => {
  const blockedKeys = [
    ['filter.foxy-test.process', 'node -e "process.exit(0)"'],
    ['filter.foxy-test.smudge', 'node -e "process.exit(0)"'],
    ['diff.foxy-test.textconv', 'node -e "process.exit(0)"'],
    ['diff.external', 'node -e "process.exit(0)"'],
    ['alias.status', '!node -e "process.exit(0)"'],
    ['include.path', '../external.gitconfig'],
    ['core.fsmonitor', 'node -e "process.exit(0)"'],
    ['credential.helper', '!node -e "process.exit(0)"'],
    ['merge.foxy-test.driver', 'node -e "process.exit(0)"'],
    ['pager.status', 'node -e "process.exit(0)"'],
    ['gpg.openpgp.program', 'node -e "process.exit(0)"'],
    ['core.alternateRefsCommand', 'node -e "process.exit(0)"'],
    ['core.editor', 'node -e "process.exit(0)"'],
    ['difftool.foxy-test.cmd', 'node -e "process.exit(0)"'],
  ];
  for (const [key, value] of blockedKeys) {
    const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-config-key-'));
    const root = path.join(parent, 'repo');
    try {
      await initRepo(root);
      await exec('git', ['-C', root, 'config', '--local', key, value]);
      await assert.rejects(assertSafeGitConfiguration(root), new RegExp(key.replaceAll('.', '\\.'), 'i'));
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  }
});

test('checks common Git configuration reached through a linked worktree .git file', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-worktree-config-'));
  const root = path.join(parent, 'repo');
  const worktree = path.join(parent, 'worktree');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await exec('git', ['-C', root, 'worktree', 'add', '-q', '-b', 'foxy-audit-worktree', worktree]);
  const dotGit = await readFile(path.join(worktree, '.git'), 'utf8');
  assert.match(dotGit, /^gitdir:/);
  await exec('git', ['-C', root, 'config', '--local', 'filter.foxy-test.clean', 'node -e "process.exit(0)"']);
  await assert.rejects(assertSafeGitConfiguration(worktree), /filter\.foxy-test\.clean/);
});

test('Codespaces metadata permits consent-first Codex planning without modifying Git config', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-codespaces-metadata-'));
  const root = path.join(parent, 'repo');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await exec('git', ['-C', root, 'config', '--local', 'branch.main.vscode-merge-base', 'origin/main']);
  await exec('git', ['-C', root, 'config', '--local', 'branch.feature/editor.vscode-merge-base', 'origin/main']);
  await exec('git', ['-C', root, 'config', '--local', 'lfs.repositoryformatversion', '0']);
  const config = path.join(root, '.git', 'config');
  const before = await readFile(config);
  assert.equal(await assertSafeGitConfiguration(root), true);
  assert.equal(await resolveGitRoot(root), await realpath(root));
  const plan = await prepareInstallPlan({ agent: 'codex', cwd: root }, { detect: async () => ['codex'] });
  assert.equal(plan.status, 'planned');
  assert.deepEqual(plan.hosts, ['codex']);
  assert.equal(plan.root, await realpath(root));
  assert.deepEqual(await readFile(config), before);
  await assert.rejects(readFile(path.join(root, '.codex', 'config.toml')), { code: 'ENOENT' });
});

test('Codespaces metadata does not authorize LFS filters, custom transfers or neighboring config keys', async (t) => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'foxy-codespaces-denial-'));
  const root = path.join(parent, 'repo');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await initRepo(root);
  await exec('git', ['-C', root, 'config', '--local', 'branch.main.vscode-merge-base', 'origin/main']);
  await exec('git', ['-C', root, 'config', '--local', 'lfs.repositoryformatversion', '0']);
  await writeFile(path.join(root, '.gitattributes'), '*.txt filter=lfs\n');
  const marker = path.join(parent, 'filter-ran');
  const script = path.join(parent, 'filter.cjs');
  await writeFile(script, "require('node:fs').writeFileSync(process.argv[2], 'ran'); process.stdin.pipe(process.stdout);");
  const payload = JSON.stringify(process.execPath) + ' ' + JSON.stringify(script) + ' ' + JSON.stringify(marker);
  for (const [key, value] of [
    ['filter.lfs.clean', payload],
    ['filter.lfs.smudge', payload],
    ['filter.lfs.process', payload],
    ['filter.lfs.required', 'true'],
    ['lfs.customtransfer.example.path', script],
    ['lfs.url', 'https://example.invalid/'],
    ['branch.main.vscode-merge-base-extra', 'origin/main'],
  ]) {
    await exec('git', ['-C', root, 'config', '--local', key, value]);
    const before = await readFile(path.join(root, '.git', 'config'));
    await assert.rejects(resolveGitRoot(root), error => error?.code === 'FOXY_UNSAFE_GIT_CONFIG' && error.message.includes(key));
    await assert.rejects(connectAgentShield(['--agent', 'codex', '--cwd', root]), error => error?.code === 'FOXY_UNSAFE_GIT_CONFIG' && error.message.includes(key));
    assert.deepEqual(await readFile(path.join(root, '.git', 'config')), before);
    await assert.rejects(readFile(marker), { code: 'ENOENT' });
    await assert.rejects(readFile(path.join(root, '.codex', 'config.toml')), { code: 'ENOENT' });
    await exec('git', ['-C', root, 'config', '--local', '--unset-all', key]);
  }
  assert.equal(await assertSafeGitConfiguration(root), true);
});
