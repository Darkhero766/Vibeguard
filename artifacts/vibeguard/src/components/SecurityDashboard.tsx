import { useEffect, useRef, useState, useMemo, type ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  GitBranch,
  Github,
  GitPullRequest,
  Globe,
  Plus,
  Scan,
  Shield,
  Terminal,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { connectedMode, installerEnabled, useFoxyUsage } from '@/hooks/useFoxyUsage';
import { planName } from './SiteHeader';
import type { useProjects } from '@/hooks/useProjects';
import { clearScore, scoreDeductions } from '@/lib/dashboardInsights';
import type { Run } from '@/workspace/data';
import { apiUrl } from '@/lib/api';
import {
  appInstallUrl,
  baselineResult,
  installCommand,
  matchesBaseline,
  projectRequest,
  readTab,
  storageKey,
  validAudit,
  writeTab,
  type Audit,
  type Baseline,
} from '@/lib/projectSetup';
import { RepositorySecurityCenter } from './RepositorySecurityCenter';
import { FoxyInstructions, Panel, ProtectRepositoryPanel, type Setup } from './ProtectRepositoryPanel';
import { ProtectionActivity } from './ProtectionActivity';
import { FixNext, LaunchTools, RepositoryList } from './DashboardInsights';
import './SecurityDashboard.css';
import './DashboardInsights.css';

type Mode = 'new' | 'finish' | 'site' | 'foxy' | 'summary' | 'report' | null;
function Tool({
  icon,
  name,
  description,
  status,
  done,
  children,
}: {
  icon: ReactNode;
  name: string;
  description: string;
  status: string;
  done?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="vd-tool">
      <span aria-hidden="true">{icon}</span>
      <strong>{name}</strong>
      <span>{description}</span>
      <span className={'vd-status ' + (done ? 'vd-ready' : '')}>{status}</span>
      <div>{children}</div>
    </div>
  );
}
function age(time?: string | null) {
  if (!time || !Number.isFinite(Date.parse(time))) return 'Time unknown';
  const mins = Math.max(0, Math.floor((Date.now() - Date.parse(time)) / 60000));
  return mins < 1
    ? 'Just now'
    : mins < 60
      ? mins + ' min ago'
      : mins < 1440
        ? Math.floor(mins / 60) + ' h ago'
        : new Date(time).toLocaleDateString();
}
export function SecurityDashboard({
  firstName,
  latestRun,
  state,
  children,
  onBusy,
  onLastScan,
}: {
  firstName: string;
  latestRun?: Run;
  state: ReturnType<typeof useProjects>;
  children: ReactNode;
  onBusy: (busy: boolean) => void;
  onLastScan?: () => void;
}) {
  const { user, session, usage, refreshUsage } = useAuth();
  const uid = user!.id,
    token = session?.access_token ?? '';
  const {
    project,
    choices,
    loading,
    readingProjects,
    saved: lastCheck,
    githubError,
    projectError,
  } = state;
  const repo = project?.repo ?? '';
  const [mode, setMode] = useState<Mode>(null);
  useEffect(() => {
    const checkIntent = () => {
      if (location.hash !== '#connect-repo') return;
      history.replaceState(history.state, '', location.pathname + location.search);
      setMode('new');
    };
    checkIntent();
    window.addEventListener('hashchange', checkIntent);
    return () => window.removeEventListener('hashchange', checkIntent);
  }, []);
  const foxy = useFoxyUsage(mode === 'foxy' ? token : '', true);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    onBusy(!!busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState('');
  useEffect(() => {
    if (!notice || mode) return;
    const timeout = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timeout);
  }, [notice, mode]);
  const [last, setLast] = useState<Baseline | null>(null);
  const [lastAudit, setLastAudit] = useState<{ repo: string; report: Audit } | null>(null);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    if (state.returned && !loading) {
      setMode('new');
      state.setReturned(false);
    }
  }, [state.returned, loading]);
  const key = (repo: string, kind: string) => storageKey(uid, repo, kind);
  const report = useMemo(
    () => (last?.repo === repo ? last : readTab<Baseline>(storageKey(uid, repo, 'baseline'))),
    [uid, repo, last],
  );
  const full = project && matchesBaseline(project, report);
  const saved = useMemo(
    () =>
      !repo
        ? null
        : lastAudit?.repo === repo
          ? lastAudit.report
          : readTab<Audit>(storageKey(uid, repo, 'audit')),
    [uid, repo, lastAudit],
  );
  const audit = validAudit(saved) ? saved : null;
  const access = choices.includes(repo);
  const active =
    !loading && !!project && access && project.status === 'protected' && !projectError && !githubError;
  const unknown = loading || !!githubError || !!projectError;
  const [attestations, setAttestations] = useState<Record<string, boolean>>({});
  const marked = !!project && (attestations[repo] ?? readTab<boolean>(key(repo, 'agent')) === true);
  const count = (active ? 2 : 0) + (marked ? 1 : 0) + (audit ? 1 : 0);
  const total = project ? project.criticalCount + project.highCount + project.mediumCount : 0;
  const clear = active && project && clearScore(project, latestRun);
  const deductions = project && !unknown && scoreDeductions(project);
  const delta = !!project && project.lastEvent !== 'baseline';
  const selectRepository = (name: string) => {
    state.select(name);
    setError('');
    setNotice('');
  };

  const overview = useRef<HTMLDivElement>(null);
  const open = (next: Mode) => {
    setError('');
    setCopied('');
    setMode(next);
  };
  const close = () => {
    if (mode === 'foxy') setMode(null);
    else open(null);
  };
  const review = () => {
    open(full ? 'report' : 'summary');
    if (full) window.scrollTo(0, 0);
  };
  const copy = async () => {
    if (!installerEnabled) return;
    try {
      await navigator.clipboard.writeText(installCommand);
      setCopied('Command copied.');
    } catch {
      setCopied('Clipboard unavailable. Select the command above to copy it manually.');
    }
  };
  const run = async (label: string, work: (signal: AbortSignal) => Promise<void>) => {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(label);
    setError('');
    setNotice('');
    try {
      await work(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error ? e.message : 'Unable to confirm setup. Refresh and check the project.',
        );
    } finally {
      task.current = null;
      setBusy('');
    }
  };
  const install = () =>
    run('Opening GitHub…', async (signal) => {
      const data = await projectRequest(apiUrl('/api/github/app/install-url'), token, undefined, signal);
      if (!signal.aborted) window.location.assign(appInstallUrl(data.installUrl));
    });
  const add = () => {
    if (!choices.length && !githubError) void install();
    else open('new');
  };
  const connect = ({ repo: name, url, copy: wantCopy, baseline }: Setup) =>
    run(baseline ? 'Scanning repository…' : 'Connecting…', async (signal) => {
      if (baseline && projectError) throw Error('Refresh your project list before starting a new scan.');
      if (baseline && !choices.includes(name)) throw Error('Refresh GitHub access before scanning.');
      if (!baseline && !state.projects.some((p) => p.repo === name))
        throw Error('Project unavailable. Refresh the list.');
      if (wantCopy) void copy();
      const messages: string[] = [];
      if (baseline) {
        const repoUrl = 'https://github.com/' + name;
        const data = await projectRequest(apiUrl('/api/protection'), token, { repoUrl }, signal);
        if (signal.aborted) return;
        const result = baselineResult(repoUrl, data);
        state.save(result.project);
        if (data.extendedFailed) messages.push('Extended checks incomplete. Run a fresh workspace scan.');
        if (data.archived === false) messages.push('Workspace history unavailable. Keep this report open.');
        setLast(result.report);
        messages.push('Baseline saved. Push and PR checks configured.');
        if (!writeTab(key(name, 'baseline'), result.report))
          messages.push('Open this report before leaving the page. Browser storage is unavailable.');
        void refreshUsage().catch(() => setError('Usage could not be refreshed.'));
      }
      state.select(name);
      setMode(wantCopy ? 'foxy' : null);
      if (url) {
        setBusy('Auditing website…');
        try {
          const report = await projectRequest(apiUrl('/api/audit'), token, { url }, signal);
          if (signal.aborted) return;
          if (!validAudit(report)) throw Error('Could not confirm the audit report.');
          setLastAudit({ repo: name, report });
          messages.push(
            writeTab(key(name, 'audit'), report)
              ? 'Website audit complete.'
              : 'Audit complete. Browser storage is unavailable.',
          );
        } catch (e) {
          if (!signal.aborted)
            setError('Website audit unconfirmed. ' + (e as Error).message + ' Retry from SUE.');
        } finally {
          if (!signal.aborted)
            void refreshUsage().catch(() =>
              setError((previous) => previous || 'Usage could not be refreshed.'),
            );
        }
      }
      setNotice(messages.join(' '));
    });
  const openAudit = () => {
    if (audit && writeTab(key('', 'audit'), audit)) window.location.assign('/audit/report');
    else setError('Enable session storage to open your audit report.');
  };
  const scan = () => connect({ repo, baseline: true, copy: false });
  const configure = () => (unknown ? state.refresh() : project && access ? open('finish') : add());
  const busyOrLoading = !!busy || loading;
  const startLabel = loading
    ? 'Loading…'
    : choices.length || githubError
      ? 'Protect a repository'
      : 'Connect GitHub';
  const status = unknown
    ? 'Unconfirmed'
    : active
      ? 'Active'
      : project
        ? 'Access needed'
        : 'Setup needed';
  if (mode === 'report' && project && full && report)
    return (
      <div id="connected-tools" className="scroll-mt-32" data-preserve-text="">
        {report.coverageStatus !== 'complete' && (
          <p role="status" className="border border-border p-3">
            Full scan coverage is unconfirmed. Review the files scanned before relying on this report.
          </p>
        )}
        <RepositorySecurityCenter
          {...report}
          score={project.lastScore}
          protected={active}
          onBack={close}
        />
      </div>
    );
  const header = (
    <header className="vd-top vd-between">
      <div>
        <div className="vd-label">
          <span className="vd-stripes" aria-hidden="true" />
          Security overview {usage?.owner === uid && <span className="vd-plan">{planName(user?.email, usage?.plan)}</span>}
        </div>
        <h1 tabIndex={-1}>
          {project || unknown ? 'Welcome back' : 'Welcome'}
          {firstName && (
            <>
              , <bdi>{firstName}</bdi>
            </>
          )}
        </h1>
        {project && (
          <p>
            {unknown ? (
              'Protection unconfirmed'
            ) : (
              <>
                <bdi>{repo}</bdi> ·{' '}
                <span className="inline-block">Last check · {age(project.lastEventAt)}</span>
              </>
            )}
          </p>
        )}
      </div>
      {project && !unknown && (
        <button className="vd-btn vd-red vd-lift" disabled={busyOrLoading} onClick={add}>
          {choices.length ? <Plus size={16} /> : <Github />}
          {startLabel}
        </button>
      )}
    </header>
  );
  const canRetryRead =
    state.slow &&
    !busy &&
    !mode &&
    !new URLSearchParams(window.location.search).has('installation_id') &&
    !new URLSearchParams(window.location.search).has('setup_action');
  const connection = loading ? (
    <div className="vd-connection vd-refresh" role="status">
      <span className="vd-spinner" aria-hidden="true" />
      <div>
        <strong>
          {state.slow
            ? lastCheck && !lastCheck.repo
              ? 'Refreshing your saved check…'
              : 'Still connecting…'
            : readingProjects
              ? 'Refreshing projects…'
              : 'Checking GitHub access…'}
        </strong>
        {state.slow && (
          <p>
            {readingProjects
              ? 'Your projects will update automatically.'
              : 'Waiting for GitHub access confirmation.'}{' '}
            You can use the tools below.
          </p>
        )}
      </div>
      {canRetryRead && (
        <button className="vd-link" onClick={state.refresh}>
          Retry now
        </button>
      )}
    </div>
  ) : (
    (projectError || githubError) && (
      <div className="vd-connection vd-box" role="alert">
        <div>
          <strong>{projectError ? 'Projects unavailable' : 'GitHub access unconfirmed'}</strong>
          <p>{projectError || githubError}</p>
          {projectError && state.reconnect && <p>{githubError}</p>}
        </div>
        <div className="vd-inline">
          <button className="vd-btn" disabled={busyOrLoading} onClick={state.refresh}>
            Retry
          </button>
          {state.reconnect && (
            <button className="vd-btn" disabled={busyOrLoading} onClick={install}>
              Reconnect GitHub
            </button>
          )}
        </div>
      </div>
    )
  );
  // A pending or failed request is not evidence of a new account.
  return (
    <div className="vd" data-preserve-text="">
      {header}
      {connection}
      {(notice || busy) && (
        <div className="vd-msg" role="status">
          {busy || notice}
        </div>
      )}
      {error && !mode && (
        <div role="alert" className="vd-msg">
          {error}
        </div>
      )}
      <div className={clear ? 'vd-summary vd-clear' : 'vd-summary'} ref={overview} tabIndex={-1}>
        <section className="vd-health">
          <span className="vd-orbit" aria-hidden="true" />
          <div className="vd-label">
            {!project && unknown
              ? lastCheck
                ? lastCheck.repo
                  ? 'Saved check · this tab'
                  : 'Saved check · this device'
                : 'Security overview'
              : unknown
                ? 'Last known score'
                : delta
                  ? 'Latest change score'
                  : 'Security health'}
          </div>
          {project ? (
            <>
              <div className="vd-score">
                {project.lastScore}
                <span> / 100</span>
              </div>
              <p>
                {total
                  ? total + (total === 1 ? ' finding needs' : ' findings need') + ' attention'
                  : !clear
                    ? 'No reported findings. Check coverage before relying on this score.'
                    : delta
                      ? 'No findings in the changed files.'
                      : 'No findings in the supported files scanned.'}
                {deductions && <span className="vd-deductions">{deductions}</span>}
              </p>
            </>
          ) : unknown ? (
            <>
              <h2 className="vd-wait-title">
                {lastCheck
                  ? lastCheck.findings +
                    (lastCheck.findings === 1 ? ' finding' : ' findings') +
                    ' reported'
                  : 'Review your code'}
              </h2>
              <p>
                {lastCheck ? (
                  <>
                    {lastCheck.changeOnly ? 'Change check' : 'Repository scan'} ·{' '}
                    {age(lastCheck.checkedAt)}
                    <br />
                    Live protection unconfirmed.
                  </>
                ) : (
                  'Check a public repository or review local changes with Foxy.'
                )}
              </p>
            </>
          ) : (
            <>
              <h2>Start with your code.</h2>
              <p>Your score appears after your first scan.</p>
            </>
          )}
          {!project && unknown ? (
            <div className="vd-health-footer">
              <span className="vd-wrap">
                {lastCheck?.repo ?? (lastCheck ? 'Previous check' : 'Quick start')}
              </span>
              <a className="vd-btn vd-red vd-lift" href="/scan-public">
                Public scanner <ArrowRight size={15} />
              </a>
            </div>
          ) : (
            <div className="vd-health-footer">
              <span>{project ? (delta ? 'Changed files' : 'Repository scan') : 'GitHub setup'}</span>
              <button
                className="vd-btn vd-red vd-lift"
                disabled={!!busy}
                onClick={project ? review : add}
              >
                {project
                  ? full && total
                    ? 'Review findings'
                    : full
                      ? 'View report'
                      : 'View summary'
                  : startLabel}
                <ArrowRight size={15} />
              </button>
            </div>
          )}
        </section>
        <section className="vd-box vd-repo">
          <div className="vd-between">
            <span className="vd-label">
              {project ? 'Selected repository' : unknown ? 'Available now' : 'How setup works'}
            </span>
            <Shield size={18} />
          </div>
          {project ? (
            <>
              <strong className="vd-wrap text-lg">{repo}</strong>
              <div className="vd-meta">
                <GitBranch size={18} />
                {delta ? project.lastEvent?.replace('_', ' ') : project.lastSha.slice(0, 7)} ·{' '}
                {age(project.lastEventAt)}
              </div>
              <div className="vd-counts">
                {(['Critical', 'High', 'Medium'] as const).map((name, i) => {
                  const n = [project.criticalCount, project.highCount, project.mediumCount][i];
                  return n > 0 ? (
                    <span key={name} data-level={name}>
                      {n} {name}
                    </span>
                  ) : null;
                })}
                {!total && 'No reported findings'}
              </div>
              <div className="vd-between">
                <button className="vd-link" onClick={review} disabled={!!busy}>
                  {full ? 'View report' : 'View summary'} <ArrowUpRight size={18} />
                </button>
                <button
                  className="vd-btn"
                  disabled={busyOrLoading || unknown}
                  onClick={access ? scan : add}
                >
                  {unknown ? 'Access unconfirmed' : access ? 'Scan again' : 'Restore access'}
                </button>
              </div>
            </>
          ) : unknown ? (
            <div className="vd-quick">
              <a href="/foxy#install">
                <Terminal /> Set up Foxy <ArrowUpRight />
              </a>
              <a href="/audit">
                <Globe /> Open SUE audit <ArrowUpRight />
              </a>
              <a href="/settings">
                <Shield /> Account settings <ArrowUpRight />
              </a>
            </div>
          ) : (
            <>
              <ol className="vd-steps">
                <li>
                  {choices.length
                    ? 'Choose from ' + choices.length + ' GitHub repositories.'
                    : 'Choose which repositories GitHub can share.'}
                </li>
                <li>Turn on the scanner and PR reviews together.</li>
                <li>Add a website or set up Foxy in your editor.</li>
              </ol>
              <a className="vd-link" href="/scan-public">
                Scan a public repository once <ArrowUpRight size={18} />
              </a>
            </>
          )}
        </section>
      </div>
      <section id="connected-tools" className="vd-box vd-tools scroll-mt-32">
        <div className="vd-between vd-tools-heading">
          <div>
            <div className="vd-label">Project setup</div>
            <h2>Connected tools</h2>
          </div>
          <div className="vd-meter">
            {unknown ? 'Status pending' : count + ' of 4 set up'}{' '}
            <span aria-hidden="true">
              {[1, 2, 3, 4].map((n) => (
                <i key={n} className={!unknown && n <= count ? 'vd-on' : ''} />
              ))}
            </span>
          </div>
        </div>
        <Tool
          icon={<Scan />}
          name="Repository Scanner"
          description="Full codebase checks"
          status={status}
          done={active}
        >
          <button className="vd-link" disabled={busyOrLoading} onClick={active ? review : configure}>
            {active ? (full ? 'View scan' : 'View summary') : unknown ? 'Refresh' : 'Set up'}{' '}
            <ArrowUpRight size={17} />
          </button>
        </Tool>
        <Tool
          icon={<GitPullRequest />}
          name="PR Review"
          description="Checks on pull requests"
          status={active ? 'Configured' : status}
          done={active}
        >
          {active ? (
            <a
              className="vd-link"
              target="_blank"
              rel="noopener noreferrer"
              href={project.repoUrl + '/pulls'}
            >
              View PRs <ArrowUpRight size={17} />
            </a>
          ) : (
            <button className="vd-link" disabled={busyOrLoading} onClick={configure}>
              {unknown ? 'Refresh' : 'Set up'} <ArrowUpRight size={17} />
            </button>
          )}
        </Tool>
        <Tool
          icon={<Terminal className="vd-terminal" />}
          name="Foxy MCP"
          description="Review edits in your coding agent"
          status={marked ? 'User confirmed' : installerEnabled ? 'Setup needed' : 'Manual setup'}
          done={marked}
        >
          <button className="vd-btn vd-red" disabled={!!busy} onClick={() => open('foxy')}>
            {marked ? 'Manage Foxy' : 'Connect Foxy'} <ArrowRight size={17} />
          </button>
        </Tool>
        <Tool
          icon={<Globe />}
          name="SUE Product Audit"
          description="Check your live website"
          status={audit ? 'Audited in tab' : 'URL needed'}
          done={!!audit}
        >
          {audit ? (
            <button className="vd-link" disabled={!!busy} onClick={openAudit}>
              View audit <ArrowUpRight size={17} />
            </button>
          ) : project ? (
            <button className="vd-btn" disabled={!!busy} onClick={() => open('site')}>
              Add website <ArrowRight size={17} />
            </button>
          ) : (
            <a className="vd-btn" href="/audit">
              Run audit <ArrowRight size={17} />
            </a>
          )}
        </Tool>
      </section>
      <div className="vd-foot vd-between">
        {project && !unknown && (
          <button className="vd-link" disabled={busyOrLoading} onClick={configure}>
            {active ? 'Manage setup' : 'Connect tools'}
          </button>
        )}
        {audit && (
          <button className="vd-link" disabled={!!busy} onClick={() => open('site')}>
            Change website or rerun audit
          </button>
        )}
        {onLastScan && (
          <button className="vd-link" onClick={onLastScan} disabled={!!busy}>
            Previous standalone scan
          </button>
        )}
        {project && (
          <a className="vd-link" href="/scan-public">
            Scan a public repository
          </a>
        )}
      </div>
      {children}
      {project && (
        <ProtectionActivity
          key={`activity:${repo}`}
          session={session}
          repository={project}
          onUpdate={state.save}
          onReview={() => open('summary')}
          paused={!!busy || !!projectError}
          nextReview={
            <FixNext
              key={project.lastSha}
              project={project}
              report={full ? report : null}
              onReview={review}
              disabled={!!busy}
            />
          }
        />
      )}
      {project && !projectError && (
        <RepositoryList
          projects={state.projects}
          selected={repo}
          disabled={!!busy || readingProjects}
          choose={(name) => {
            selectRepository(name);
            overview.current?.focus({ preventScroll: true });
            overview.current?.scrollIntoView({ block: 'start' });
          }}
        />
      )}
      <LaunchTools
        key={`tools:${repo}`}
        active={active}
        marked={marked}
        audited={!!audit}
        complete={
          !!(
            active &&
            full &&
            report?.coverageStatus === 'complete' &&
            !project.criticalCount &&
            !project.highCount
          )
        }
      />
      {(mode === 'new' || mode === 'finish' || mode === 'site') && (
        <ProtectRepositoryPanel
          key={mode === 'new' ? 'new' : repo}
          websiteOnly={mode === 'site'}
          project={mode === 'new' ? undefined : project}
          choices={choices}
          protectedRepos={state.projects}
          busy={busy || (loading ? 'Refreshing…' : '')}
          onRefresh={state.refresh}
          onClose={close}
          onSubmit={connect}
          onInstall={install}
          error={error || githubError || projectError}
        />
      )}
      {mode === 'foxy' && (
        <Panel title="Connect Foxy MCP" onClose={close} busy={false}>
          <FoxyInstructions copied={copied} onCopy={copy} />
          {project && (
            <label className="vd-copy mt-4">
              <input
                type="checkbox"
                checked={marked}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAttestations((previous) => ({ ...previous, [repo]: checked }));
                  writeTab(key(repo, 'agent'), checked);
                }}
              />
              <span className="vd-wrap">
                I’ve tested Foxy in {repo}.
                <small className="block mt-1">
                  Personal checklist for this tab. VibeSane can’t verify your local installation.
                </small>
              </span>
            </label>
          )}
          {connectedMode && (
            <div className="vd-msg">
              {foxy.usage
                ? foxy.usage.used +
                  ' / ' +
                  foxy.usage.limit +
                  ' monthly requests. ' +
                  (foxy.usage.active ? 'Key active. Local installation unconfirmed.' : 'Key inactive.')
                : foxy.error
                  ? 'Usage unavailable.'
                  : 'Checking usage…'}{' '}
              <button className="vd-link" onClick={foxy.refresh}>
                Refresh
              </button>{' '}
              <a className="vd-link" href="/foxy#activity">
                Activity
              </a>
            </div>
          )}
          {busy && <p role="status">{busy}</p>}
          {error && <p role="alert">{error}</p>}
        </Panel>
      )}
      {mode === 'summary' && project && (
        <Panel title={repo} onClose={close} busy={!!busy}>
          <div className="vd-stack">
            <p>
              {delta
                ? 'Latest change only. Open GitHub for check details.'
                : 'The complete findings list is available in the tab where the scan ran. Scan again to refresh it here.'}
            </p>
            <p>
              {project.criticalCount} critical · {project.highCount} high · {project.mediumCount} medium
            </p>
            <a
              className="vd-link"
              href={project.repoUrl + (project.lastEvent === 'pull_request' ? '/pulls' : '/commits')}
              target="_blank"
              rel="noopener noreferrer"
            >
              View on GitHub <ArrowUpRight size={16} />
            </a>
            <button
              className="vd-btn vd-red"
              disabled={busyOrLoading || unknown}
              onClick={access ? scan : add}
            >
              {busy || (access ? 'Scan again' : 'Restore access')}
            </button>
            {error && <p role="alert">{error}</p>}
          </div>
        </Panel>
      )}
    </div>
  );
}
