import { useCallback, useEffect, useState } from 'react';
import { apiUrl } from '@/lib/api';

export const installerEnabled = import.meta.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true';
export const connectedMode = import.meta.env.VITE_FOXY_ACCOUNT_ENABLED === 'true';
type Usage = { remaining:number; used: number; limit: number; active: boolean };

export function useFoxyUsage(token: string, watch = false) {
  const [current,setUsage]=useState<{session:string,usage:Usage}|null>(null);
  const usage=current?.session===token ? current.usage : null;
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);

  useEffect(() => {
    if (!connectedMode || !token) return;
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch(apiUrl('/api/foxy/account'), {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store', redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Number.isSafeInteger(data.used) || data.used < 0 || !Number.isSafeInteger(data.limit)
          || data.limit <= 0 || typeof data.active !== 'boolean') throw new Error();
        if (!controller.signal.aborted) {
          const remaining=Math.max(0,Math.min(data.limit-data.used,Number.isSafeInteger(data.effective)?data.effective:data.limit));
          setUsage({session:token,usage:{active:data.active,used:data.used,limit:data.limit,remaining}});
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setUsage(null);
          setError(true);
        }
      } finally {
        busy = false;
      }
    }
    void load();
    const timer = watch ? window.setInterval(load, 30000) : undefined;
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [token, revision, watch]);

  return { usage, error, refresh };
}
