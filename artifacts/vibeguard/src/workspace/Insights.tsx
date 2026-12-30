import { useState } from 'react';
import { CalendarDays, Download, FileText, ArrowUpRight } from 'lucide-react';
import { metrics, useRead, useWrite, type Context, type Config } from './data';
import { download, type Report } from './exports';

function Exports({
  repo,
  report,
  compact = false,
}: {
  repo: string;
  report: Report;
  compact?: boolean;
}) {
  return (
    <div className="ws-actions">
      <button
        className={compact ? 'ws-inline' : 'ws-btn black'}
        onClick={() => download(repo, report, 'pdf')}
      >
        {compact ? 'PDF' : 'Download PDF'}
        <ArrowUpRight />
      </button>
      <button className={compact ? 'ws-inline' : 'ws-btn'} onClick={() => download(repo, report, 'csv')}>
        {compact ? 'CSV' : 'Export CSV'}
        <Download />
      </button>
    </div>
  );
}
function Schedule({ ctx }: { ctx: Context }) {
  const { config } = ctx.data;
  const [cadence, choose] = useState(config.cadence);
  const { error, busy, write } = useWrite(ctx);
  return (
    <details className="ws-card">
      <summary>
        <CalendarDays /> Schedule report · {config.cadence}
      </summary>
      <p>
        Save aggregate reports here at the next UTC period boundary. Weekly periods begin Monday.
        Collection resumes when the server wakes. No email is sent.
      </p>
      {config.due && <p>Next period ends {new Date(config.due).toUTCString()}</p>}
      <div className="ws-actions">
        <select
          aria-label="Schedule frequency"
          value={cadence}
          onChange={(e) => choose(e.target.value as Config['cadence'])}
        >
          <option value="off">Off</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
        <button
          disabled={busy || cadence === config.cadence}
          className="ws-btn yellow"
          onClick={() =>
            write('settings', { policy: config.policy, version: config.version, cadence }, ctx.refresh)
          }
        >
          Save schedule
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
function Papers() {
  return (
    <svg
      className="ws-paper"
      aria-hidden="true"
      viewBox="0 0 220 190"
      stroke="currentColor"
      strokeWidth="3.5"
      fill="#fffbef"
      strokeLinejoin="round"
    >
      <path d="M42 35h108v133H42Z" transform="rotate(-12 96 102)" />
      <path d="M52 24h108v140H52Z" transform="rotate(-6 106 94)" />
      <path d="M66 12h81l31 31v111H66Z" />
      <path d="M147 12v31h31M81 35h44M81 48h38M81 61h56M81 133h50M81 143h36" fill="none" />
      <path d="M81 117h75M86 116V99h11v17m12 0V87h11v29m12 0V74h11v42" fill="#ffcf24" />
      <path d="m170 104 34 13q0 45-34 60-34-15-34-60Z" fill="#ffd02d" />
      <path fill="none" d="m154 137 11 11 21-24" strokeWidth="6" />
    </svg>
  );
}
function Trend({
  rows,
  days,
}: {
  rows: { day: string; checks: number; observations: number; resolved: number }[];
  days: number;
}) {
  if (!rows.length) return <p>No archived checks in this period.</p>;
  const top = Math.max(4, ...rows.flatMap((r) => [r.resolved, r.observations]));
  const end = Date.parse(new Date().toISOString().slice(0, 10));
  const x = (day: string) => 40 + 650 * (1 - (end - Date.parse(day)) / 86400000 / (days - 1));
  const y = (n: number) => 210 - (180 * n) / top;
  return (
    <>
      <div className="ws-actions">
        <b style={{ color: '#b52e20' }}>● Observations</b>
        <b style={{ color: '#516428' }}>● Marked resolved</b>
      </div>
      <svg
        className="ws-chart"
        viewBox="0 0 730 250"
        role="img"
        aria-label="Manual resolutions and finding observations by UTC day. See daily table below."
      >
        {[...new Set([0, Math.ceil(top / 4), Math.ceil(top / 2), Math.ceil((3 * top) / 4), top])].map(
          (n) => (
            <g key={n}>
              <path stroke="#cfc7bc" d={'M40 ' + y(n) + 'h650'} />
              <text x="28" y={y(n) + 5} textAnchor="end">
                {n}
              </text>
            </g>
          ),
        )}
        {[0, 1, 2, 3, 4].map((n) => {
          const d = new Date(end - Math.round(((days - 1) * n) / 4) * 86400000)
            .toISOString()
            .slice(0, 10);
          return (
            <text key={d} x={x(d)} y={239} textAnchor="middle">
              {d.slice(5)}
            </text>
          );
        })}
        {(['resolved', 'observations'] as const).map((k, i) => (
          <g key={k} stroke={i ? '#d13929' : '#657636'} strokeWidth="3" fill="none">
            {rows.map((r, j) => (
              <g key={r.day}>
                {j > 0 && Date.parse(r.day) - Date.parse(rows[j - 1].day) === 86400000 && (
                  <line x1={x(rows[j - 1].day)} x2={x(r.day)} y1={y(rows[j - 1][k])} y2={y(r[k])} />
                )}
                <circle fill="#fffaf2" cx={x(r.day)} cy={y(r[k])} r={i ? 4 : 6}>
                  <title>{r.day + ' · ' + r[k] + ' ' + k}</title>
                </circle>
              </g>
            ))}
          </g>
        ))}
      </svg>
      <details>
        <summary>Daily values · UTC</summary>
        {rows.map((r) => (
          <p key={r.day}>
            {r.day} · {r.checks} checks · {r.observations} observations · {r.resolved} marked resolved
          </p>
        ))}
      </details>
    </>
  );
}
export function Insights({ ctx, reports }: { ctx: Context; reports: boolean }) {
  const [days, set] = useState(30);
  const { value, error, retry } = useRead(ctx, 'metrics?days=' + days, metrics);
  const totals = value?.daily.reduce(
    (s, r) => ({
      checks: s.checks + r.checks,
      observations: s.observations + r.observations,
      incomplete: s.incomplete + r.incomplete,
    }),
    { checks: 0, observations: 0, incomplete: 0 },
  );
  const count = (resolved: boolean, level?: string) =>
    value?.states
      .filter((x) => (x.state === 'resolved') === resolved && (!level || x.severity === level))
      .reduce((s, r) => s + r.amount, 0) ?? 0;
  const day = (offset: number) => new Date(Date.now() - 86400000 * offset).toISOString().slice(0, 10);
  const period = day(days - 1) + ' to ' + day(0);
  return (
    <>
      <div className="ws-row">
        <div className="ws-tabs">
          {[7, 30, 90].map((d) => (
            <button key={d} aria-pressed={days === d} onClick={() => set(d)}>
              {d}D
            </button>
          ))}
        </div>
        <small>{period} UTC</small>
      </div>
      {error ? (
        <p role="alert">
          {error} <button onClick={retry}>Retry</button>
        </p>
      ) : !value || !totals ? (
        <p role="status">Calculating…</p>
      ) : (
        <>
          {reports ? (
            <>
              <section className="ws-card blue ws-row">
                <div>
                  <small>Last {days} days</small>
                  <h2>Security report</h2>
                  <p>
                    {totals.checks} checks · {totals.observations} observations
                  </p>
                  <Exports repo={ctx.repo} report={{ ...totals, period }} />
                </div>
                <Papers />
              </section>
              <Schedule ctx={ctx} />
              <h2>Report history</h2>
              {!value.reports.length && <p>Scheduled reports will appear here.</p>}
              {value.reports.map((r) => (
                <div className="ws-history ws-row" key={r.finish}>
                  <b>
                    <FileText /> {r.cadence} security summary
                  </b>
                  <span>Through {new Date(Date.parse(r.finish) - 1).toISOString().slice(0, 10)}</span>
                  <Exports
                    compact
                    repo={ctx.repo}
                    report={{
                      ...r,
                      period:
                        r.start.slice(0, 10) +
                        ' to ' +
                        new Date(Date.parse(r.finish) - 1).toISOString().slice(0, 10),
                    }}
                  />
                </div>
              ))}
            </>
          ) : (
            <>
              <div className="ws-stats">
                <div>
                  Open or queued<b>{count(false)}</b>
                </div>
                <div>
                  Marked resolved<b>{count(true)}</b>
                </div>
                <div>
                  Median to resolution
                  <b>
                    {value.median === null
                      ? '—'
                      : value.median < 3600
                        ? Math.round(value.median / 60) + 'm'
                        : (value.median / 3600).toFixed(1) + 'h'}
                  </b>
                </div>
              </div>
              <section className="ws-card">
                <h2>Findings over time</h2>
                <Trend days={days} rows={value.daily} />
              </section>
              <h2>Open by severity</h2>
              <div className="ws-actions">
                {['Critical', 'High', 'Medium'].map((k) => (
                  <b key={k}>
                    {count(false, k)} {k}
                  </b>
                ))}
              </div>
              {!!count(false) && (
                <div className="ws-bar">
                  {['Critical', 'High', 'Medium'].map((k, i) => (
                    <span
                      key={k}
                      style={{
                        width: (100 * count(false, k)) / count(false) + '%',
                        background: ['#da5545', '#ffa994', '#ffe285'][i],
                      }}
                    />
                  ))}
                </div>
              )}
            </>
          )}
          <p>
            Includes archived scans and change checks only. Repeated observations can describe the same
            issue. {totals.incomplete} checks have incomplete or unconfirmed coverage. Resolution is
            manual and counts findings recorded in the selected period. Missing dates have no recorded
            checks.
          </p>
        </>
      )}
    </>
  );
}
