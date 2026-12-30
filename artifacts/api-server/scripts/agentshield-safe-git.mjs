// Refuse Git repositories whose local configuration can execute external programs.
// Git status/diff can invoke clean filters and text-conversion drivers selected by repository data.
// This check is deliberately conservative and runs before Foxy asks Git to inspect a worktree.
import path from 'node:path';
import os from 'node:os';
import { constants } from 'node:fs';
import { access, open, lstat, stat, mkdtemp, opendir, realpath, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const MAX_CONFIG_BYTES = 256_000;
const MAX_GIT_POINTER_BYTES = 4096;
const MAX_TOTAL_CONFIG_BYTES = 4 * 1024 * 1024;
const MAX_CONFIG_FILES = 1028;
const MAX_SUBMODULE_METADATA_DIRS = 512;
const MAX_SUBMODULE_NAMESPACE_ENTRIES = 4096;
const MAX_SUBMODULE_METADATA_DEPTH = 16;

// Git for Windows expects the device spelling NUL; Node's os.devNull uses
// \\.\\NUL, which Git's config-file reader rejects on supported Windows builds.
export const GIT_NULL_DEVICE = process.platform === 'win32' ? 'NUL' : '/dev/null';

function isWithinPath(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".."
    && !relative.startsWith(".." + path.sep));
}

export async function resolveTrustedGitExecutable({
  pathValue = process.env.PATH || "",
  cwd = process.cwd(),
} = {}) {
  const canonicalCwd = await realpath(path.resolve(cwd)).catch(() => path.resolve(cwd));
  let workingRoot = canonicalCwd;
  try {
    // Resolve the actual worktree boundary before trusting PATH. Checking only
    // the caller's current subdirectory leaves repository-root decoys trusted.
    workingRoot = await findGitWorktreeRoot(canonicalCwd);
  } catch (error) {
    if (error?.message !== 'Foxy could not locate a Git worktree from the requested directory.') {
      throw error;
    }
  }
  const seen = new Set();
  const executableName = process.platform === "win32" ? "git.exe" : "git";
  for (const entry of String(pathValue).split(path.delimiter)) {
    // Relative/empty PATH entries resolve against cwd and are not trusted.
    if (!entry || !path.isAbsolute(entry)) continue;
    const directory = await realpath(entry).catch(() => null);
    if (!directory || seen.has(directory)) continue;
    seen.add(directory);
    if (isWithinPath(workingRoot, directory)) continue;
    const candidate = await realpath(path.join(directory, executableName)).catch(() => null);
    if (!candidate || isWithinPath(workingRoot, candidate)) continue;
    try {
      const info = await stat(candidate);
      if (!info.isFile()) continue;
      if (process.platform !== "win32") await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error("Foxy could not resolve Git from a trusted absolute PATH entry outside the workspace; refusing to launch a workspace-provided Git executable.");
}

export async function execTrustedGit(args, options = {}) {
  const executable = await resolveTrustedGitExecutable({
    pathValue: options.env?.PATH ?? process.env.PATH ?? "",
    cwd: options.cwd ?? process.cwd(),
  });
  return exec(executable, args, options);
}

function executableConfigKey(key) {
  const normalized = String(key).toLowerCase();
  return normalized.startsWith('filter.')
    || normalized.startsWith('include.')
    || normalized.startsWith('includeif.')
    || normalized.startsWith('alias.')
    || normalized.startsWith('pager.')
    || normalized === 'diff.external'
    || /^diff\..+\.(?:command|textconv)$/.test(normalized)
    || /^gpg(?:\..+)?\.program$/.test(normalized)
    || /^difftool\..+\.(?:cmd|path)$/.test(normalized)
    || /^mergetool\..+\.(?:cmd|path)$/.test(normalized)
    || [
      'core.alternaterefscommand',
      'core.askpass',
      'core.editor',
      'core.fsmonitor',
      'core.hookspath',
      'core.pager',
      'core.sshcommand',
      'interactive.difffilter',
      'sequence.editor',
    ].includes(normalized)
    || /^credential(?:\..+)?\.helper$/.test(normalized)
    || /^merge\..+\.driver$/.test(normalized)
    || /^remote\..+\.(?:uploadpack|receivepack|vcs)$/.test(normalized)
    || /^submodule\..+\.update$/.test(normalized);
}

async function readRegularFile(file, maxBytes, { optional = false } = {}) {
  let before;
  try {
    before = await lstat(file);
  } catch (error) {
    if (optional && error?.code === 'ENOENT') return null;
    throw error;
  }
  if (!before.isFile() || before.isSymbolicLink() || before.size > maxBytes) {
    throw new Error('Foxy refused an unsafe or oversized Git metadata file.');
  }
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino
      || opened.size !== before.size || opened.size > maxBytes) {
      throw new Error('Git metadata changed while Foxy was opening it.');
    }
    const content = await handle.readFile('utf8');
    const after = await handle.stat();
    if (after.dev !== opened.dev || after.ino !== opened.ino
      || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs
      || after.ctimeMs !== opened.ctimeMs || Buffer.byteLength(content, 'utf8') !== opened.size) {
      throw new Error('Git metadata changed while Foxy was reading it.');
    }
    return content;
  } finally {
    await handle.close();
  }
}

async function resolveGitDirectory(root) {
  const markerPath = path.join(root, '.git');
  const marker = await lstat(markerPath).catch((error) => {
    if (error?.code === 'ENOENT') throw new Error('Foxy could not locate the repository Git metadata.');
    throw error;
  });
  if (marker.isSymbolicLink()) {
    throw new Error('Foxy refuses a symlinked .git entry because repository configuration cannot be pinned safely.');
  }
  if (marker.isDirectory()) return realpath(markerPath);
  if (!marker.isFile()) throw new Error('Foxy found an unsupported .git entry.');

  const pointer = await readRegularFile(markerPath, MAX_GIT_POINTER_BYTES);
  const match = /^gitdir:\s*(.+?)\s*\r?\n?$/i.exec(pointer || '');
  if (!match || !match[1] || match[1].includes('\n') || match[1].includes('\r')) {
    throw new Error('Foxy found an invalid Git worktree metadata pointer.');
  }
  const target = await realpath(path.resolve(root, match[1]));
  const info = await lstat(target);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error('Foxy found an unsafe Git worktree metadata directory.');
  }
  return target;
}

async function gitMetadataDirectories(gitDirectory) {
  const directories = [gitDirectory];
  const commonPath = path.join(gitDirectory, 'commondir');
  const commonText = await readRegularFile(commonPath, MAX_GIT_POINTER_BYTES, { optional: true });
  if (commonText !== null) {
    const relative = commonText.trim();
    if (!relative || relative.includes('\n') || relative.includes('\r')) {
      throw new Error('Foxy found an invalid Git common-directory pointer.');
    }
    const commonDirectory = await realpath(path.resolve(gitDirectory, relative));
    const info = await lstat(commonDirectory);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error('Foxy found an unsafe Git common metadata directory.');
    }
    if (!directories.includes(commonDirectory)) directories.push(commonDirectory);
  }
  return directories;
}

function pathIsWithin(parent, candidate) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === '' || (!path.isAbsolute(relative)
    && relative !== '..' && !relative.startsWith('..' + path.sep));
}

async function optionalLstat(file) {
  try {
    return await lstat(file);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

// Walk only Git's submodule metadata tree. Slash-separated names create
// namespace directories (modules/deps/module/config); nested submodules live
// in a discovered module's own modules/ directory.
async function submoduleConfigFiles(commonDirectory) {
  const files = [];
  let metadataDirectories = 0;
  let namespaceEntries = 0;

  async function visit(directory, depth) {
    if (depth > MAX_SUBMODULE_METADATA_DEPTH) {
      throw new Error('Foxy refused Git metadata with excessive submodule nesting.');
    }
    const info = await optionalLstat(directory);
    if (!info) return;
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error('Foxy refused an unsafe submodule Git metadata directory.');
    }
    const resolved = await realpath(directory);
    if (!pathIsWithin(commonDirectory, resolved)) {
      throw new Error('Foxy refused submodule metadata outside the common Git directory.');
    }

    const headInfo = await optionalLstat(path.join(directory, 'HEAD'));
    if (headInfo && (headInfo.isSymbolicLink() || !headInfo.isFile())) {
      throw new Error('Foxy refused an unsafe submodule HEAD metadata entry.');
    }
    const configInfo = await optionalLstat(path.join(directory, 'config'));
    const worktreeConfigInfo = await optionalLstat(path.join(directory, 'config.worktree'));

    if (headInfo || configInfo || worktreeConfigInfo) {
      metadataDirectories += 1;
      if (metadataDirectories > MAX_SUBMODULE_METADATA_DIRS) {
        throw new Error('Foxy refused Git metadata with too many submodules.');
      }
      files.push(path.join(directory, 'config'), path.join(directory, 'config.worktree'));
      if (files.length > MAX_CONFIG_FILES) {
        throw new Error('Foxy refused Git metadata with too many configuration files.');
      }
      await visit(path.join(directory, 'modules'), depth + 1);
      return;
    }

    const dir = await opendir(directory);
    try {
      for await (const entry of dir) {
        namespaceEntries += 1;
        if (namespaceEntries > MAX_SUBMODULE_NAMESPACE_ENTRIES) {
          throw new Error('Foxy refused Git metadata with too many submodule namespace entries.');
        }
        const child = path.join(directory, entry.name);
        const childInfo = await lstat(child);
        if (childInfo.isSymbolicLink()) {
          throw new Error('Foxy refused a symlink inside submodule Git metadata.');
        }
        if (childInfo.isDirectory()) await visit(child, depth + 1);
      }
    } finally {
      await dir.close().catch(() => {});
    }
  }

  await visit(path.join(commonDirectory, 'modules'), 0);
  return files;
}

export function gitStatusArgs(extraArgs = []) {
  if (!Array.isArray(extraArgs) || extraArgs.some((value) => typeof value !== 'string')) {
    throw new TypeError('Git status arguments must be an array of strings.');
  }
  // Git global options precede the status subcommand. os.devNull is POSIX /dev/null
  // and the native null device on Windows, disabling every repository hook.
  return ['--no-optional-locks', '-c', 'core.hooksPath=' + GIT_NULL_DEVICE,
    'status', '--ignore-submodules=all', ...extraArgs];
}

export function safeGitEnv(baseEnv = process.env) {
  const env = { ...baseEnv };
  const ignoredGitEnv = new Set([
    'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_SYSTEM', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR',
    'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_NAMESPACE',
    'GIT_REPLACE_REF_BASE', 'GIT_SHALLOW_FILE', 'GIT_GRAFT_FILE',
  ]);
  for (const key of Object.keys(env)) {
    const upper = key.toUpperCase();
    if (ignoredGitEnv.has(upper) || /^GIT_CONFIG_(?:KEY|VALUE)_\d+$/.test(upper)) delete env[key];
  }
  return {
    ...env,
    GIT_OPTIONAL_LOCKS: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: GIT_NULL_DEVICE,
    GIT_CONFIG_COUNT: '0',
    GIT_ATTR_NOSYSTEM: '1',
  };
}

export function gitStatusEnv(baseEnv = process.env) {
  return safeGitEnv(baseEnv);
}

// Discover the nearest repository marker using filesystem operations only.
// Call before Git commands so untrusted core.worktree cannot redirect root discovery.
export async function findGitWorktreeRoot(startDirectory) {
  let current = await realpath(startDirectory);
  while (true) {
    const markerPath = path.join(current, '.git');
    try {
      const marker = await lstat(markerPath);
      if (marker.isSymbolicLink() || (!marker.isDirectory() && !marker.isFile())) {
        throw new Error('Foxy refused an unsafe Git worktree marker.');
      }
      return current;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error('Foxy could not locate a Git worktree from the requested directory.');
}

function approvedGitConfigKey(key) {
  const normalized = String(key).toLowerCase();
  const safeCoreKeys = new Set([
    'core.repositoryformatversion', 'core.filemode', 'core.bare',
    'core.logallrefupdates', 'core.ignorecase', 'core.symlinks',
    'core.precomposeunicode', 'core.autocrlf', 'core.safecrlf',
    'core.eol', 'core.quotepath', 'core.hidedotfiles',
    'core.longpaths', 'core.protectntfs', 'core.protecthfs',
  ]);
  return safeCoreKeys.has(normalized)
    || ['extensions.objectformat', 'extensions.refstorage', 'extensions.worktreeconfig'].includes(normalized)
    || ['user.name', 'user.email'].includes(normalized)
    || /^remote\.[^.]+\.(?:url|fetch|tagopt|prune|prunetags)$/.test(normalized)
    // VS Code records a branch's merge-base ref here; Git status does not
    // interpret it as a command. LFS's repository format marker is metadata,
    // not an authorization to invoke git-lfs. Never allow the filter.* family
    // or the rest of lfs.* (custom transfers and endpoints remain unapproved).
    || normalized === 'lfs.repositoryformatversion'
    || /^branch\..+\.(?:remote|merge|pushremote|rebase|mergeoptions|description|vscode-merge-base)$/.test(normalized)
    || /^submodule\..+\.(?:url|active|branch|ignore)$/.test(normalized);
}

async function keysFromConfigSnapshot(content, workspaceRoot = process.cwd()) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'vibesane-foxy-git-config-'));
  const file = path.join(directory, 'config');
  try {
    await writeFile(file, content, { flag: 'wx', mode: 0o600 });
    // --file + --no-includes parses only the pinned snapshot; it does not load
    // repository/global includes or execute configured filter/driver commands.
    const env = {
      PATH: process.env.PATH || '',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_COUNT: '0',
      GIT_TERMINAL_PROMPT: '0',
      ...(process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}),
      ...(process.env.WINDIR ? { WINDIR: process.env.WINDIR } : {}),
    };
    const { stdout } = await execTrustedGit([
      'config', '--file', file, '--no-includes', '--name-only', '--null', '--list',
    ], { timeout: 5000, maxBuffer: 128_000, windowsHide: true, env, cwd: workspaceRoot });
    return stdout.split('\0').filter(Boolean).map((key) => key.toLowerCase());
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function assertSafeGitConfiguration(worktreeRoot) {
  const root = await realpath(worktreeRoot);
  const gitDirectory = await resolveGitDirectory(root);
  const metadataDirectories = await gitMetadataDirectories(gitDirectory);
  const configFiles = new Set();
  for (const directory of metadataDirectories) {
    configFiles.add(path.join(directory, 'config'));
    // Inspect worktree-specific config even when extensions.worktreeConfig is
    // currently disabled, so enabling it cannot expose an unchecked config.
    configFiles.add(path.join(directory, 'config.worktree'));
    for (const file of await submoduleConfigFiles(directory)) configFiles.add(file);
  }
  if (configFiles.size > MAX_CONFIG_FILES) {
    throw new Error('Foxy refused Git metadata with too many configuration files.');
  }

  let totalConfigBytes = 0;
  for (const configFile of configFiles) {
    const content = await readRegularFile(configFile, MAX_CONFIG_BYTES, { optional: true });
    if (content === null) continue;
    totalConfigBytes += Buffer.byteLength(content, 'utf8');
    if (totalConfigBytes > MAX_TOTAL_CONFIG_BYTES) {
      throw new Error('Foxy refused Git metadata exceeding the total configuration size limit.');
    }
    const keys = await keysFromConfigSnapshot(content, root);
    const blocked = keys.find(executableConfigKey);
    if (blocked) {
      const error = new Error(
        'Foxy refused to inspect this repository because its Git configuration contains an executable-capable setting ('
        + blocked + '). Remove that setting or use a clean checkout before scanning or installing Foxy.',
      );
      error.code = 'FOXY_UNSAFE_GIT_CONFIG';
      throw error;
    }
    const unapproved = keys.find((key) => !approvedGitConfigKey(key));
    if (unapproved) {
      const error = new Error(
        'Foxy refused to inspect this repository because its Git configuration contains an unapproved setting ('
        + unapproved + '). Remove it or use a clean checkout; only documented read-only Git settings are accepted.',
      );
      error.code = 'FOXY_UNSAFE_GIT_CONFIG';
      throw error;
    }
  }
  return true;
}
