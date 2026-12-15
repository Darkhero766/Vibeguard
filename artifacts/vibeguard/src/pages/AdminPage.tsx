import { useAuth } from '@/contexts/AuthContext';
import { OperatorQueues, type Queues } from '@/components/OperatorQueues';
import { useEffect, useRef, useState } from 'react';
import { Activity, CalendarDays, Crown, Database, GitBranch, Lock, Mail, RefreshCw, Search, ShieldCheck, UserRound, Users, X, Zap } from 'lucide-react';
import { Nav } from '@/components/Nav';
import { Footer } from '@/components/Footer';
import { supabase } from '@/lib/supabase';

type Overview = { users: number; proUsers: number; freeUsers: number; scans: number; protectedRepositories: number; events30d: number; proLimits: { monthlyScans: number; repositories: number } };
type UserRow = { repositories:number; foxy_connected:boolean; foxy_used:number; dodo_subscription_status:string|null; pro_source:string|null; id: string; email: string; created_at: string; plan: string; scans_used: number; scans_limit: number; pro_expires_at: string | null };
const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

function Stat({ icon: Icon, label, value, detail }: { icon: typeof Users; label: string; value: string | number; detail?: string }) {
  return <div className="relative overflow-hidden border border-border bg-card p-5 shadow-[6px_6px_0_hsl(var(--foreground)/0.08)]"><div className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/[0.10] blur-xl"/><div className="relative flex items-center justify-between"><Icon size={17} className="text-primary"/><span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">{label}</span></div><div className="relative mt-5 text-[32px] font-black tracking-[-0.05em]">{value}</div>{detail && <div className="relative mt-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">{detail}</div>}</div>;
}

function formatDate(value?: string | null, withTime = false) {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });
}

export default function AdminPage() {
  const { session, authLoading } = useAuth();
  if (authLoading) return <main role="status">Checking your session…</main>;
  if (!session) return <><Nav/><main className="mx-auto max-w-xl px-6 py-24">Sign in with your administrator account to continue.</main></>;
  return <AdminSession key={session.user.id} userId={session.user.id} />;
}

function AdminSession({ userId }: { userId: string }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);

  async function api(path: string, options?: RequestInit) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user.id !== userId) throw new Error('Please sign in as the administrator.');
    const response = await fetch(`${apiBase}/api${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}), Authorization: `Bearer ${session.access_token}` } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? 'Admin request failed');
    return data;
  }

  const generation = useRef(0);
  const [ops, setOps] = useState<Queues & {
    workers: { active: { scans: number; protection: number; audit: number }; capacity: { scans: number; protection: number; audit: number } };
    connected: number; requests: number; pending: number; failed: number;
    history: { id: string; actor: string; target: string; action: string; created_at: string }[];
  } | null>(null);

  async function load() {
    const current = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const [stats, userData, operations] = await Promise.all([
        api('/admin/overview'), api(`/admin/users?search=${encodeURIComponent(search)}`), api('/admin/operations'),
      ]);
      if (current !== generation.current) return;
      setOverview(stats);
      setUsers(userData.users);
      setOps(operations);
    } catch (e) {
      if (current !== generation.current) return;
      setOverview(null);
      setUsers([]);
      setOps(null);
      setSelectedUser(null);
      setError(e instanceof Error ? e.message : 'Could not load admin data');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => void load(), 300);
    return () => { clearTimeout(timer); generation.current++; };
  }, [search]);

  async function changeAccess(userId: string, action: string) {
    const target = users.find(user => user.id === userId);
    if (!target || busy) return;
    const label = action === 'pro' ? 'Grant 30 days of Pro' : action === 'revoke-pro' ? 'Revoke Pro' : 'Revoke Foxy key';
    const reason = window.prompt(label + ' for ' + target.email + '? Enter a reason (5–200 characters).')?.trim();
    if (!reason) return;
    setBusy(userId);
    try {
      await api(`/admin/users/${userId}/${action}`, { method: 'POST', body: JSON.stringify({ reason }) });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Admin action failed');
    } finally { setBusy(''); }
  }

  return <div className="flex min-h-[100dvh] flex-col bg-background"><Nav/><main className="flex-1"><section className="mx-auto w-full max-w-[1180px] px-5 py-10 sm:px-8 sm:py-16">
    <div className="relative overflow-hidden border-2 border-foreground bg-card p-6 shadow-[9px_9px_0_hsl(var(--foreground)/0.10)] sm:p-9"><div className="absolute right-0 top-0 h-48 w-48 rounded-full border border-primary/20 translate-x-1/3 -translate-y-1/3"/><div className="absolute right-10 top-10 h-28 w-28 rounded-full border border-primary/20"/><div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between"><div><div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-primary"><Crown size={14}/> VibeSane Command Center</div><h1 className="mt-4 text-[38px] font-black tracking-[-0.06em] sm:text-[52px]">Admin control.</h1><p className="mt-2 max-w-xl text-[13px] leading-6 text-muted-foreground">Private operations dashboard for users, Pro access, scans, repositories and customer intelligence.</p></div><button onClick={() => void load()} className="vg-button vg-focus inline-flex h-11 items-center justify-center gap-2 border border-foreground bg-background px-4 text-[11px] font-bold uppercase tracking-[0.08em]"><RefreshCw size={14}/> Refresh</button></div></div>
    {error && <div className="mt-5 border border-destructive/40 bg-destructive/[0.06] p-4 text-[12px] text-destructive" role="alert">{error} <a href="/settings#security" className="underline">Verify session in Settings</a></div>}
    <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-6"><Stat icon={Users} label="Users" value={overview?.users ?? '—'} /><Stat icon={Crown} label="Pro" value={overview?.proUsers ?? '—'} detail="active"/><Stat icon={Users} label="Free" value={overview?.freeUsers ?? '—'}/><Stat icon={Zap} label="Scans" value={overview?.scans ?? '—'} detail="monthly total"/><Stat icon={GitBranch} label="Repos" value={overview?.protectedRepositories ?? '—'} detail="protected"/><Stat icon={Activity} label="Activity" value={overview?.events30d ?? '—'} detail="last 30 days"/></div>
    {ops && <section aria-label="Operations" className="mt-6 space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Lock} label="Active Foxy keys" value={ops.connected}/>
        <Stat icon={Activity} label="Foxy requests" value={ops.requests} detail="This month · UTC"/>
        <Stat icon={CalendarDays} label="Pending webhooks" value={ops.pending}/>
        <Stat icon={ShieldCheck} label="Pending with errors" value={ops.failed}/>
      </div>
      <p className="text-sm">Active on this API instance · Repository scans {ops.workers.active.scans}/{ops.workers.capacity.scans} · SUE audits {ops.workers.active.audit}/{ops.workers.capacity.audit} · Protection {ops.workers.active.protection}/{ops.workers.capacity.protection}</p>
      <OperatorQueues ops={ops} send={async command=>{
        await api('/admin/operations',{method:'POST',body:JSON.stringify(command)});
        await load();
      }}/>
      <details className="border border-border bg-card p-5">
        <summary className="cursor-pointer font-semibold">Recent admin actions</summary>
        {!ops.history.length && <p className="pt-3">No actions recorded.</p>}
        {ops.history.map(event => <div key={event.id} className="mt-3 border-t pt-3 text-sm">
          <strong>{event.action}</strong> · {formatDate(event.created_at, true)}
          <p className="break-all">Operator {event.actor} · Account {event.target}</p>
        </div>)}
      </details>
    </section>}
    <div className="mt-7 grid gap-7 lg:grid-cols-[1fr_340px]">
      <section className="border border-border bg-card"><div className="flex flex-col gap-4 border-b border-border p-5 sm:flex-row sm:items-center sm:justify-between"><div><div className="font-mono text-[10px] uppercase tracking-[0.15em] text-primary">Customers</div><h2 className="mt-1 text-[21px] font-bold">User management</h2><p className="mt-1 text-[11px] text-muted-foreground">Click a customer to inspect account details.</p></div><div className="relative w-full sm:w-72"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search email or user ID" className="vg-focus h-10 w-full border border-border bg-background pl-9 pr-3 text-[12px] outline-none focus:border-primary"/></div></div>
        <div className="divide-y divide-border">{loading ? <div className="p-8 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Loading command center…</div> : users.length === 0 ? <div className="p-8 text-center text-[13px] text-muted-foreground">No users found.</div> : users.map(user => <button type="button" key={user.id} onClick={()=>setSelectedUser(user)} className="group flex w-full flex-col gap-4 p-5 text-left transition-colors hover:bg-primary/[0.04] sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="flex items-center gap-2 truncate text-[13px] font-semibold"><Mail size={13} className="shrink-0 text-primary"/>{user.email}</div><div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground"><span className={user.plan==='pro'?'text-primary':''}>{user.plan==='pro'?'PRO':'FREE'}</span><span>{user.scans_used}/{user.scans_limit} scans</span><span>Joined {formatDate(user.created_at)}</span>{user.pro_expires_at && <span>Expires {formatDate(user.pro_expires_at)}</span>}</div></div><div className="flex shrink-0 items-center gap-2"><span className="font-mono text-[9px] uppercase tracking-[0.08em] text-primary opacity-0 transition-opacity group-hover:opacity-100">View profile →</span>{user.plan==='pro' ? <span onClick={(e)=>{e.stopPropagation();void changeAccess(user.id, 'revoke-pro')}} className="vg-button border border-border bg-background px-3 py-2 font-mono text-[9px] font-bold uppercase tracking-[0.08em]">Revoke</span> : <span onClick={(e)=>{e.stopPropagation();void changeAccess(user.id, 'pro')}} className="vg-button border border-primary bg-primary px-3 py-2 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-primary-foreground">+30d Pro</span>}</div></button>)}</div>
      </section>
      <aside className="space-y-4"><div className="border-2 border-primary bg-gradient-to-br from-primary/[0.13] via-card to-accent/[0.10] p-6 shadow-[7px_7px_0_hsl(var(--foreground)/0.10)]"><div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-primary"><ShieldCheck size={15}/> Pro controls</div><div className="mt-5 grid grid-cols-2 gap-3"><div className="border border-border bg-background/60 p-4"><div className="text-[25px] font-black">{overview?.proLimits.monthlyScans ?? 10}</div><div className="mt-1 font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">scans / month</div></div><div className="border border-border bg-background/60 p-4"><div className="text-[25px] font-black">{overview?.proLimits.repositories ?? 5}</div><div className="mt-1 font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">repos / user</div></div></div></div><div className="border border-border bg-card p-6"><div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground"><Database size={14}/> Operations</div><div className="mt-4 space-y-3 text-[12px]"><div className="flex justify-between"><span className="text-muted-foreground">Plan</span><b>Pro v1</b></div><div className="flex justify-between"><span className="text-muted-foreground">Price</span><b>$11.99 / month</b></div><div className="flex justify-between"><span className="text-muted-foreground">Protection</span><b>5 repositories</b></div><div className="flex justify-between"><span className="text-muted-foreground">Access</span><b className="inline-flex items-center gap-1"><Lock size={11}/> Admin only</b></div></div></div></aside>
    </div>
    {selectedUser && <div className="fixed inset-0 z-50 flex items-end justify-center bg-background/70 p-3 backdrop-blur-sm sm:items-center"><div className="max-h-[90dvh] overflow-y-auto w-full max-w-[560px] border-2 border-primary bg-card p-6 shadow-[10px_10px_0_hsl(var(--foreground)/0.14)] sm:p-8"><button disabled={!!busy} className="mb-4 border px-3 py-2 text-sm" onClick={() => { void changeAccess(selectedUser.id, 'revoke-foxy'); setSelectedUser(null); }}>Revoke Foxy key</button><div className="flex items-start justify-between"><div><div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.15em] text-primary"><UserRound size={14}/> Customer profile</div><h3 className="mt-3 break-all text-[24px] font-black tracking-[-0.04em]">{selectedUser.email}</h3></div><button onClick={()=>setSelectedUser(null)} className="vg-button border border-border p-2"><X size={16}/></button></div><div className="mt-6 grid grid-cols-2 gap-3"><div className="border border-border p-4"><CalendarDays size={15} className="text-primary"/><div className="mt-3 text-[10px] uppercase text-muted-foreground">Joined</div><div className="mt-1 text-[13px] font-semibold">{formatDate(selectedUser.created_at,true)}</div></div><div className="border border-border p-4"><Crown size={15} className="text-primary"/><div className="mt-3 text-[10px] uppercase text-muted-foreground">Plan</div><div className="mt-1 text-[13px] font-semibold">{selectedUser.plan==='pro'?'PRO':'FREE'}</div></div><div className="border border-border p-4"><Zap size={15} className="text-primary"/><div className="mt-3 text-[10px] uppercase text-muted-foreground">Scan usage</div><div className="mt-1 text-[13px] font-semibold">{selectedUser.scans_used} / {selectedUser.scans_limit}</div></div><div className="border border-border p-4"><GitBranch size={15} className="text-primary"/><div className="mt-3 text-[10px] uppercase text-muted-foreground">Pro expiry</div><div className="mt-1 text-[13px] font-semibold">{formatDate(selectedUser.pro_expires_at)}</div></div></div><div className="mt-5 border border-border bg-background/60 p-4"><div className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">User ID</div><div className="mt-2 break-all font-mono text-[11px]">{selectedUser.id}</div>
      <p className="mt-2 text-xs">Foxy {selectedUser.foxy_connected?'linked':'inactive'} · {selectedUser.foxy_used} requests this month · {selectedUser.repositories} protected repositories</p>
      <p className="mt-2 text-xs">Plan source {selectedUser.pro_source || 'unspecified'} · Dodo {selectedUser.dodo_subscription_status || 'no subscription recorded'}</p></div><div className="mt-6 flex flex-wrap gap-2">{selectedUser.plan==='pro' ? <button disabled={busy===selectedUser.id} onClick={()=>{void changeAccess(selectedUser.id, 'revoke-pro');setSelectedUser(null)}} className="vg-button border border-border px-4 py-3 font-mono text-[9px] font-bold uppercase tracking-[0.08em]">Revoke Pro</button> : <button disabled={busy===selectedUser.id} onClick={()=>{void changeAccess(selectedUser.id, 'pro');setSelectedUser(null)}} className="vg-button border border-primary bg-primary px-4 py-3 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-primary-foreground">Grant 30 Days Pro</button>}</div></div></div>}
  </section></main><Footer/></div>;
}
