// Host configuration only. No tool parameter may select a destination or a credential.
export function accountClient(env, request = fetch) {
  const token = env.FOXY_ACCESS_TOKEN;
  if (token === undefined && env.FOXY_ACCOUNT_REQUIRED !== '1') return null;
  if (!/^fx_[a-f0-9]{64}$/.test(token || '')) throw new Error('Configure a valid FOXY_ACCESS_TOKEN in the MCP host secret store.');
  return async function account(operation, signal, retryKey) {
    if (!['status', 'consume'].includes(operation)) throw new Error('Unknown account operation.');
    const timeout = AbortSignal.timeout(5000);
    const headers = { authorization: 'Bearer ' + token };
    if (operation === 'consume') {
      // The service sees a per-credential opaque request ID, never a workspace or an agent-supplied string.
      const id = retryKey ? createHmac('sha256', token).update(retryKey).digest('hex').slice(0, 32) : null;
      headers['Idempotency-Key'] = id
        ? [id.slice(0,8), id.slice(8,12), id.slice(12,16), id.slice(16,20), id.slice(20)].join('-')
        : randomUUID();
    }
    let response;
    try {
      response = await request('https://vibeguard-api-zs2y.onrender.com/api/foxy/' + operation, {
        method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
        headers,
      });
    } catch {
      throw new Error('Foxy account unavailable. Check connectivity before retrying.');
    }
    if (response.status === 401) throw new Error('Foxy key expired or revoked. Reconnect the account.');
    if (response.status === 409) throw new Error('Request already admitted. Use scan_status with the original job ID.');
    if (response.status === 429) throw new Error('Foxy usage or rate limit reached. Check account status.');
    if (!response.ok) throw new Error('Account service unavailable. Scan admission denied.');
    const data = await response.json().catch(() => null);
    if (!['free', 'pro'].includes(data?.plan) || !Number.isSafeInteger(data.used) || data.used < 0
      || !Number.isSafeInteger(data.limit) || data.limit < 1) throw new Error('Invalid Foxy usage response.');
    return { plan: data.plan, used: data.used, limit: data.limit, remaining: Math.max(0, data.limit - data.used) };
  };
}

import { homedir } from 'node:os';
import path from 'node:path';
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

const windows = process.platform === 'win32';
const storageHint = windows ? 'Windows user encryption (DPAPI)' : '~/.foxy/access-token (0600)';

// PowerShell receives only a fixed program. Credential bytes travel through anonymous pipes.
function windowsCredential(value, protect) {
  const root = process.env.SystemRoot;
  if (!root || !path.isAbsolute(root)) throw Error('Windows system folder unavailable.');
  const executable = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const program = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Security",
    "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$data = [Security.Cryptography.ProtectedData]::" + (protect ? 'Protect' : 'Unprotect') +
      "($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Out.Write([Convert]::ToBase64String($data))",
  ].join('; ');
  const result = spawnSync(executable, ['-NoProfile', '-NonInteractive', '-Command', program], {
    input: Buffer.from(value).toString('base64'), windowsHide: true, cwd: root,
    timeout: 10000, maxBuffer: 16384, encoding: 'utf8',
  });
  if (result.status !== 0 || !result.stdout) throw Error('Windows credential protection unavailable.');
  return Buffer.from(result.stdout, 'base64');
}

async function credentialPath(create) {
  const dir = path.join(homedir(), '.foxy');
  if (create) await mkdir(dir, { recursive: true, mode: 0o700 });
  const info = await lstat(dir);
  if (!info.isDirectory() || (!windows && (info.uid !== process.getuid() || (info.mode & 0o077)))) {
    throw Error('A private Foxy directory is required.');
  }
  return path.join(dir, windows ? 'access-token.dpapi' : 'access-token');
}

export async function connectedAccount(env) {
  if (env.FOXY_ACCESS_TOKEN !== undefined) return accountClient(env);
  let token;
  try {
    const target = await credentialPath(false);
    const info = await lstat(target);
    if (!info.isFile() || info.size > 8192 ||
        (!windows && (info.uid !== process.getuid() || (info.mode & 0o077) || info.size !== 67))) {
      throw Error('Unsafe or corrupted Foxy credential.');
    }
    const stored = await readFile(target);
    token = (windows ? windowsCredential(stored, false) : stored).toString('utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return accountClient(env);
  }
  return accountClient({ FOXY_ACCESS_TOKEN: token });
}

export async function loginCommand(command, manual = false) {
  if (command === 'logout') {
    try { await unlink(await credentialPath(false)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    console.log('Local key removed. Restart MCP. Remove any host key separately and revoke in VibeSane Settings.');
    return 0;
  }
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    console.error('Use an interactive terminal or set FOXY_ACCESS_TOKEN in your host secret store.');
    return 1;
  }
  if (process.env.FOXY_ACCESS_TOKEN !== undefined) {
    console.error('A host key takes precedence. Remove FOXY_ACCESS_TOKEN before local login.');
    return 1;
  }
  const target = await credentialPath(true);
  // Fail before approval if the host cannot protect or write the new key.
  if (windows) {
    const probe = randomBytes(32);
    if (!windowsCredential(windowsCredential(probe, true), false).equals(probe)) return 1;
  }
  const probePath = target + '.' + randomUUID();
  await writeFile(probePath, '', { flag: 'wx', mode: 0o600 });
  await unlink(probePath);
  if (!manual) return browserLogin(target);
  console.error('https://vibesane.app/settings#foxy-account');
  console.error('Stores a 30-day key using ' + storageHint + '. Connected scans report usage.');
  process.stderr.write('Paste Foxy key (hidden) or press Enter to cancel: ');
  const output = new Writable({ write(chunk, encoding, done) { done(); } });
  const prompt = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  let token;
  try { token = (await prompt.question('')).trim(); }
  finally { prompt.close(); process.stderr.write('\n'); }
  if (!token) return 1;
  const account = accountClient({ FOXY_ACCESS_TOKEN: token });
  const usage = await account('status');
  return saveLogin(target, token, usage);
}

async function saveLogin(target, token, usage) {
  const temporary = target + '.' + randomUUID();
  try {
    await writeFile(temporary, windows ? windowsCredential(token, true) : token, { flag: 'wx', mode: 0o600 });
    await rename(temporary, target);
  } finally { await unlink(temporary).catch(() => {}); }
  console.log('Connected: ' + usage.plan + ', ' + usage.remaining + ' remaining. Restart MCP.');
  return 0;
}

async function browserLogin(target) {
  const token = 'fx_' + randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');
  const response = await fetch('https://vibeguard-api-zs2y.onrender.com/api/foxy/pair', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hash }),
  });
  if (!response.ok) throw Error();
  const { code } = await response.json();
  if (typeof code !== 'string' || !/^[a-f0-9]{12}$/.test(code)) throw Error();
  const url = 'https://vibesane.app/settings#foxy-account';
  console.error('Sign in and enter this code within five minutes at ' + url);
  console.error('Pairing code: ' + code.toUpperCase());
  console.error('Approval replaces your old key. New key stored using ' + storageHint + '.');
  if (!process.env.CODESPACES && !process.env.SSH_CONNECTION) {
    const opener = windows ? path.join(process.env.SystemRoot, 'explorer.exe')
      : process.platform === 'darwin' ? '/usr/bin/open'
      : process.platform === 'android' ? '/data/data/com.termux/files/usr/bin/termux-open-url'
      : '/usr/bin/xdg-open';
    const browser = spawn(opener, [url], { stdio: 'ignore', windowsHide: true });
    browser.on('error', () => console.error('Open the link above on your phone or computer.'));
    browser.unref();
  }
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    await delay(6000);
    const status = await fetch('https://vibeguard-api-zs2y.onrender.com/api/foxy/status', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { authorization: 'Bearer ' + token },
    }).catch(() => null);
    if (!status || status.status === 401) continue;
    if (status.status === 429 || status.status >= 500) continue;
    if (!status.ok) throw Error();
    const usage = await accountClient({ FOXY_ACCESS_TOKEN: token }, async () => status)('status');
    return saveLogin(target, token, usage);
  }
  console.error('Pairing expired. Run foxy login again.');
  return 1;
}
