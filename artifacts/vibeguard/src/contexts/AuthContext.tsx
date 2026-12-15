import { Session, User } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase, type UsageRow } from '@/lib/supabase';
import { apiUrl } from '@/lib/api';

type AuthContextValue = { user: User | null; session: Session | null; usage: UsageRow | null; authLoading: boolean; usageLoading: boolean; githubTokenVersion: number; hasGithubToken: boolean | null; signOut: () => Promise<void>; refreshUsage: () => Promise<void>; disconnectGithub: () => Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);
const ADMIN_EMAIL = 'nightowlclub72@gmail.com';

async function ensureUsageRow(userId: string): Promise<UsageRow | null> {
  const { data: existing, error } = await supabase.from('usage').select('*').eq('owner', userId).maybeSingle();
  if (error || existing) return (existing as UsageRow) ?? null;
  const { data: inserted } = await supabase.from('usage').insert({ owner: userId, scans_used: 0, scans_limit: 1, reset_at: null }).select().single();
  return (inserted as UsageRow) ?? null;
}

function setVibeSaneIdentity(user: User | null) {
  const isAdmin = user?.email?.trim().toLowerCase() === ADMIN_EMAIL;
  document.documentElement.dataset.vgAdmin = isAdmin ? 'true' : 'false';
  document.documentElement.dataset.vgSignedIn = user ? 'true' : 'false';
}

async function syncDodoReturn(session: Session, userId: string): Promise<boolean> {
  const params = new URLSearchParams(window.location.search);
  const subscriptionId = params.get('subscription_id');
  const status = params.get('status');
  const upgraded = params.get('upgraded');

  // Dodo appends subscription_id + status to the configured return_url.
  // Only sync when this navigation is actually a successful upgrade return.
  if (!subscriptionId || (status !== 'active' && upgraded !== 'true')) return false;

  try {
    const response = await fetch(apiUrl('/api/billing/sync'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ subscription_id: subscriptionId }),
    });

    if (!response.ok) return false;

    // Remove the payment-return parameters after a successful sync so a normal
    // refresh does not repeatedly hit the billing API.
    const cleanUrl = `${window.location.pathname}`;
    window.history.replaceState(null, '', cleanUrl);
    return true;
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [usage, setUsage] = useState<UsageRow | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [usageLoading, setUsageLoading] = useState(false);
  const [githubTokenVersion, setGithubTokenVersion] = useState(0);
  const [hasGithubToken, setHasGithubToken] = useState<boolean | null>(null);
  const lastUserId = useRef<string | null>(null);

  const refreshUsage = async () => {
    if (!user) return;
    setUsageLoading(true);
    try {
      const row = await ensureUsageRow(user.id);
      if (lastUserId.current === user.id) setUsage(row);
    } finally { if (lastUserId.current === user.id) setUsageLoading(false); }
  };

  const disconnectGithub = async () => {
    const current = (await supabase.auth.getSession()).data.session;
    if (!current) return;
    const result = await fetch(apiUrl('/api/github/token'), { method:'DELETE', headers:{Authorization:'Bearer '+current.access_token} });
    if (!result.ok || lastUserId.current!==current.user.id) return;
    setHasGithubToken(false);
    setGithubTokenVersion(v=>v+1);
  };

  useEffect(() => {
    let active = true;
    let generation = 0;
    // Supabase emits INITIAL_SESSION. Do not call its async methods inside
    // onAuthStateChange while the auth lock is held, or duplicate the initial read.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      if (!active) return;
      const u = s?.user ?? null;
      setSession(s);
      setUser(u);
      setVibeSaneIdentity(u);
      setAuthLoading(false);
      const changed = (u?.id ?? null) !== lastUserId.current;
      if (changed) {
        generation++;
        lastUserId.current = u?.id ?? null;
        setUsage(null);
        setHasGithubToken(null);
        setUsageLoading(!!u);
      }
      if (!s || !u) return;
      const current = generation;
      const valid = () => active && current === generation && lastUserId.current === u.id;
      const providerToken = event==='SIGNED_IN' && u.identities?.some(i=>i.provider==='github') ? s.provider_token : null;
      if (!changed && !providerToken) return;
      setTimeout(async () => {
        if (!valid()) return;
        if (changed) {
          try {
            await syncDodoReturn(s,u.id);
            if (!valid()) return;
            const row = await ensureUsageRow(u.id);
            if (valid()) setUsage(row);
          } catch { /* Keep the allowance unknown when the service is unavailable. */ }
          finally { if (valid()) setUsageLoading(false); }
        }
        if (!valid()) return;
        try {
          if (providerToken) {
            const response = await fetch(apiUrl('/api/github/token'), {method:'POST',
              headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.access_token},
              body:JSON.stringify({token:providerToken})});
            if (valid() && response.ok) {
              setGithubTokenVersion(v=>v+1);
              setHasGithubToken(true);
              return;
            }
          }
          const {data,error} = await supabase.from('github_tokens').select('id').eq('owner',u.id).maybeSingle();
          if (valid() && !error) setHasGithubToken(!!data);
        } catch { /* Keep the connection state unknown on network failure. */ }
      },0);
    });
    return () => {
      active = false;
      lastUserId.current = null;
      subscription.unsubscribe();
      setVibeSaneIdentity(null);
    };
  }, []);
  const signOut = async () => { const {error} = await supabase.auth.signOut(); if (error) throw error; setUsage(null); setHasGithubToken(null); lastUserId.current = null; setVibeSaneIdentity(null); };
  return <AuthContext.Provider value={{ user, session, usage, authLoading, usageLoading, githubTokenVersion, hasGithubToken, signOut, refreshUsage, disconnectGithub }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('useAuth must be used within AuthProvider'); return ctx; }
