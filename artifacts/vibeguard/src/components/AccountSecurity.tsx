import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { apiUrl } from '@/lib/api';

const button = 'border-2 border-[#242522] bg-[#fffdf7] px-3 py-2 text-xs font-bold text-[#171916] shadow-[3px_3px_0_#242522] disabled:opacity-50';
type Factor = { id: string; friendly_name?: string };

export function AccountSecurity() {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [verified, setVerified] = useState(false);
  const [pending, setPending] = useState<{id:string; secret:string} | null>(null);
  const [factor, setFactor] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function read() {
    const list = await supabase.auth.mfa.listFactors();
    const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (list.error || level.error) throw new Error();
    setFactors(list.data.totp);
    setFactor(list.data.totp[0]?.id ?? '');
    setVerified(level.data.currentLevel === 'aal2');
  }

  async function run(fn:()=>Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await fn(); }
    catch { setMessage('Could not complete this action. Check your connection and authenticator clock, then retry.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void run(read); }, []);

  async function enroll() {
    const result = await supabase.auth.mfa.enroll({ factorType:'totp', friendlyName:'VibeSane ' + new Date().toISOString() });
    if (result.error) throw result.error;
    setPending({ id: result.data.id, secret: result.data.totp.secret });
    setCode('');
  }
  async function verify() {
    const result = await supabase.auth.mfa.challengeAndVerify({factorId:pending?.id ?? factor, code});
    setCode('');
    if (result.error) throw result.error;
    setPending(null);
    await read();
    setMessage('Verified for this session.');
  }
  async function cancel() {
    if (!pending) return;
    const result = await supabase.auth.mfa.unenroll({factorId:pending.id});
    setPending(null);
    setCode('');
    if (result.error) throw result.error;
    await read();
  }
  async function signOutOthers() {
    if (!window.confirm('Sign out on other devices? This browser stays signed in.')) return;
    const result = await supabase.auth.signOut({scope:'others'});
    if (result.error) throw result.error;
    setMessage('Other sessions can no longer refresh. Existing access tokens remain valid until they expire.');
  }

  return <section id="security" className="scroll-mt-32 space-y-3 border-t border-black/10 p-5 text-sm text-[#171916]">
    <h3 className="font-bold">Authenticator verification</h3>
    <p className="text-xs leading-5">Use an authenticator app to verify sensitive admin actions. Keep a secure backup before enrolling.</p>
    {factors === null && <button className={button} disabled={busy} onClick={()=>void run(read)}>{busy?'Checking…':'Retry'}</button>}
    {factors && !pending && (verified || !factors.length) &&
      <div className="flex flex-wrap items-center gap-3">
        <span>{verified ? 'Session verified' : 'No authenticator linked'}</span>
        <button className={button} disabled={busy} onClick={()=>void run(enroll)}>{factors.length?'Add backup authenticator':'Set up authenticator'}</button>
      </div>}
    {pending && <div className="space-y-2 border border-black/20 bg-white p-3">
      <p>In your authenticator, add a time-based account using this private setup key. Never share it.</p>
      <code className="block select-all break-all">{pending.secret}</code>
      <button type="button" className="text-xs underline" disabled={busy} onClick={()=>void run(cancel)}>Cancel setup</button>
    </div>}
    {(pending || (!verified && factor)) && <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault(); void run(verify);}}>
      {!pending && factors && factors.length>1 && <select aria-label="Authenticator" className="max-w-full bg-white" value={factor} onChange={e=>setFactor(e.target.value)}>
        {factors.map(f=><option key={f.id} value={f.id}>{f.friendly_name || f.id}</option>)}
      </select>}
      <label className="block text-xs">Six-digit code<input required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className="mt-1 block w-32 border border-black bg-white p-2 text-base" value={code} onChange={e=>setCode(e.target.value)} /></label>
      <button className={button} disabled={busy || code.length!==6}>Verify</button>
    </form>}
    <button disabled={busy} className={button} onClick={()=>void run(signOutOthers)}>Sign out other devices</button>
    <p role="status" className="text-xs">{message}</p>
  </section>;
}

type RequestItem = {id:string;kind:string;state:string};
export function PrivacyAction({kind,token}:{kind:'export'|'deletion';token:string}) {
  const [item,setItem] = useState<RequestItem>();
  const [busy,setBusy] = useState(true);
  const [failed,setFailed] = useState(false);
  const [revision,refresh] = useState(0);
  const path = '/api/support/requests';
  useEffect(()=>{
    const controller = new AbortController();
    setBusy(true);
    fetch(apiUrl(path+'?kind='+kind),{headers:{Authorization:'Bearer '+token},signal:controller.signal,cache:'no-store'})
      .then(async response=>{
        if(!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) {
          setItem(data.requests.find((row:RequestItem)=>row.kind===kind));
          setFailed(false);
        }
      }).catch(()=>{if(!controller.signal.aborted) setFailed(true);})
      .finally(()=>{if(!controller.signal.aborted) setBusy(false);});
    return ()=>controller.abort();
  },[token,kind,revision]);
  const open = item && ['requested','reviewing'].includes(item.state);
  async function submit() {
    if (failed) { refresh(n=>n+1); return; }
    if (!window.confirm(open ? 'Withdraw this request?' : 'Request account '+kind+'? Support will verify your identity before processing.')) return;
    setBusy(true);
    try {
      const response = await fetch(apiUrl(open ? path+'/'+item.id+'/withdraw' : path), {
        method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({kind})
      });
      if(!response.ok) throw new Error();
      refresh(n=>n+1);
    } catch { setFailed(true); setBusy(false); }
  }
  return <div className="min-w-0 space-y-2 text-xs text-[#171916]">
    <p role="status" className="break-all">{failed?'Could not confirm status. Refresh before retrying.':item ? item.state+' · '+item.id : 'Manual review required'}</p>
    <button disabled={busy} className={button} onClick={()=>void submit()}>{busy?'Checking…':failed?'Refresh':open?'Withdraw '+kind:'Request '+kind}</button>
  </div>;
}
