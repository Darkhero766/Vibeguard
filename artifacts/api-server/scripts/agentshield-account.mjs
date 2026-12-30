// Host configuration only. No tool parameter may select a destination or a credential.
export function accountClient(env, request = fetch, device = false, keySeed) {
  const token = env.FOXY_ACCESS_TOKEN;
  if (token === undefined && env.FOXY_ACCOUNT_REQUIRED !== '1') return null;
  if (!(device ? /^fd_[a-f0-9]{64}$/ : /^fx_[a-f0-9]{64}$/).test(token || '')) throw new Error('Configure a valid FOXY_ACCESS_TOKEN in the MCP host secret store.');
  return async function account(operation, signal, retryKey, context) {
    if (!['status', 'consume'].includes(operation)) throw new Error('Unknown account operation.');
    const timeout = AbortSignal.timeout(5000);
    const headers = { authorization: 'Bearer ' + token };
    if (operation === 'consume') {
      if (device && context) headers['X-Foxy-Context'] = context;
      // The service sees a per-credential opaque request ID, never a workspace or an agent-supplied string.
      const id = retryKey ? createHmac('sha256', keySeed??token).update(retryKey).digest('hex').slice(0, 32) : null;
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
    if (response.status === 429) {
      const data=await response.json().catch(()=>null);
      const label=({capacity:'VibeSane Capacity',energy:'Foxy Energy',reserved:'Foxy share after your reserve'})[data?.reason];
      const message=typeof label==='string' && Number.isFinite(Date.parse(data?.resets))
        ? label+' limit reached. Resets '+new Date(data.resets).toISOString().slice(0,10)+' UTC. Exact reset '+new Date(data.resets).toISOString()+'.'
        : 'Foxy usage or rate limit reached. Check foxy usage.';
      throw new Error(message+' Local verification, explanations and foxy scan --changed remain available. No overage charge.');
    }
    if (!response.ok) throw new Error('Account service unavailable. Scan admission denied.');
    const data = await response.json().catch(() => null);
    if (!['free', 'pro'].includes(data?.plan) || !Number.isSafeInteger(data.used) || data.used < 0
      || !Number.isSafeInteger(data.limit) || data.limit < 1) throw new Error('Invalid Foxy usage response.');
    return { ...(device?{held:data.held===true}:{}),plan: data.tier==='foxy_pro'?'foxy_pro':data.plan, used: data.used, limit: data.limit,
       ...(Number.isFinite(Date.parse(data.resets))?{resets:new Date(data.resets).toISOString()}:{}),
       remaining: Math.max(0, Math.min(data.limit - data.used,Number.isSafeInteger(data.effective)?data.effective:data.limit)) };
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

async function readCredential() {
  let token;
  try {
    const target = await credentialPath(false);
    const info = await lstat(target);
    if (!info.isFile() || info.size > 8192 ||
        (!windows && (info.uid !== process.getuid() || (info.mode & 0o077) || info.size < 67))) {
      throw Error('Unsafe or corrupted Foxy credential.');
    }
    const stored = await readFile(target);
    token = (windows ? windowsCredential(stored, false) : stored).toString('utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
  if (!token.startsWith('{')) return token;
  return validateSession(JSON.parse(token));
}

function validateSession(data) {
  if (!/^fd_[a-f0-9]{64}$/.test(data?.access) || !/^fr_[a-f0-9]{64}$/.test(data?.refresh)
      || ![data.id,data.owner].every(x=>typeof x==='string' && /^[0-9a-f-]{36}$/.test(x))) throw Error('Invalid session.');
  return {access:data.access, refresh:data.refresh, id:data.id, owner:data.owner,
    seed: typeof data.seed==='string'&&/^[0-9a-f]{64}$/.test(data.seed)?data.seed:randomBytes(32).toString('hex')};
}
const api = 'https://vibeguard-api-zs2y.onrender.com/api/foxy/devices/';
function deviceRequest(route, token, body) {
  return fetch(api+route,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
}
async function retryDevice(route,token,body){
  const first=await deviceRequest(route,token,body).catch(()=>null);
  return !first || first.status>=500 ? deviceRequest(route,token,body) : first;
}
async function locked(target,work) {
  const lock=target+'.lock';
  for(let i=0;;i++){
    try { await writeFile(lock,'',{flag:'wx',mode:0o600});break; }
    catch(e){ if(e.code!=='EEXIST'||i>=55)throw Error('Foxy credential busy. Close competing sessions and retry.');await delay(250); }
  }
  try { return await work(); } finally {await unlink(lock);}
}
export async function connectedAccount(env) {
  if(env.FOXY_ACCESS_TOKEN!==undefined)return accountClient(env);
  const initial=await readCredential();
  if(!initial)return accountClient(env);
  if(typeof initial==='string')return accountClient({FOXY_ACCESS_TOKEN:initial});
  const read=async()=>{
    const s=await readCredential();
    if(s?.id!==initial.id || s?.owner!==initial.owner)throw Error('Device changed. Restart MCP.');
    return s;
  };
  async function invoke(op,signal,key,context){
    const s=await read();
    const send=(u)=>accountClient({FOXY_ACCESS_TOKEN:u.access},fetch,true,initial.seed)(op,signal,key,context);
    try {return await send(s);} catch(e){
      if(!e.message.includes('expired or revoked'))throw e;
    }
    const target=await credentialPath(false);
    const next=await locked(target,async()=>{
      const current=await read();
      if(current.access!==s.access)return current;
      const retry=createHmac('sha256',initial.seed).update('rotate/'+s.refresh).digest('hex');
      const result=await retryDevice('refresh',s.refresh,{retry});
      if(!result.ok)throw Error('Device expired or revoked. Run foxy logout and foxy login.');
      const rotated=validateSession(await result.json());
      if(rotated.id!==initial.id||rotated.owner!==initial.owner)throw Error('Device identity changed.');
      rotated.seed=initial.seed;
      await storeCredential(target,JSON.stringify(rotated));
      return rotated;
    });
    return send(next);
  }
  async function settle(route,body){
    let response=await retryDevice(route,(await read()).access,body);
    if(response.status===401){
      await invoke('status');
      response=await retryDevice(route,(await read()).access,body);
    }
    return response;
  }
  invoke.scope=createHmac('sha256',initial.seed).update('jobs/'+initial.owner+'/'+initial.id).digest('hex');
  // Only an opaque job ID lives on disk. The receipt requires the original
  // device seed, survives refresh rotation and cannot migrate across logins.
  const prefix='pending-'+invoke.scope+'-';
  const jobPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  const pendingFile=async id=>{
    if(!jobPattern.test(id))throw Error('Invalid queue identifier');
    return path.join(path.dirname(await credentialPath(false)),prefix+id);
  };
  const receiptFor=id=>createHmac('sha256',initial.seed).update(prefix+id).digest('hex');
  invoke.prepareJob=async id=>{
    await writeFile(await pendingFile(id),'',{flag:'wx',mode:0o600});
    return receiptFor(id);
  };
  invoke.ackJob=async id=>{
    try{await unlink(await pendingFile(id));}catch(e){if(e.code!=='ENOENT')throw e;}
  };
  invoke.pendingJobs=async()=>{
    const pending=[];
    for(const name of await readdir(path.dirname(await credentialPath(false)))){
      if(!name.startsWith(prefix))continue;
      const id=name.slice(prefix.length);
      if(!jobPattern.test(id))continue;
      try{
        const file=await lstat(await pendingFile(id));
        if(!file.isFile()||file.size!==0)continue;
        // Holds expire at ten minutes. Never settle an unknown job as success.
        if(Date.now()-file.mtimeMs>12*60000)await invoke.ackJob(id);
        else pending.push([id,receiptFor(id)]);
      }catch(e){if(e.code!=='ENOENT')throw e;}
    }
    return pending;
  };
  invoke.owner=initial.owner;
  invoke.accountHint=initial.owner.slice(0,8);
  invoke.resume=async(id,root,record)=>{
    const session=await read();
    return passFile(session,id,root,record);
  };
  invoke.finish=async(context,outcome)=>{
    const response=await settle('finish',{context,outcome});
    if(!response.ok)throw Error('Cannot confirm reservation.');
    const data=await response.json();
    return data.state===(outcome==='failed'?'released':'spent');
  };
  invoke.recheck=async(context,fingerprint)=>{
    const revision=createHmac('sha256',context).update(fingerprint).digest('hex');
    const response=await settle('verification',{context,revision});
    if(!response.ok)return 'unavailable';
    const {outcome}=await response.json();
    return ['included','duplicate','ineligible'].includes(outcome)?outcome:'unavailable';
  };
  return invoke;
}

export async function loginCommand(command, manual = false, headless=false) {
  if (command === 'logout') {
    const stored=await readCredential();
    if(stored) {
      const target=await credentialPath(false);
      await locked(target,async()=>{
        const current=await readCredential();
        if(typeof current==='object'&&current){
          if(current.id!==stored.id)throw Error();
          const r=await deviceRequest('logout',current.refresh);
          if(r.status!==204&&r.status!==401)throw Error();
        }else if(stored!==current)throw Error();
        await unlink(target);
      });
    }
    console.log('Local key removed. Restart MCP. Remove any host key separately and revoke manual keys in Settings.');
    return 0;
  }
  if ((!process.stdin.isTTY || !process.stderr.isTTY) && !headless) {
    console.error('Use an interactive terminal, foxy login --no-browser or set FOXY_ACCESS_TOKEN in your host secret store.');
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
  if(await readCredential()){console.error('Already connected. Run foxy logout before switching accounts.');return 1;}
  if (!manual) return browserLogin(target,headless);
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

async function storeCredential(target, token) {
  const temporary = target + '.' + randomUUID();
  try {
    await writeFile(temporary, windows ? windowsCredential(token, true) : token, { flag: 'wx', mode: 0o600 });
    await rename(temporary, target);
  } finally { await unlink(temporary).catch(() => {}); }
}
async function saveLogin(target,token,usage) {
  await locked(target,async()=>{
    if(await readCredential()) throw Error('Already connected.');
    await storeCredential(target,token);
  });
  console.log('Connected: ' + usage.plan + ', ' + usage.remaining + ' remaining. Restart MCP.');
  return 0;
}

async function browserLogin(target,headless) {
  const verifier=randomBytes(32).toString('hex');
  const challenge=createHash('sha256').update(verifier).digest('hex');
  const platform=['linux','android','darwin','win32'].includes(process.platform)?process.platform:'other';
  const token = 'fx_' + randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');
  const response = await fetch('https://vibeguard-api-zs2y.onrender.com/api/foxy/pair', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hash, protocol:2, challenge, platform }),
  });
  if (!response.ok) throw Error();
  const { code,protocol } = await response.json();
  if (typeof code !== 'string' || !/^[a-f0-9]{12}$/.test(code)) throw Error();
  const url = 'https://vibesane.app/settings#foxy-account';
  console.error('Sign in and enter this code within five minutes at ' + url);
  console.error('Pairing code: ' + code.toUpperCase());
  console.error((protocol===2?'Connect this '+platform+' device only. Session stored using ':'Approval replaces your old key. New key stored using ') + storageHint + '.');
  if (!headless && !process.env.CODESPACES && !process.env.SSH_CONNECTION) {
    const opener = windows ? path.join(process.env.SystemRoot, 'explorer.exe')
      : process.platform === 'darwin' ? '/usr/bin/open'
      : process.platform === 'android' ? '/data/data/com.termux/files/usr/bin/termux-open-url'
      : '/usr/bin/xdg-open';
    const browser = spawn(opener, [url], { stdio: 'ignore', windowsHide: true });
    browser.on('error', () => console.error('Open the link above on your phone or computer.'));
    browser.unref();
  }
  const retry=randomBytes(32).toString('hex');
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    await delay(6000);
    if(protocol===2){
      const r=await deviceRequest('exchange',null,{verifier,retry}).catch(()=>null);
      if(!r||r.status===401||r.status===429||r.status>=500)continue;
      if(!r.ok)throw Error();
      const session=validateSession(await r.json());
      try {
        const usage=await accountClient({FOXY_ACCESS_TOKEN:session.access},fetch,true)('status');
        return await saveLogin(target,JSON.stringify(session),usage);
      }catch(e){
        await deviceRequest('logout',session.refresh).catch(()=>{});
        throw e;
      }
    }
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

// Encrypted local baseline for the same signed-in device. Never posted to the API.
// Original pass expiry and scan provenance still apply on every restore.
import { createCipheriv, createDecipheriv } from 'node:crypto';
import { readdir } from 'node:fs/promises';
async function passFile(session,id,root,record){
  if(!/^[a-f0-9-]{36}$/.test(id))return null;
  const dir=path.dirname(await credentialPath(false));
  const target=path.join(dir,'pass-'+id);
  const key=createHmac('sha256',session.seed).update(JSON.stringify(['pass-v1',session.owner,session.id,root,id])).digest();
  if(!record){
    const st=await lstat(target);
    if(!st.isFile()||st.size>524288||st.size<29)return null;
    const data=await readFile(target);
    const decoder=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
    decoder.setAuthTag(data.subarray(12,28));
    const value=JSON.parse(Buffer.concat([decoder.update(data.subarray(28)),decoder.final()]).toString());
    if(value.baseline.workspace!==root||value.baseline.scanId!==id||value.pass.expires<=Date.now())return null;
    return value;
  }
  const entries=(await readdir(dir)).filter(f=>/^pass-[a-f0-9-]{36}$/.test(f));
  let active=0;
  for(const name of entries){
    const file=path.join(dir,name);
    const st=await lstat(file).catch(()=>null);
    if(!st?.isFile())continue;
    if(st.mtimeMs<Date.now()-1800000)await unlink(file).catch(()=>{});
    else active++;
  }
  if(active>=64)return false;
  const iv=randomBytes(12);
  const encoder=createCipheriv('aes-256-gcm',key,iv);
  const data=Buffer.concat([encoder.update(JSON.stringify(record)),encoder.final()]);
  if(data.length>524260)return false;
  await writeFile(target,Buffer.concat([iv,encoder.getAuthTag(),data]),{mode:0o600,flag:'wx'});
  return true;
}
