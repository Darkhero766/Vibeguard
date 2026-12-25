import { SiteHeader, pages, route, planName } from "@/components/SiteHeader";
import { SecurityDashboard } from "@/components/SecurityDashboard";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, useRef } from "react";
import { Link, useLocation } from "wouter";
import {
  PanelLeftClose,
  PanelLeftOpen,
  House,
  Settings,
  GitBranch,
  Plus,
  Menu,
  ArrowUpRight,
  RefreshCw,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useProjects } from "@/hooks/useProjects";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { apiUrl } from "@/lib/api";
import {
  baselineResult,
  projectRequest,
  writeTab,
  storageKey,
} from "@/lib/projectSetup";
import { summary, useRead, type Context, type Run, type Scope } from "./data";
import { Inbox, Foxy, PullRequests } from "./Reviews";
import { Insights } from "./Insights";
import Rules from "./Rules";
import { Overview, ToolCards } from "./Overview";
import { DashboardFooter, DashboardGuide } from "@/components/DashboardFooter";
import "./workspace.css";

const sidebarKey = "vibesane.workspace.sidebar";
function sidebarPreference() {
  try {
    const saved = localStorage.getItem(sidebarKey);
    if (saved === "closed" || saved === "open") return saved === "closed";
    return window.matchMedia("(max-width: 1100px)").matches;
  } catch {
    return false;
  }
}

type Projects = ReturnType<typeof useProjects>;
type HomeProps = { path: string; onLastScan?: () => void };
export default function Workspace({ path, onLastScan }: HomeProps) {
  const { user, session, authLoading } = useAuth();
  if (authLoading) return <p role="status">Loading account…</p>;
  if (!user || !session || user.id !== session.user.id)
    return (
      <div className="ws-gate">
        <h1>Security workspace</h1>
        <a className="ws-btn yellow" href="/auth?mode=signin">
          Sign in to continue →
        </a>
      </div>
    );
  return (
    <Shell
      key={user.id}
      path={path}
      onLastScan={onLastScan}
      uid={user.id}
      token={session.access_token}
    />
  );
}
function Shell({
  path,
  onLastScan,
  uid,
  token,
}: HomeProps & {
  uid: string;
  token: string;
}) {
  const [client] = useState(() => new QueryClient());
  const state = useProjects(uid, token);
  const repo = state.project?.repo ?? "";
  return (
    <QueryClientProvider client={client}>
      <Body {...{ state, path, uid, token, repo, onLastScan }} />
    </QueryClientProvider>
  );
}
export function Body({
  path,
  onLastScan,
  state,
  uid,
  token,
  repo,
}: Scope & HomeProps & { state: Projects; uid: string }) {
  const { usage, user } = useAuth();
  const [, go] = useLocation();
  const [settingUp, setSettingUp] = useState(false);
  const [scan, showScan] = useState(false);
  const [expanded, toggle] = useState(false);
  const [folded, fold] = useState(sidebarPreference);
  const sidebarSwitch = useRef<HTMLButtonElement>(null);
  function changeSidebar(closed: boolean) {
    fold(closed);
    try {
      localStorage.setItem(sidebarKey, closed ? "closed" : "open");
    } catch {
      /* usable without storage */
    }
  }
  const menu = useRef<HTMLButtonElement>(null);
  function onSidebarKey(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape") return;
    if (window.matchMedia("(min-width: 851px)").matches) {
      changeSidebar(true);
      sidebarSwitch.current?.focus();
    } else if (expanded) {
      toggle(false);
      menu.current?.focus();
    }
  }

  const [selection, choose] = useState<{
    repo: string;
    run?: Run;
    id?: string;
    n?: number;
  }>();
  const focus = selection?.repo === repo ? selection : undefined;
  const {
    value: data,
    error,
    retry,
  } = useRead({ repo, token }, state.projectError ? "" : "summary", summary);
  const page = pages.find((p) => route(p[0]) === path);
  const slug = page?.[0];
  const title = useRef<HTMLHeadingElement>(null);
  const display = String(
    user?.user_metadata?.full_name || user?.user_metadata?.name || "",
  )
    .trim()
    .split(/\s+/)[0]
    .slice(0, 42);
  const project = state.project;
  const previous = useRef(project);
  useEffect(() => {
    const prior = previous.current;
    previous.current = project;
    if (
      prior &&
      project &&
      prior.repo === project.repo &&
      (prior.lastSha !== project.lastSha ||
        prior.lastEventAt !== project.lastEventAt)
    )
      retry();
  }, [project, retry]);
  const ctx =
    data && data.repo === repo
      ? {
          repo,
          token,
          data,
          refresh: retry,
          scan: () => showScan(true),
          select: (run: Run | string, n?: number) => {
            choose(
              typeof run === "string" ? { repo, id: run, n } : { repo, run, n },
            );
            go("/workspace/inbox");
          },
        }
      : null;
  const open = () => {
    toggle(false);
    choose(undefined);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    toggle(false);
    title.current?.focus({ preventScroll: true });
    document.title = (page?.[1] ?? "Workspace") + " · VibeSane";
    const anchor = window.location.hash;
    if (anchor === "#new-scan") {
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
      showScan(true);
    } else if (anchor === "#connected-tools" || anchor === "#how-it-works") {
      document.getElementById(anchor.slice(1))?.scrollIntoView();
    } else window.scrollTo(0, 0);
    return () => {
      document.title = "VibeSane";
    };
  }, [page]);
  const refresh = () => {
    choose(undefined);
    state.refresh();
    retry();
  };
  const failed =
    state.projectError ||
    error ||
    (data && data.repo !== repo
      ? "Cannot confirm the selected repository."
      : "");
  const waiting = state.readingProjects || (!ctx && repo && !data);
  return (
    <>
      <div id="top" className="ws" data-preserve-text="">
        <SiteHeader path={path} scan={() => showScan(true)} busy={settingUp} />
        <div className="ws-toolbar">
          <button
            className="ws-fold"
            ref={sidebarSwitch}
            aria-expanded={!folded}
            aria-controls="ws-navigation"
            onKeyDown={onSidebarKey}
            aria-label={folded ? "Show sidebar" : "Hide sidebar"}
            onClick={() => changeSidebar(!folded)}
          >
            {folded ? <PanelLeftOpen /> : <PanelLeftClose />}
            {folded ? "Show sidebar" : "Hide sidebar"}
          </button>
          <button
            ref={menu}
            className="ws-mobile"
            onKeyDown={onSidebarKey}
            aria-controls="ws-navigation"
            aria-expanded={expanded}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              toggle(!expanded);
            }}
          >
            <Menu size={20} />
            Menu
          </button>
          <label className="ws-picker vd-picker">
            <GitBranch size={18} />
            {repo ? (
              <select
                aria-label="Selected repository"
                disabled={settingUp}
                value={repo}
                onChange={(e) => {
                  choose(undefined);
                  state.select(e.target.value);
                }}
              >
                {state.projects.map((p) => (
                  <option key={p.repo} value={p.repo}>
                    {p.repo}
                  </option>
                ))}
              </select>
            ) : (
              <span>Workspace</span>
            )}
          </label>
          {slug === "" && (
            <button
              aria-label="Refresh workspace"
              className="ws-inline ws-refresh"
              disabled={settingUp || state.loading}
              onClick={refresh}
            >
              <RefreshCw />
              <span>Refresh</span>
            </button>
          )}
        </div>
        {scan && (
          <Scan
            state={state}
            uid={uid}
            token={token}
            close={() => showScan(false)}
            done={(id) => {
              showScan(false);
              choose({ repo, id });
              retry();
              go("/workspace/inbox");
            }}
          />
        )}
        <div className={folded ? "ws-grid folded" : "ws-grid"}>
          <aside
            className={expanded ? "ws-sidebar expanded" : "ws-sidebar"}
            onKeyDown={onSidebarKey}
          >
            <nav id="ws-navigation" aria-label="Workspace">
              <small>Workspace</small>
              {pages.map(([id, title, Icon]) => (
                <Link
                  href={route(id)}
                  aria-current={slug === id ? "page" : undefined}
                  key={id}
                  onClick={open}
                >
                  <Icon />
                  {title}
                  {id === "inbox" && ctx && ctx.data.runs[0]?.total > 0 && (
                    <span
                      title="Latest check observations"
                      className="ws-badge"
                    >
                      {ctx.data.runs[0].total}
                    </span>
                  )}
                </Link>
              ))}
              <a href="/settings">
                <Settings />
                Settings
              </a>
            </nav>
            {usage && usage.owner === uid && (
              <div className="ws-usage">
                <small>{planName(user?.email, usage.plan)} plan</small>
                <small>
                  {usage.scans_used} {usage.scans_used === 1 ? "scan" : "scans"}{" "}
                  used
                </small>
                <a className="ws-inline" href="/settings">
                  Plan details <ArrowUpRight />
                </a>
              </div>
            )}
          </aside>
          <main
            className={slug === "" ? "ws-home" : undefined}
            key={slug ? slug + repo : slug}
          >
            {slug === "" ? (
              <>
                <SecurityDashboard
                  state={state}
                  firstName={display}
                  onLastScan={onLastScan}
                  onBusy={setSettingUp}
                >
                  {project && ctx && !failed && !waiting ? (
                    <Overview
                      key={repo}
                      ctx={ctx}
                      project={project}
                      projects={state.projects}
                    />
                  ) : (
                    <>
                      {project &&
                        !state.projectError &&
                        (failed ? (
                          <p className="ws-note" role="alert">
                            Archived checks unavailable.{" "}
                            <button className="ws-inline" onClick={retry}>
                              Retry history
                            </button>
                          </p>
                        ) : (
                          <p role="status">Loading saved checks…</p>
                        ))}
                      <ToolCards />
                    </>
                  )}
                </SecurityDashboard>
                <DashboardGuide uid={uid} />
              </>
            ) : (
              <>
                <div className="ws-row">
                  <small className="ws-kicker">
                    <i />
                    {slug && project
                      ? repo.split("/")[1] + " / " + page?.[1]
                      : "Security overview"}
                  </small>
                  <button
                    aria-label="Refresh workspace"
                    className="ws-inline"
                    onClick={refresh}
                  >
                    <RefreshCw />
                    Refresh
                  </button>
                </div>
                <h1 tabIndex={-1} ref={title}>
                  {page ? page[1] : "Page unavailable"}
                </h1>
                {!page ? (
                  <Link href="/workspace">Back to overview</Link>
                ) : slug === "repositories" ? (
                  <Repositories state={state} />
                ) : failed ? (
                  <p role="alert">
                    {failed}{" "}
                    <button className="ws-inline" onClick={refresh}>
                      Retry
                    </button>
                  </p>
                ) : waiting ? (
                  <p role="status">Loading checks…</p>
                ) : !project || !ctx ? (
                  <>
                    <div className="ws-card">
                      <h2>Start with a repository</h2>
                      <p>
                        Choose a GitHub repository to start your security
                        history.
                      </p>
                      <a className="ws-btn yellow" href="/#connect-repo">
                        Connect repository <ArrowRight />
                      </a>
                    </div>
                  </>
                ) : slug === "inbox" ? (
                  <Inbox
                    key={focus?.id ?? focus?.run?.id ?? "latest"}
                    ctx={ctx}
                    focus={focus}
                  />
                ) : slug === "pulls" ? (
                  <PullRequests ctx={ctx} />
                ) : slug === "foxy" ? (
                  <Foxy ctx={ctx} uid={uid} />
                ) : slug === "rules" ? (
                  <Rules ctx={ctx} />
                ) : (
                  <Insights ctx={ctx} reports={slug === "reports"} />
                )}
                {slug && (
                  <Link
                    href="/workspace"
                    onClick={open}
                    className="ws-inline ws-return"
                  >
                    <House /> Back to overview
                  </Link>
                )}
              </>
            )}
          </main>
        </div>
      </div>
      <DashboardFooter onHome={slug === ""} />
    </>
  );
}

function Repositories({ state }: { state: Projects }) {
  const [q, search] = useState(""),
    [filter, set] = useState("All");
  const [, go] = useLocation();
  const known = new Map(state.projects.map((p) => [p.repo, p]));
  const list = [...new Set([...known.keys(), ...state.choices])].filter(
    (repo) =>
      repo.toLowerCase().includes(q.toLowerCase()) &&
      (filter === "All" || (filter === "Tracked") === known.has(repo)),
  );
  const [page, at] = useState(0);
  const offset =
    Math.min(page, Math.max(0, Math.ceil(list.length / 20) - 1)) * 20;
  return (
    <>
      <div className="ws-row">
        <input
          type="search"
          aria-label="Search repositories"
          placeholder="Search repositories…"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            at(0);
          }}
        />
        <select
          aria-label="Repository status"
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            at(0);
          }}
        >
          {["All", "Tracked", "Needs setup"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <a href="/#connect-repo" className="ws-btn yellow">
          Connect repository
        </a>
      </div>
      {state.loading && <p role="status">Refreshing GitHub access…</p>}
      {(state.githubError || state.projectError) && (
        <p role="alert">{state.githubError || state.projectError}</p>
      )}
      <section className="ws-card">
        {!list.length && !state.loading && <p>No matching repositories.</p>}
        {list.slice(offset, offset + 20).map((repo) => {
          const p = known.get(repo);
          return (
            <button
              key={repo}
              className="ws-list repos"
              onClick={() => {
                if (p) {
                  state.select(repo);
                  go("/workspace");
                } else window.location.assign("/#connect-repo");
              }}
            >
              <b>{repo}</b>
              <span>
                {p
                  ? p.lastScore +
                    "/100 · " +
                    (p.lastEvent === "baseline" ? "Repo" : "Change")
                  : "—"}
              </span>
              <span>
                {p
                  ? p.highCount + p.criticalCount + p.mediumCount + " findings"
                  : "No score"}
              </span>
              <span className="ws-tag">
                {state.loading || state.projectError || state.githubError
                  ? "Unconfirmed"
                  : !p
                    ? "Needs setup"
                    : state.choices.includes(repo) && p.status === "protected"
                      ? "Active"
                      : "Check access"}
              </span>
              <ArrowUpRight />
            </button>
          );
        })}
      </section>
      <div className="ws-row">
        <span>{list.length} repositories</span>
        {offset > 0 && (
          <button onClick={() => at(offset / 20 - 1)}>Previous</button>
        )}
        {list.length > offset + 20 && (
          <button onClick={() => at(offset / 20 + 1)}>Next</button>
        )}
        <a
          className="ws-inline"
          href="https://github.com/settings/installations"
        >
          Manage GitHub access <ArrowUpRight />
        </a>
      </div>
    </>
  );
}

function Scan({
  state,
  uid,
  token,
  close,
  done,
}: {
  state: Projects;
  uid: string;
  token: string;
  close: () => void;
  done: (id: string) => void;
}) {
  const [busy, set] = useState(false);
  const [error, fail] = useState("");
  const { refreshUsage } = useAuth();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const project = state.project;
  async function run() {
    if (busy || !project || !state.choices.includes(project.repo)) return;
    const task = new AbortController();
    controller.current = task;
    set(true);
    fail("");
    try {
      const raw = await projectRequest(
        apiUrl("/api/protection"),
        token,
        { repoUrl: project.repoUrl, workspace: true },
        task.signal,
      );
      if (raw.partial && raw.archived && typeof raw.runId === "string") {
        done(raw.runId);
        return;
      }
      const result = baselineResult(project.repoUrl, raw);
      state.save(result.project);
      writeTab(storageKey(uid, project.repo, "baseline"), result.report);
      void refreshUsage().catch(() => undefined);
      if (raw.archived !== true || typeof raw.runId !== "string") {
        fail(
          "Scan returned but archiving is unconfirmed. Check the latest summary on Home.",
        );
        return;
      }
      done(raw.runId);
    } catch {
      if (!task.signal.aborted)
        fail("Could not confirm the scan. Refresh before retrying.");
    } finally {
      set(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent className="ws-scan">
        <DialogTitle>New scan</DialogTitle>
        <DialogDescription>
          {project
            ? "Run a fresh scan for " +
              project.repo +
              " or choose a different source."
            : "Connect a repository or run a public scan."}
        </DialogDescription>
        {project && (
          <button
            className="vg-button border-2 bg-accent p-3 font-bold"
            onClick={run}
            disabled={
              busy ||
              state.loading ||
              !!state.projectError ||
              !!state.githubError ||
              !state.choices.includes(project.repo)
            }
          >
            {busy
              ? "Scanning…"
              : state.loading
                ? "Checking access…"
                : state.choices.includes(project.repo)
                  ? "Scan selected repository"
                  : "GitHub access required"}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        {!busy && (
          <>
            <a href="/#connect-repo" onClick={close}>
              Connect repository →
            </a>
            <a href="/scan-public">Scan a public repository →</a>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
