import { useEffect, useRef, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Bell,
  GitBranch,
  Users,
  UserPlus,
  Crown,
  Check,
  Activity,
} from "lucide-react";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { planName } from "@/components/SiteHeader";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import {
  request,
  trends,
  dateLabel,
  dateTime,
  number,
  useDirectory,
  type Trends,
  type Filter,
  type Customer,
} from "./adminData";
import "./AdminPage.css";

export default function AdminPage() {
  const { user, session, authLoading } = useAuth();
  const allowed =
    user && user.id === session?.user.id && planName(user.email) === "Admin";
  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <main className="ws ad-main" data-preserve-text="">
        {authLoading ? (
          <p role="status">Checking access…</p>
        ) : allowed ? (
          <PrivateDashboard
            key={user.id}
            uid={user.id}
            token={session.access_token}
          />
        ) : (
          <section className="ws-card">
            <h1>Admin access required</h1>
            <a
              className="ws-btn yellow"
              href={user ? "/" : "/auth?mode=signin"}
            >
              {user ? "Return home" : "Sign in"} <ArrowRight />
            </a>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}

// Do not share customer records with any other session or persist the query cache.
function PrivateDashboard({ uid, token }: { uid: string; token: string }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchInterval: 60000,
            refetchIntervalInBackground: false,
            refetchOnWindowFocus: true,
          },
        },
      }),
  );
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <Dashboard uid={uid} token={token} />
    </QueryClientProvider>
  );
}
function Dashboard({ uid, token }: { uid: string; token: string }) {
  const key = "vs.admin.lastSeen." + uid;
  const [since, setSince] = useState(() => {
    try {
      const t = localStorage.getItem(key);
      if (t && new Date(t).toISOString() === t && Date.parse(t) <= Date.now())
        return t;
    } catch {
      /* Private browsing */
    }
    return "";
  });
  const [filters, setFilters] = useState<Filter>({ page: 0 });
  const [selected, select] = useState("");
  const [message, notify] = useState("");
  const list = useRef<HTMLElement>(null);
  const client = useQueryClient();
  const stats = useQuery({
    queryKey: ["traction"],
    queryFn: async ({ signal }) =>
      trends.parse(
        await request(
          token,
          "traction" + (since ? "?since=" + encodeURIComponent(since) : ""),
          undefined,
          signal,
        ),
      ),
  });
  const data = stats.data;
  function mark(time: string) {
    try {
      localStorage.setItem(key, time);
    } catch {
      /* Tab-only fallback */
    }
    setSince(time);
  }
  useEffect(() => {
    if (!since && data) mark(data.updated);
  }, [data, since]);
  function filter(next: Filter) {
    setFilters(next);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "start" });
  }
  const unseen = data && since && since !== data.updated ? data.unseen : 0;
  const today = data?.daily.at(-1);
  const weekly = (end: number) =>
    data?.daily.slice(end - 7, end).reduce((a, b) => a + b.signups, 0) ?? 0;
  return (
    <>
      <div className="ws-row">
        <small className="ws-kicker">
          <i />
          Admin · VibeSane
        </small>
        <button
          className="ws-inline"
          disabled={stats.isFetching}
          onClick={() => void client.invalidateQueries()}
        >
          <RefreshCw size={16} />
          {stats.isFetching ? "Updating…" : "Refresh"}
        </button>
      </div>
      <h1>
        Customer <u>overview</u>
      </h1>
      {stats.isError ? (
        <p role="alert">
          {stats.error.message === "denied"
            ? "Sign in with an administrator account."
            : "Customer data unavailable. Refresh to try again."}
        </p>
      ) : !data ? (
        <p role="status">Loading customer activity…</p>
      ) : (
        <>
          <div className="ad-status">
            <span>
              <i /> Updated {dateTime(data.updated)}
            </span>{" "}
            Checks for new signups every minute while visible.
          </div>
          {unseen > 0 && (
            <div className="ws-row ad-notice" role="status">
              <strong>
                <Bell /> {number(unseen)} new{" "}
                {unseen === 1 ? "account" : "accounts"} since {dateTime(since)}
              </strong>
              <div className="ws-actions">
                <button
                  className="ws-inline"
                  onClick={() => filter({ page: 0, since })}
                >
                  View new accounts <ArrowRight />
                </button>
                <button
                  className="ws-btn"
                  onClick={() => {
                    mark(data.updated);
                  }}
                >
                  Mark seen
                </button>
              </div>
            </div>
          )}
          <section className="ad-metrics" aria-label="Account totals">
            <div className="ws-card ad-hero">
              <small>
                <Users /> Total accounts
              </small>
              <strong>{number(data.total)}</strong>
              <span>{number(data.verified)} verified emails</span>
            </div>
            <button
              className="ws-card peach"
              onClick={() => filter({ page: 0, day: today!.day })}
            >
              <small>
                <UserPlus /> Joined today <ArrowUpRight />
              </small>
              <strong>{number(today!.signups)}</strong>
              <span>Since midnight UTC</span>
            </button>
            <button
              className="ws-card lilac"
              onClick={() => filter({ page: 0, plan: "pro" })}
            >
              <small>
                <Crown /> Pro access <ArrowUpRight />
              </small>
              <strong>{number(data.pro)}</strong>
              <span>{number(data.total - data.pro)} on Free</span>
            </button>
            <div className="ws-card blue">
              <small>
                <GitBranch /> Protected repos
              </small>
              <strong>{number(data.repositories)}</strong>
              <span>{number(data.events)} events in 30 days</span>
            </div>
          </section>
          <div className="ad-pair">
            <Traction data={data} onDay={(day) => filter({ day, page: 0 })} />
            <section className="ws-card ad-recent">
              <small>
                <UserPlus /> Registrations
              </small>
              <h2>Latest joins</h2>
              <p className="ad-compare">
                <b>{number(weekly(-1))} signups</b> in the last 7 full days ·{" "}
                {number(weekly(-8))} the week before
              </p>
              {data.latest.length === 0 ? (
                <p>No accounts yet.</p>
              ) : (
                data.latest.map((u) => (
                  <button key={u.id} onClick={() => select(u.id)}>
                    <span>
                      <b>{u.email}</b>
                      <span>
                        {dateTime(u.joined)} ·{" "}
                        {u.plan === "pro" ? "Pro" : "Free"}
                      </span>
                    </span>
                    <ArrowUpRight />
                  </button>
                ))
              )}
              <button className="ws-inline" onClick={() => filter({ page: 0 })}>
                All customers <ArrowRight />
              </button>
            </section>
          </div>
          <p className="ad-caption">
            Counts exclude the admin account. Signups include unverified emails.
            Pro includes manual grants. Checks include incomplete attempts saved
            in Workspace.
          </p>
          <section
            ref={list}
            tabIndex={-1}
            className="ad-directory"
            aria-label="Customer directory"
          >
            <small className="ws-kicker">
              <i /> Account management
            </small>
            <h2>Customers</h2>
            {message && <p role="status">{message}</p>}
            <Directory filters={filters} filter={filter} select={select} />
            <div className="ad-foot">
              <span>
                <Activity /> {number(data.scans)} scans across current quota
                cycles
              </span>
              <span>
                Pro limits · {data.proLimit} scans per cycle · {data.repoLimit}{" "}
                repositories
              </span>
            </div>
          </section>
          {selected && (
            <Profile
              key={selected}
              id={selected}
              stats={data}
              close={() => select("")}
              notify={notify}
            />
          )}
        </>
      )}
    </>
  );
}

const metrics = {
  signups: "Signups",
  checks: "Checks",
  active: "Active accounts",
};
type Metric = keyof typeof metrics;
function Traction({
  data,
  onDay,
}: {
  data: Trends;
  onDay: (day: string) => void;
}) {
  const [days, range] = useState(30);
  const [metric, setMetric] = useState<Metric>("signups");
  const [focus, setFocus] = useState<string>();
  const rows = data.daily.slice(-days);
  const index = rows.findIndex((x) => x.day === focus);
  const pos = index < 0 ? days - 1 : index;
  const selected = rows[pos];
  const peak = Math.max(1, ...rows.map((d) => d[metric]));
  const total = rows.reduce((n, row) => n + row[metric], 0);
  return (
    <section className="ws-card ad-chart">
      <div className="ws-row">
        <small>
          <Activity /> Daily activity · UTC
        </small>
        <div className="ad-options" role="group" aria-label="Time range">
          {[7, 30, 90].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              onClick={() => {
                range(n);
                setFocus(undefined);
              }}
            >
              {n}D
            </button>
          ))}
        </div>
      </div>
      <h2>
        {metric === "active"
          ? (total / days).toFixed(1) + " active per day"
          : number(total) + " " + metrics[metric].toLowerCase()}
      </h2>
      <div className="ad-options" role="group" aria-label="Chart metric">
        {(Object.keys(metrics) as Metric[]).map((k) => (
          <button
            key={k}
            aria-pressed={metric === k}
            onClick={() => setMetric(k)}
          >
            {metrics[k]}
          </button>
        ))}
      </div>
      <div className="ad-plot" data-metric={metric} aria-hidden="true">
        {rows.map((row, i) => (
          <div
            key={row.day}
            data-active={i === pos}
            onMouseEnter={() => setFocus(row.day)}
            onClick={() => setFocus(row.day)}
          >
            <i
              style={{
                height: row[metric]
                  ? Math.max(2, (100 * row[metric]) / peak) + "%"
                  : "0",
              }}
            />
          </div>
        ))}
      </div>
      <input
        className="ad-slider"
        type="range"
        min={0}
        max={days - 1}
        value={pos}
        onChange={(e) => setFocus(rows[Number(e.target.value)].day)}
        aria-label="Inspect day"
        aria-valuetext={
          dateLabel(selected.day) +
          " · " +
          selected[metric] +
          " " +
          metrics[metric]
        }
      />
      <div className="ad-axis">
        <span>{dateLabel(rows[0].day)}</span>
        <span>{dateLabel(rows.at(-1)!.day)}</span>
      </div>
      <div className="ad-readout">
        <strong>{dateLabel(selected.day)}</strong>
        <button className="ws-inline" onClick={() => onDay(selected.day)}>
          {selected.signups} joined <ArrowUpRight />
        </button>
        <span>{selected.checks} checks</span>
        <span>{selected.active} active</span>
      </div>
      <p className="ad-caption">
        Active means at least one archived check that day. Today is still in
        progress.
      </p>
    </section>
  );
}

function Directory({
  filters,
  filter,
  select,
}: {
  filters: Filter;
  filter: (f: Filter) => void;
  select: (id: string) => void;
}) {
  const query = useDirectory(filters);
  const result = query.data;
  return (
    <div className="ws-card">
      <form
        key={JSON.stringify(filters)}
        className="ws-actions"
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          filter({
            ...filters,
            page: 0,
            search: String(values.get("email")).trim(),
            plan: String(values.get("plan")),
          });
        }}
      >
        <input
          name="email"
          type="search"
          autoComplete="off"
          maxLength={254}
          placeholder="Search by email"
          aria-label="Search by email"
          defaultValue={filters.search}
        />
        <select
          name="plan"
          aria-label="Customer plan"
          defaultValue={filters.plan ?? "all"}
        >
          <option value="all">All plans</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
        </select>
        <button className="ws-btn yellow" type="submit">
          Search
        </button>
        <button
          type="button"
          className="ws-inline"
          onClick={() => filter({ page: 0 })}
        >
          Reset
        </button>
      </form>
      {(filters.day || filters.since) && (
        <p className="ws-tag">
          {filters.day
            ? "Joined " + filters.day + " UTC"
            : "Joined after " + dateTime(filters.since!)}
        </p>
      )}
      {query.isError ? (
        <p role="alert">
          Customer list unavailable.{" "}
          <button className="ws-inline" onClick={() => void query.refetch()}>
            Retry
          </button>
        </p>
      ) : !result ? (
        <p role="status">Loading accounts…</p>
      ) : (
        <>
          {!result.users.length ? (
            <p>No matching accounts.</p>
          ) : (
            result.users.map((u) => (
              <button
                className="ad-person"
                key={u.id}
                onClick={() => select(u.id)}
              >
                <span>
                  <b>{u.email}</b>
                  <span>Joined {dateTime(u.joined)}</span>
                </span>
                <span className="ws-tag" data-plan={u.plan}>
                  {u.plan}
                </span>
                <span>{number(u.scans)} scans</span>
                <span>{number(u.repositories)} repos</span>
                <span>{totalChecks(u)} checks · 30d</span>
                <ArrowUpRight />
              </button>
            ))
          )}
          <div className="ws-row">
            <button
              className="ws-inline"
              disabled={!filters.page}
              onClick={() => filter({ ...filters, page: filters.page - 1 })}
            >
              <ArrowLeft /> Previous
            </button>
            <span>Page {filters.page + 1}</span>
            <button
              className="ws-inline"
              disabled={!result.more}
              onClick={() => filter({ ...filters, page: filters.page + 1 })}
            >
              Next <ArrowRight />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
function totalChecks(user: Customer) {
  return number(Object.values(user.history).reduce((sum, v) => sum + v, 0));
}
function Profile({
  id,
  stats,
  close,
  notify,
}: {
  id: string;
  stats: Trends;
  close: () => void;
  notify: (message: string) => void;
}) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { data, isError } = useDirectory({ id });
  const customer = data?.users.find((u) => u.id === id);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState(false);
  const pro = customer?.plan === "pro";
  const action = pro ? "Revoke Pro" : "Grant 30 days of Pro";
  async function submit() {
    if (!customer || busy || action !== confirm || !session) return;
    setBusy(true);
    try {
      const response = await request(
        session.access_token,
        "users/" + customer.id + (pro ? "/revoke-pro" : "/pro"),
        pro ? {} : { days: 30 },
      );
      if (pro ? response?.ok !== true : response?.user?.plan !== "pro")
        throw Error();
      notify(pro ? "Pro access revoked." : "Pro access granted for 30 days.");
      close();
    } catch {
      fail(true);
      setBusy(false);
      setConfirm("");
    } finally {
      void client.invalidateQueries();
    }
  }
  const days = stats.daily.slice(-30);
  const peak = Math.max(1, ...Object.values(customer?.history ?? {}));
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent className="ad-dialog">
        <DialogTitle>Customer profile</DialogTitle>
        <DialogDescription>
          Account details and archived checks for the last 30 UTC days.
        </DialogDescription>
        {isError ? (
          <p role="alert">Could not load this account.</p>
        ) : !data ? (
          <p role="status">Loading profile…</p>
        ) : !customer ? (
          <p>Account no longer available.</p>
        ) : (
          <>
            <strong>{customer.email}</strong>
            <dl>
              {[
                ["Joined", dateTime(customer.joined)],
                ["Email", customer.verified ? "Verified" : "Unverified"],
                ["Last sign-in", dateTime(customer.signed_in)],
                ["Access", pro ? "Pro" : "Free"],
                [
                  "Pro expiry",
                  pro
                    ? customer.expires
                      ? dateTime(customer.expires)
                      : "No expiry"
                    : "—",
                ],
                [
                  "Scans this cycle",
                  customer.scans +
                    " / " +
                    (pro ? stats.proLimit : stats.freeLimit),
                ],
                ["Protected repositories", customer.repositories],
                ["Latest check · 30d", dateTime(customer.last_check)],
                ["Account ID", customer.id],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="ad-spark" aria-hidden="true">
              {days.map(({ day }) => (
                <i
                  key={day}
                  title={day + " · " + (customer.history[day] ?? 0) + " checks"}
                  style={{
                    height: (100 * (customer.history[day] ?? 0)) / peak + "%",
                  }}
                />
              ))}
            </div>
            <details>
              <summary>
                {totalChecks(customer)} checks · Daily breakdown
              </summary>
              {days
                .slice()
                .reverse()
                .map(({ day }) => (
                  <div key={day} className="ad-history">
                    <span>{dateLabel(day)}</span>
                    <i>
                      <b
                        style={{
                          width:
                            (100 * (customer.history[day] ?? 0)) / peak + "%",
                        }}
                      />
                    </i>
                    {customer.history[day] ?? 0}
                  </div>
                ))}
            </details>
            {error ? (
              <p role="alert">
                Update not confirmed. Close and refresh before trying again.
              </p>
            ) : confirm === action ? (
              <div>
                <p>
                  Confirm this change for {customer.email}? This changes access
                  only. Billing is unchanged.
                </p>
                <div className="ws-actions">
                  <button
                    className="ws-btn black"
                    disabled={busy}
                    onClick={() => void submit()}
                  >
                    <Check />
                    {busy ? "Updating…" : "Confirm change"}
                  </button>
                  <button
                    className="ws-inline"
                    disabled={busy}
                    onClick={() => setConfirm("")}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                className="ws-btn yellow"
                disabled={busy}
                onClick={() => setConfirm(action)}
              >
                {action}
              </button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
