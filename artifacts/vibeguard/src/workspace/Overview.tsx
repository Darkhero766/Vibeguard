import { Link } from "wouter";
import {
  ArrowRight,
  ArrowUpRight,
  ChartColumn,
  FileText,
  GitPullRequest,
  Layers,
  Lock,
  Terminal,
  Globe,
} from "lucide-react";
import type { Project } from "@/lib/projectSetup";
import { date, label, metrics, useRead, type Context } from "./data";

const plural = (n: number, word: string) =>
  n + " " + word + (n === 1 ? "" : "s");

function Week({ ctx }: { ctx: Context }) {
  const { value, error, retry } = useRead(ctx, "metrics?days=7", metrics);
  const today = new Date().toISOString().slice(0, 10);
  const rows = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.parse(today) - (6 - i) * 86400000);
    const day = d.toISOString().slice(0, 10);
    const row = value?.daily.find((r) => r.day === day);
    return {
      day,
      name: d.toLocaleDateString(undefined, {
        weekday: "short",
        timeZone: "UTC",
      }),
      checks: row?.checks ?? 0,
      incomplete: row?.incomplete ?? 0,
    };
  });
  const top = Math.max(1, ...rows.map((r) => r.checks));
  const count = rows.reduce((sum, r) => sum + r.checks, 0);
  const unknown = rows.reduce((sum, r) => sum + r.incomplete, 0);
  return (
    <section className="ws-card ws-week" aria-label="Weekly activity">
      <div>
        <small>
          <ChartColumn /> Analytics · 7 days · UTC
        </small>
        <h2>Last seven days</h2>
        {error ? (
          <p role="alert">
            Activity unavailable.{" "}
            <button className="ws-inline" onClick={retry}>
              Retry
            </button>
          </p>
        ) : !value ? (
          <p role="status">Loading activity…</p>
        ) : count ? (
          <p>
            {plural(count, "archived check")} · {unknown} incomplete or
            unconfirmed
          </p>
        ) : (
          <p>
            No checks saved in the past seven days. New scans and GitHub checks
            will appear here.
          </p>
        )}
        <Link className="ws-inline" href="/workspace/analytics">
          View analytics <ArrowRight />
        </Link>
      </div>
      {value && (
        <ol className="ws-week-bars" aria-label="Archived checks per day">
          {rows.map((r) => (
            <li key={r.day} title={r.day + " · " + plural(r.checks, "check")}>
              <b>{r.checks}</b>
              <span>
                <i style={{ height: (100 * r.checks) / top + "%" }} />
              </span>
              <time dateTime={r.day}>{r.name}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function ToolCards({ ctx }: { ctx?: Context }) {
  const schedule = ctx?.data.config.cadence;
  return (
    <section className="ws-section" aria-labelledby="ws-tools-title">
      <small>Developer tools</small>
      <h2 id="ws-tools-title">Review and share</h2>
      <div className="ws-tiles">
        <Link
          className="ws-card lilac"
          href={ctx ? "/workspace/foxy" : "/foxy#install"}
        >
          <Terminal />
          <h3>Foxy Activity</h3>
          <p>
            {ctx
              ? "Track manual rechecks and reopen findings that still need work."
              : "Set up local security reviews in your coding agent."}
          </p>
          <strong>
            {ctx ? "View timeline" : "Set up Foxy"} <ArrowRight />
          </strong>
        </Link>
        <a className="ws-card peach" href="/audit">
          <Globe />
          <h3>SUE Audit</h3>
          <p>
            Check your public site for privacy, terms and support information.
          </p>
          <strong>
            Open website audit <ArrowRight />
          </strong>
        </a>
        {ctx ? (
          <Link className="ws-card blue" href="/workspace/reports">
            <FileText />
            <h3>Reports</h3>
            <p>
              {schedule === "off"
                ? "Download a PDF or CSV, or schedule an in-app summary."
                : "Scheduled " +
                  schedule +
                  ". " +
                  (ctx.data.config.due
                    ? "Next report due " + date(ctx.data.config.due) + "."
                    : "View your saved summaries.")}
            </p>
            <strong>
              View reports <ArrowRight />
            </strong>
          </Link>
        ) : (
          <a className="ws-card blue" href="/scan-public">
            <Layers />
            <h3>Public scanner</h3>
            <p>Try a one-time check with a public GitHub URL.</p>
            <strong>
              Open scanner <ArrowRight />
            </strong>
          </a>
        )}
      </div>
    </section>
  );
}

export function Overview({
  ctx,
  project,
  projects,
}: {
  ctx: Context;
  project: Project;
  projects: Project[];
}) {
  const { runs, config, more } = ctx.data;
  const latest = runs[0];
  const full = project.lastEvent === "baseline";
  const levels = [
    ["Critical", project.criticalCount],
    ["High", project.highCount],
    ["Medium", project.mediumCount],
  ] as const;
  const total = levels.reduce((sum, [, n]) => sum + n, 0);
  // A PR can leave lastSha pointing at the push head. Never infer a matching
  // report from counts alone, or link a partial scan to an older score.
  const match =
    latest &&
    latest.kind === project.lastEvent &&
    latest.sha === project.lastSha &&
    latest.total === total &&
    latest.outcome !== "incomplete" &&
    latest.recorded === latest.total;
  const pulls = runs.filter((r) => r.kind === "pull_request");
  const tracked = projects.filter((p) => p.status === "protected").length;
  const extra = config.policy.block.length;
  return (
    <div className="ws-overview">
      <div className="ws-pair ws-highlight">
        <section className="ws-card ws-score">
          <i className="vd-orbit" aria-hidden="true" />
          <small>{full ? "Repository score" : "Latest change score"}</small>
          <div>
            {project.lastScore}
            <span> / 100</span>
          </div>
          <p>
            {plural(total, "finding")} ·{" "}
            {full
              ? match && latest.outcome === "scanned"
                ? "Supported files"
                : "Coverage unconfirmed"
              : "Changed files only"}
          </p>
          {match ? (
            <button className="ws-btn" onClick={() => ctx.select(latest)}>
              Review check <ArrowRight />
            </button>
          ) : (
            <button className="ws-btn" onClick={ctx.scan}>
              Run a new scan <ArrowRight />
            </button>
          )}
        </section>
        <section className="ws-card ws-severity">
          <small>Score breakdown</small>
          <h2>Findings by severity</h2>
          <dl>
            {levels.map(([level, n]) => (
              <div key={level}>
                <dt>
                  <i aria-hidden="true" />
                  {level}
                </dt>
                <dd>{n}</dd>
              </div>
            ))}
          </dl>
          <Link className="ws-inline" href="/workspace/inbox">
            Security Inbox <ArrowRight />
          </Link>
        </section>
      </div>
      {!match && (
        <p className="ws-note">
          {latest?.outcome === "incomplete"
            ? "The latest check was incomplete. The score above is from an earlier check."
            : "No matching archived report for this score. Run a new scan to save finding details."}
        </p>
      )}
      <section className="ws-section" aria-labelledby="ws-snapshot">
        <small>Workspace overview</small>
        <h2 id="ws-snapshot">At a glance</h2>
        <div className="ws-tiles">
          <Link className="ws-card mint" href="/workspace/repositories">
            <Layers />
            <h3>Repositories</h3>
            <p>
              {tracked} tracked {tracked === 1 ? "repository" : "repositories"}{" "}
              in your account.
            </p>
            <strong>
              Manage projects <ArrowRight />
            </strong>
          </Link>
          <Link className="ws-card butter" href="/workspace/pulls">
            <GitPullRequest />
            <h3>Pull Requests</h3>
            <p>
              {pulls.length
                ? plural(pulls.length, "PR check") +
                  " in " +
                  (more ? "the last " : "") +
                  plural(runs.length, "saved check") +
                  "."
                : "See live pull requests and their matching security checks."}
            </p>
            <strong>
              Review PRs <ArrowRight />
            </strong>
          </Link>
          <Link className="ws-card blue" href="/workspace/rules">
            <Lock />
            <h3>Security Rules</h3>
            <p>
              High and Critical findings fail the check.{" "}
              {extra
                ? plural(extra, "additional rule") + " enabled."
                : "Default rules only."}
            </p>
            <strong>
              Manage rules <ArrowRight />
            </strong>
          </Link>
        </div>
      </section>
      <div className="ws-section">
        <Week ctx={ctx} />
      </div>
      <section
        className="ws-section ws-history-panel"
        aria-labelledby="ws-history-title"
      >
        <small>Security Inbox</small>
        <div className="ws-row">
          <h2 id="ws-history-title">Recent checks</h2>
          {latest && (
            <Link className="ws-inline" href="/workspace/inbox">
              All checks <ArrowRight />
            </Link>
          )}
        </div>
        {runs.slice(0, 5).map((r) => (
          <button key={r.id} className="ws-list" onClick={() => ctx.select(r)}>
            <b>
              {label(r)} · {r.sha.slice(0, 8)}
            </b>
            <span className="ws-tag" data-tone={r.outcome}>
              {r.recorded < r.total ? "Partial list" : r.outcome}
            </span>
            <time dateTime={r.created}>{date(r.created)}</time>
            <ArrowUpRight />
          </button>
        ))}
        {!latest && (
          <div className="ws-row ws-first">
            <p>
              Start a check to see the revision, results and files that need
              attention.
            </p>
            <button className="ws-btn yellow" onClick={ctx.scan}>
              Start a scan <ArrowRight />
            </button>
          </div>
        )}
      </section>
      <ToolCards ctx={ctx} />
    </div>
  );
}
