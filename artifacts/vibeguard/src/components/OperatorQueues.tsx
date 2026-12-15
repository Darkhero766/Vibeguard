import { useState } from 'react';

type Entry = { id:string; kind:string; state:string; owner:string|null; created_at:string };
export type Queues = {
  privacy: Entry[];
  jobs: (Entry & {http_status:number|null; cancel_requested:boolean})[];
  intake: {kind:string; paused:boolean}[];
};
type Command = {action:'intake'|'request'|'cancel';id:string;state:string;label:string};
const button = 'shrink-0 border border-foreground px-3 py-2 text-xs font-bold disabled:opacity-50';
const panel = 'space-y-3 border border-border bg-card p-4 text-sm';
const row = 'flex flex-wrap items-center gap-3 border-t border-border pt-3';

export function OperatorQueues({ops,send}:{ops:Queues;send:(command:Omit<Command,'label'> & {reason:string})=>Promise<void>}) {
  const [pending,setPending] = useState<Command>();
  const [busy,setBusy] = useState(false);
  const [reason,setReason] = useState('');
  const [notice,setNotice] = useState('');
  const [filter,setFilter] = useState('');
  const visible = ops.jobs.filter(job=>job.id.includes(filter.trim().toLowerCase()));
  function action(command:Command) {
    return <button type="button" className={button} disabled={!!pending} onClick={()=>{
      setPending(command);
      setReason('');
      setNotice('');
    }}>{command.label}</button>;
  }
  async function confirm() {
    if (!pending || busy) return;
    setBusy(true);
    const {id,action,state} = pending;
    try {
      await send({id,action,state,reason:reason.trim()});
      setNotice('Recorded in the operator log.');
      setPending(undefined);
    } catch(e) { setNotice(e instanceof Error?e.message:'Action failed. Refresh and try again.'); }
    finally { setBusy(false); }
  }
  return <>
    <section className={panel}>
      <h3 className="font-bold">Scan intake</h3>
      <p className="text-xs">Pausing stops new requests across API instances. Existing jobs continue.</p>
      <div className="flex flex-wrap gap-4">{ops.intake.map(({kind,paused})=>
        <div key={kind}>{action({action:'intake',id:kind,state:paused?'resume':'pause',label:(paused?'Resume ':'Pause ')+kind})}</div>)}</div>
    </section>
    <details className={panel}>
      <summary className="cursor-pointer font-bold">Privacy requests · {ops.privacy.length} shown</summary>
      <p>Oldest 50 open requests. Check identity and complete the work separately before marking it fulfilled.</p>
      {ops.privacy.length===0 && <p>No open requests.</p>}
      {ops.privacy.map(({id,kind,owner,state,created_at})=><div key={id} className={row}>
        <div className="min-w-0 flex-1 basis-60"><b>{kind} · {state}</b> · {new Date(created_at).toLocaleString()}
          <p className="break-all font-mono text-xs">Account {owner}<br/>Request {id}</p></div>
        {state==='requested' ? action({action:'request',id,state:'reviewing',label:'Begin review'}) :
          <>{action({action:'request',id,state:'fulfilled',label:'Mark fulfilled'})}{action({action:'request',id,state:'declined',label:'Decline'})}</>}
      </div>)}
    </details>
    <details className={panel}>
      <summary className="cursor-pointer font-bold">Recent hosted jobs</summary>
      <p>Latest 40 jobs. Cancellation takes effect at the next checkpoint. A running record can be stale after a server restart.</p>
      <input value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter recent jobs by reference" placeholder="Filter by scan reference" className="w-full border border-border bg-background p-2"/>
      {!visible.length && <p>No matching recent jobs.</p>}
      {visible.map(({id,kind,created_at,state,http_status,cancel_requested})=><div key={id} className={row}>
        <div className="min-w-0 flex-1 basis-52"><b>{kind} · {state}</b> {http_status} · {new Date(created_at).toLocaleString()}
          <p className="break-all font-mono text-xs">{id}</p></div>
        {state==='running' && (cancel_requested ? 'Cancellation pending' : action({action:'cancel',id,state:'requested',label:'Request cancellation'}))}
      </div>)}
    </details>
    {pending && <div className="fixed inset-0 z-[120] grid place-items-center overflow-y-auto bg-black/60 p-5">
      <form role="dialog" aria-label="Confirm operator action" onSubmit={e=>{e.preventDefault();void confirm();}} onKeyDown={e=>{if(e.key==='Escape'&&!busy)setPending(undefined);}} className={panel+' w-full max-w-md'}>
        <strong>{pending.label}</strong><p className="break-all font-mono text-xs">{pending.id}</p>
        <label className="block">Audit reason · omit personal data and secrets
          <textarea autoFocus className="mt-2 block w-full border border-border bg-background p-2" required minLength={5} maxLength={200} value={reason} onChange={e=>setReason(e.target.value)}/>
        </label>
        <div className="flex gap-3"><button disabled={busy || reason.trim().length<5} className={button}>Confirm</button>
          <button type="button" disabled={busy} className={button} onClick={()=>{setPending(undefined);setNotice('');}}>Back</button></div>
        {notice && <p role="alert">{notice} <a className="underline" href="/settings#security">Verify session</a></p>}
      </form>
    </div>}
    {!pending && <p role="status" className="text-sm">{notice}</p>}
  </>;
}
