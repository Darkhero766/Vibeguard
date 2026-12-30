import { useRef, useState, useEffect, type ReactNode } from 'react';
import { ArrowRight, Github, Globe, Terminal, X } from 'lucide-react';
import { connectedMode, installerEnabled } from '@/hooks/useFoxyUsage';
import { installCommand, publicWebsite, type Project } from '@/lib/projectSetup';

export function Panel({
  title,
  busy,
  onClose,
  children,
}: {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="vd-panel vd-box"
      aria-labelledby="vd-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="vd-between">
        <span className="vd-label">Project setup</span>
        <button aria-label="Close" onClick={onClose} disabled={busy}>
          <X />
        </button>
      </div>
      <h2 id="vd-title">{title}</h2>
      {children}
    </dialog>
  );
}

export function FoxyInstructions({ copied, onCopy }: { copied: string; onCopy: () => void }) {
  return (
    <div className="vd-stack">
      {installerEnabled ? (
        <>
          <p>
            Run this command in the repository’s terminal. Review the changes and approve your coding
            agent’s setup.
          </p>
          <code className="vd-code">{installCommand}</code>
          <button className="vd-btn" type="button" onClick={onCopy}>
            Copy command
          </button>
          <span role="status">{copied}</span>
        </>
      ) : (
        <p>
          Installation is disabled for this deployment. See the agent setup guide for release details.
        </p>
      )}
      {connectedMode && (
        <p>
          For connected scans, run <code>foxy login</code> and approve the browser prompt. Local scans
          work offline.
        </p>
      )}
      <div className="vd-between">
        <a className="vd-link" href="/foxy#install">
          Agent setup guide
        </a>
        {connectedMode && (
          <a className="vd-link" href="/settings#foxy-account">
            Account settings
          </a>
        )}
      </div>
    </div>
  );
}

export type Setup = { repo: string; url?: string; copy: boolean; baseline: boolean };
type Props = {
  websiteOnly: boolean;
  project?: Project;
  choices: string[];
  protectedRepos: Project[];
  busy: string;
  onInstall: () => void;
  onSubmit: (setup: Setup) => void;
  onClose: () => void;
  error: string;
  onRefresh: () => void;
};
export function ProtectRepositoryPanel({
  websiteOnly,
  project,
  choices,
  protectedRepos,
  busy,
  onInstall,
  onSubmit,
  onClose,
  error,
  onRefresh,
}: Props) {
  const [repo, setRepo] = useState(project?.repo ?? (choices.length === 1 ? choices[0] : ''));
  const [site, setSite] = useState('');
  const [copy, setCopy] = useState(false);
  const [invalid, setInvalid] = useState('');
  const existing = protectedRepos.some((p) => p.repo === repo && p.status === 'protected');
  const available = websiteOnly || choices.includes(repo);
  return (
    <Panel
      title={websiteOnly ? 'Audit your website' : project ? 'Finish setup' : 'Protect a repository'}
      busy={!!busy}
      onClose={onClose}
    >
      <form
        className="vd-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!repo || !available || busy) return;
          try {
            const url = site.trim() || websiteOnly ? publicWebsite(site) : undefined;
            setInvalid('');
            onSubmit({ repo, url, copy: installerEnabled && copy, baseline: !websiteOnly && !existing });
          } catch (e) {
            setInvalid((e as Error).message);
          }
        }}
      >
        {project ? (
          <strong className="vd-wrap">{project.repo}</strong>
        ) : (
          choices.length > 0 && (
            <label>
              GitHub repository
              <select required value={repo} disabled={!!busy} onChange={(e) => setRepo(e.target.value)}>
                <option value="">Choose a repository</option>
                {choices.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )
        )}
        {!websiteOnly && (
          <>
            <div className="vd-between">
              <button className="vd-link" type="button" disabled={!!busy} onClick={onInstall}>
                <Github size={17} />
                {choices.length ? 'Manage GitHub access' : 'Connect GitHub'}
              </button>
              <button className="vd-link" type="button" onClick={onRefresh} disabled={!!busy}>
                Refresh list
              </button>
            </div>
            <p>
              {existing && available
                ? 'Repository Scanner and PR Review are already configured.'
                : 'Run a baseline scan and turn on push and pull request checks. Each new repository uses one protected scan.'}
            </p>
          </>
        )}
        {(websiteOnly || (choices.length > 0 && (!project || available))) && (
          <>
            <label>
              <span className="vd-inline">
                <Globe size={18} />
                SUE website audit {websiteOnly ? '' : '(optional)'}
              </span>
              <input
                type="url"
                placeholder="https://your-app.com"
                value={site}
                required={websiteOnly}
                disabled={!!busy}
                onChange={(e) => {
                  setSite(e.target.value);
                  setInvalid('');
                }}
              />
            </label>
            <small>
              Enter a public website you’re authorized to audit. Uses one audit from your plan. This
              project link lasts for this tab.
            </small>
            {!websiteOnly && installerEnabled && (
              <label className="vd-copy">
                <input
                  type="checkbox"
                  checked={copy}
                  disabled={!!busy}
                  onChange={(e) => setCopy(e.target.checked)}
                />
                <span>
                  Copy Foxy MCP setup command
                  <small>Run it locally to finish connecting your agent.</small>
                </span>
                <Terminal size={20} />
              </label>
            )}
            <button disabled={!!busy || !available} className="vd-btn vd-red">
              {busy ||
                (websiteOnly
                  ? 'Run audit'
                  : existing && !copy && !site
                    ? 'Open project'
                    : 'Connect tools')}{' '}
              <ArrowRight size={18} />
            </button>
          </>
        )}
        {(invalid || error) && <p role="alert">{invalid || error}</p>}
        {!websiteOnly && (
          <a className="vd-link" href="/scan-public">
            Scan a public repository once
          </a>
        )}
      </form>
    </Panel>
  );
}
