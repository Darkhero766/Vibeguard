import { ArrowUpRight, RefreshCw, Terminal } from 'lucide-react';
import { connectedMode, useFoxyUsage } from '@/hooks/useFoxyUsage';

export function FoxyCard({ token }: { token: string }) {
  const { usage, error, refresh } = useFoxyUsage(token);

  return (
    <section aria-label="Foxy MCP" className="my-7 grid gap-5 border-2 border-foreground bg-card p-5 shadow-[4px_4px_0_hsl(var(--primary))] sm:p-7 lg:grid-cols-[1fr_18rem]">
      <div>
        <h2 className="flex items-center gap-3 text-2xl font-bold tracking-tight"><Terminal aria-hidden className="text-primary" />Foxy MCP</h2>
        <p className="mt-2 max-w-lg text-sm text-muted-foreground">Check changed files in your coding agent and recheck the fix before you finish.</p>
        <div className="mt-4 flex flex-wrap gap-5 text-sm font-semibold">
          <a className="vg-focus inline-flex items-center gap-1 underline" href={usage?.active ? "/foxy#activity" : "/foxy"}>{usage?.active ? "View activity" : "Install & setup"} <ArrowUpRight size={15} /></a>
          {connectedMode && <a className="vg-focus underline" href="/settings#foxy-account">{usage?.active ? 'Manage key' : 'Connect account'}</a>}
        </div>
      </div>
      <div className="rounded-sm bg-[#161916] p-4 font-mono text-xs leading-6 text-[#f8f5ed]" aria-live="polite">
        {connectedMode ? <>
          <div className="flex items-center justify-between">
            <span>Monthly requests</span>
            <button type="button" aria-label="Refresh Foxy usage" disabled={!usage && !error} onClick={refresh} className="p-2"><RefreshCw size={15} /></button>
          </div>
          {error ? 'Usage unavailable. Try refresh.' : usage ? <>
            <p>{usage.used} / {usage.limit} · {usage.active ? 'Key active' : 'Key inactive'}</p>
            <progress aria-label="Monthly connected requests" className="w-full accent-[#ef644e]" value={Math.min(usage.used, usage.limit)} max={usage.limit} />
            <p>{usage.used >= usage.limit ? 'Limit reached' : (usage.limit - usage.used) + ' remaining'} · Resets monthly UTC</p>
          </> : 'Loading usage…'}
        </> : <>
          <p className="text-[#ff927b]">Try in your agent</p>
          <p>“Use Foxy to check my changes, then recheck the fix.”</p>
        </>}
      </div>
    </section>
  );
}
