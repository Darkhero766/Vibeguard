import { forgetCheck } from '@/lib/projectSetup';
import { Session, User } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase, type UsageRow } from '@/lib/supabase';
import { apiUrl } from '@/lib/api';

type AuthContextValue = { user: User | null; session: Session | null; usage: UsageRow | null; authLoading: boolean; usageLoading: boolean; githubTokenVersion: number; hasGithubToken: boolean | null; signOut: () => Promise<void>; refreshUsage: () => Promise<void>; disconnectGithub: () => Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);
const ADMIN_EMAIL = 'nightowlclub72@gmail.com';

async function ensureUsageRow(userId: string): Promise<UsageRow | null> {
  const { data: existing } = await supabase.from('usage').select('*').eq('owner', userId).maybeSingle();
  if (existing) return existing as UsageRow;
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

// Consume the tab-local intent before scheduling any asynchronous work.
// This marker is a routing hint, never a credential or proof of identity.
function consumeGithubIntent(): boolean {
  try {
    const pending = window.sessionStorage.getItem('vs_github_oauth_pending');
    const started = Number(window.sessionStorage.getItem('vs_github_oauth_started'));
    window.sessionStorage.removeItem('vs_github_oauth_pending');
    window.sessionStorage.removeItem('vs_github_oauth_started');
    const age = Date.now() - started;
    return pending === 'github' && Number.isSafeInteger(started) && started > 0 &&
      age >= 0 && age < 5 * 60 * 1000;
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

  const accountEpoch = useRef(0);
  const refreshUsage = async () => {
    if (!user || lastUserId.current !== user.id) return;
    const epoch = accountEpoch.current;
    setUsageLoading(true);
    try {
      const row = await ensureUsageRow(user.id);
      if (epoch === accountEpoch.current) {setUsage(row);window.dispatchEvent(new Event("vf:usage"));}
    } finally {
      if (epoch === accountEpoch.current) setUsageLoading(false);
    }
  };
  const githubRequest = useRef(0);
  const refreshGithubConnection = async (current: Session, isActive: () => boolean) => {
    if (!isActive() || lastUserId.current !== current.user.id) return;
    const sequence = ++githubRequest.current;
    const relevant = () => isActive() && sequence === githubRequest.current && lastUserId.current === current.user.id;
    try {
      const response = await fetch(apiUrl('/api/github/token/status'), {
        headers: { Authorization: `Bearer ${current.access_token}` },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Connection status unavailable');
      const data = await response.json();
      if (typeof data.connected !== 'boolean') throw new Error('Invalid connection status');
      if (relevant()) setHasGithubToken(data.connected);
    } catch {
      if (relevant()) setHasGithubToken(null);
    }
  };
  const disconnectGithub = async () => {
    const epoch = accountEpoch.current;
    const current = (await supabase.auth.getSession()).data.session;
    if (epoch !== accountEpoch.current || !current?.access_token || current.user.id !== lastUserId.current) throw new Error('Sign in again to disconnect GitHub');
    const response = await fetch(apiUrl('/api/github/token'), {
      method: 'DELETE', headers: { Authorization: `Bearer ${current.access_token}` },
    });
    if (!response.ok) throw new Error('GitHub disconnection failed');
    if (epoch !== accountEpoch.current || lastUserId.current !== current.user.id) return;
    githubRequest.current++;
    setHasGithubToken(false);
    setGithubTokenVersion(v => v + 1);
  };

  useEffect(() => {
    let active = true;
    // The SDK emits INITIAL_SESSION after initialization. A parallel getSession
    // callback could overwrite a newer sign-in or start a second billing sync.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!active) return;
      const u = s?.user ?? null;
      const changed = lastUserId.current !== (u?.id ?? null);
      if (changed) {
        if (lastUserId.current) forgetCheck(lastUserId.current);
        accountEpoch.current++;
        githubRequest.current++;
        lastUserId.current = u?.id ?? null;
        setUsage(null);
        setUsageLoading(Boolean(u));
        setHasGithubToken(null);
      }
      setSession(s);
      setUser(u);
      setVibeSaneIdentity(u);
      setAuthLoading(false);
      if (_event === 'SIGNED_OUT') consumeGithubIntent();
      if (!s || !u) return;

      const epoch = accountEpoch.current;
      const relevant = () => active && epoch === accountEpoch.current && lastUserId.current === u.id;
      const githubOauthPending = (_event === 'SIGNED_IN' || _event === 'INITIAL_SESSION') &&
        consumeGithubIntent();
      const hasGithubIdentity = u.app_metadata?.provider === 'github' &&
        u.identities?.some(id => id.provider === 'github');

      // The auth callback must return before any Supabase calls. Sequence both
      // status checks and writes so stale responses cannot replace newer state.
      if (changed) {
        const sequence = githubRequest.current;
        setTimeout(() => {
          if (!relevant()) return;
          if (sequence === githubRequest.current) void refreshGithubConnection(s, relevant);
          void (async () => {
            try {
              const didSync = await syncDodoReturn(s, u.id);
              if (!relevant()) return;
              const row = await ensureUsageRow(u.id);
              if (!relevant()) return;
              if (didSync) {
                const refreshed = await ensureUsageRow(u.id);
                if (relevant()) setUsage(refreshed);
              } else setUsage(row);
            } catch {
              if (relevant()) setUsage(null);
            } finally {
              if (relevant()) setUsageLoading(false);
            }
          })();
        }, 0);
      }

      if (githubOauthPending && s?.provider_token && s.access_token && hasGithubIdentity) {
        const githubProviderToken = s.provider_token;
        const userAccessToken = s.access_token;
        const sequence = ++githubRequest.current;
        const current = () => relevant() && sequence === githubRequest.current;
        setTimeout(() => {
          if (!current()) return;
          void (async () => {
            try {
              const response = await fetch(apiUrl('/api/github/token'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userAccessToken}` },
                body: JSON.stringify({ token: githubProviderToken }),
              });
              if (!response.ok) throw new Error('GitHub connection unavailable');
              if (!current()) return;
              setGithubTokenVersion(v => v + 1);
              setHasGithubToken(true);
            } catch {
              if (current()) setHasGithubToken(null);
            }
          })();
        }, 0);
      }
    });
    return () => {
      active = false;
      accountEpoch.current++;
      githubRequest.current++;
      lastUserId.current = null;
      subscription.unsubscribe();
      setVibeSaneIdentity(null);
    };
  }, []);

  const signOut = async () => {
    consumeGithubIntent();
    const epoch = accountEpoch.current;
    await supabase.auth.signOut();
    if (epoch !== accountEpoch.current) return;
    accountEpoch.current++;
    githubRequest.current++;
    lastUserId.current = null;
    setUsage(null);
    setUsageLoading(false);
    setHasGithubToken(null);
    setVibeSaneIdentity(null);
  };
  return <AuthContext.Provider value={{ user, session, usage, authLoading, usageLoading, githubTokenVersion, hasGithubToken, signOut, refreshUsage, disconnectGithub }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('useAuth must be used within AuthProvider'); return ctx; }
