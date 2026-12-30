import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  GitCommitHorizontal,
  GitPullRequest,
  ShieldAlert,
  ChevronDown,
  X,
  Wrench,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';

import { apiUrl } from '@/lib/api';
import { isProject, projectRequest, type Project } from '@/lib/projectSetup';

import { Progress } from './DashboardInsights';
import type { ChangeCheck } from '@/lib/dashboardInsights';

const INITIAL_EVENT_LIMIT = 7;
const EVENT_PAGE_SIZE = 7;

export function ProtectionActivity({
  session,
  repository,
  onReview,
  onUpdate,
  paused,
  nextReview,
}: {
  session: Session | null;
  repository: Project;
  onReview: () => void;
  onUpdate: (p: Project) => void;
  paused: boolean;
  nextReview: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const [events, setEvents] = useState<ChangeCheck[]>([]);
  const [visibleCount, setVisibleCount] = useState(INITIAL_EVENT_LIMIT);
  const [loading, setLoading] = useState(true);
  const [alertEvent, setAlertEvent] = useState<ChangeCheck | null>(null);
  const initialized = useRef(false);
  const latestEventId = useRef<string | null>(null);
  useEffect(() => {
    const token = session?.access_token,
      repo = repository.repo;
    if (!token || paused) return;
    const controller = new AbortController();
    let pending = false;
    const loadActivity = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const data = await projectRequest(
          apiUrl('/api/protection/' + encodeURIComponent(repo) + '/events'),
          token,
          undefined,
          controller.signal,
        );
        if (
          !isProject(data.repository) ||
          data.repository.repo !== repo ||
          !Array.isArray(data.events) ||
          !data.events.every(
            (e: ChangeCheck) =>
              e &&
              typeof e.id === 'string' &&
              e.id.length > 0 &&
              typeof e.createdAt === 'string' &&
              typeof e.sha === 'string' &&
              typeof e.event === 'string' &&
              typeof e.status === 'string' &&
              [e.findingsCount, e.criticalCount, e.highCount, e.mediumCount].every(
                (n) => Number.isSafeInteger(n) && n >= 0,
              ),
          )
        )
          throw Error();
        if (!controller.signal.aborted) {
          setFailed(false);
          onUpdate(data.repository);
          const nextEvents: ChangeCheck[] = data.events;
          setEvents(nextEvents);

          const newest = nextEvents[0] ?? null;
          if (newest && newest.id !== latestEventId.current) {
            const isNew = initialized.current && newest.id !== latestEventId.current;
            latestEventId.current = newest.id;
            if (isNew && newest.findingsCount > 0) setAlertEvent(newest);
          }
          initialized.current = true;
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void loadActivity();
    const interval = window.setInterval(loadActivity, 60000);
    document.addEventListener('visibilitychange', loadActivity);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', loadActivity);
    };
  }, [session?.access_token, repository.repo, onUpdate, paused]);

  const overview = (
    <div className="vd-space vd-pair">
      {nextReview}
      {loading ? (
        <div className="vd-box vd-feature vd-progress" role="status">
          Loading check history…
        </div>
      ) : (
        <Progress events={events} failed={failed} />
      )}
    </div>
  );
  if (loading || failed) return overview;
  const visibleEvents = events.slice(0, visibleCount);
  const hasMoreEvents = visibleCount < events.length;
  const blocking = alertEvent ? alertEvent.criticalCount > 0 || alertEvent.highCount > 0 : false;
  const reviewFindings = () => {
    setAlertEvent(null);
    onReview();
  };

  return (
    <>
      {alertEvent && (
        <div
          role="alert"
          className="fixed inset-x-4 top-4 z-50 mx-auto max-w-xl border-2 border-foreground bg-foreground p-5 text-background shadow-[6px_6px_0_hsl(var(--primary))] sm:right-6 sm:left-auto sm:top-6 sm:w-[430px]"
        >
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-primary/50 bg-primary/15 text-primary">
              <ShieldAlert size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                  VibeSane Security Alert
                </p>
                <button
                  type="button"
                  onClick={() => setAlertEvent(null)}
                  aria-label="Dismiss security alert"
                  className="text-background/50 hover:text-background"
                >
                  <X size={16} />
                </button>
              </div>
              <h3 className="mt-2 text-[17px] font-bold">
                {alertEvent.event === 'pull_request'
                  ? 'New pull request needs attention'
                  : 'New commit has security findings'}
              </h3>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-background/50">
                {repository.repo} · {alertEvent.sha.slice(0, 7)}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 font-mono text-[10px] uppercase tracking-[0.08em]">
                <span className="border border-background/20 bg-background/5 px-2 py-1">
                  {alertEvent.findingsCount} finding{alertEvent.findingsCount === 1 ? '' : 's'}
                </span>
                {alertEvent.criticalCount > 0 && (
                  <span className="border border-[#e5c8c1]/50 bg-[#963f34]/20 px-2 py-1 text-[#f0b7ae]">
                    {alertEvent.criticalCount} critical
                  </span>
                )}
                {alertEvent.highCount > 0 && (
                  <span className="border border-[#e7d3b3]/50 bg-[#a06427]/20 px-2 py-1 text-[#f1c895]">
                    {alertEvent.highCount} high
                  </span>
                )}
                {alertEvent.mediumCount > 0 && (
                  <span className="border border-[#d2dbc1]/40 bg-[#66763e]/20 px-2 py-1 text-[#d8e2bd]">
                    {alertEvent.mediumCount} medium
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={reviewFindings}
                className="vg-button vg-focus mt-5 inline-flex items-center gap-2 border-2 border-background bg-primary px-4 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-primary-foreground shadow-[3px_3px_0_hsl(var(--background))]"
              >
                <Wrench size={13} />
                View summary <ArrowRight size={12} />
              </button>
              {blocking && (
                <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.08em] text-[#f0b7ae]">
                  Critical/high findings should be resolved before merging.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {overview}
      <section className="vd-box vd-space">
        <div className="p-6 sm:p-7">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Activity</p>
              <h3 className="mt-2 vd-title">GitHub activity</h3>
            </div>
            <GitCommitHorizontal size={19} className="text-muted-foreground" />
          </div>
          <div className="mt-5 divide-y divide-border border-t border-border">
            {events.length === 0 ? (
              <div className="pt-5">
                <p className="text-[13px] font-semibold">Waiting for the first change.</p>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  Push a commit or open a pull request after GitHub App protection is installed.
                </p>
              </div>
            ) : (
              visibleEvents.map((event) => (
                <div key={event.id} className="flex items-center gap-2 py-4 sm:gap-4">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center border ${event.status !== 'success' ? 'border-[#e5c8c1] bg-[#f6e9e5] text-[#963f34]' : 'border-[#d2dbc1] bg-[#eef1e4] text-[#66763e]'}`}
                  >
                    {event.event === 'pull_request' ? (
                      <GitPullRequest size={14} />
                    ) : event.status !== 'success' ? (
                      <ShieldAlert size={14} />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold capitalize">
                      {event.event.replace('_', ' ')}{' '}
                      <span className="font-mono text-muted-foreground">{event.sha.slice(0, 7)}</span>
                    </p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                      {event.findingsCount === 0 && event.status !== 'success'
                        ? 'No result'
                        : `${event.findingsCount} finding${event.findingsCount === 1 ? '' : 's'}`}{' '}
                      · {event.status}
                    </p>
                  </div>
                  {Number.isFinite(Date.parse(event.createdAt)) && (
                    <time dateTime={event.createdAt} className="text-xs text-muted-foreground">
                      {new Date(event.createdAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </time>
                  )}
                  {/^[a-f0-9]{40}$/i.test(event.sha) && (
                    <a
                      className="vd-link"
                      href={repository.repoUrl + '/commit/' + event.sha}
                      aria-label={'View commit ' + event.sha.slice(0, 7) + ' on GitHub'}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ArrowRight size={17} />
                    </a>
                  )}
                </div>
              ))
            )}
            {hasMoreEvents && (
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((count) => Math.min(count + EVENT_PAGE_SIZE, events.length))
                }
                className="vg-button vg-focus flex w-full items-center justify-center gap-2 border-2 border-foreground bg-background px-4 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-foreground hover:bg-accent"
              >
                <ChevronDown size={14} /> Load more{' '}
                <span className="text-muted-foreground">({events.length - visibleCount} remaining)</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
