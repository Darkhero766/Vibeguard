import { useEffect, useState } from "react";
import {
  RefreshCw,
  BatteryCharging,
  Layers,
  Monitor,
  Repeat2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiUrl } from "@/lib/api";
import "./FlowCards.css";

export const devicesEnabled = import.meta.env.VITE_FOXY_DEVICES === "true";
type Meter = {
  legacy_used: number;
  effective: number;
  included: number;
  tier: string | null;
  web_remaining: number;
  capacity: number;
  energy: number;
  used: number;
  f_used: number;
  held: number;
  f_held: number;
  passes: number;
  rechecks: number;
  notify_at: number;
  reserve_other: number;
  mode: "shadow" | "pilot";
  resets: string;
  products: Record<string, number> | null;
  history: {
    id: number;
    occurred: string;
    product: string | null;
    kind: string;
    used: number;
    held: number;
  }[];
};
type Snapshot = {
  devices: { id: string; platform: string; issued: string; expires: string }[];
  meter: Meter | null;
};
const titles: Record<string, string> = {
  foxy: "Foxy",
  pr: "PR reviews",
  audit: "SUE",
  public: "Public scans",
  protected: "Protection",
};
const date = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

function validMeter(m: Meter) {
  return (
    [
      m.capacity,
      m.energy,
      m.used,
      m.f_used,
      m.held,
      m.f_held,
      m.reserve_other,
      m.passes,
      m.rechecks,
      m.notify_at,
      m.legacy_used,
      m.effective,
      m.included,
      m.web_remaining,
    ].every((n) => Number.isSafeInteger(n) && n >= 0) &&
    (m.mode === "shadow" || m.mode === "pilot") &&
    Date.parse(m.resets) > Date.now() &&
    m.history.every(
      (row) =>
        row &&
        typeof row.kind === "string" &&
        Number.isSafeInteger(row.used) &&
        Number.isSafeInteger(row.held) &&
        Number.isFinite(Date.parse(row.occurred)),
    ) &&
    Object.values(m.products ?? {}).every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  );
}

function Gauge({
  label,
  used,
  max,
  held,
  available,
}: {
  label: string;
  used: number;
  max: number;
  held: number;
  available?: number;
}) {
  const pct =
    max > 0 ? Math.min(100, Math.max(0, Math.round((used * 100) / max))) : 0;
  const consumed = max > 0 ? Math.min(100, (used * 100) / max) : 0;
  const reserved = max > 0 ? Math.min(100 - consumed, (held * 100) / max) : 0;
  return (
    <div className="vf-gauge">
      <p>
        <strong>
          {(available ?? Math.max(0, max - used - held)).toLocaleString()}
        </strong>{" "}
        of {max.toLocaleString()} left
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuetext={used + " of " + max + " used, " + held + " reserved"}
      >
        <span style={{ width: consumed + "%" }} />
        <span className="vf-held" style={{ width: reserved + "%" }} />
      </div>
      <p>
        {used} used ({pct}%) · {held} reserved
      </p>
    </div>
  );
}
function Fox() {
  return (
    <svg
      aria-hidden="true"
      width="57"
      height="48"
      viewBox="0 0 58 48"
      fill="none"
      stroke="#261c19"
      strokeWidth="2.3"
      strokeLinejoin="round"
    >
      <path
        d="M5 26 4 3l16 9q9-3 18 0L54 3l-1 23-8 10-16 9-16-9Z"
        fill="#f69554"
      />
      <path
        d="m7 25 13 1 9 7 9-7 13-1-6 10-16 10-16-10"
        fill="#fff5dc"
        stroke="none"
      />
      <path d="m5 26 8 10 16 9 16-9 8-10M15 22l4-2 4 2m12 0 4-2 4 2" />
      <path fill="#261c19" d="M25 32h8l-4 4Z" />
    </svg>
  );
}
export function FlowCards(props: {
  token: string;
  plan: string;
  settings?: boolean;
  revision?: number;
  product?: "pr" | "foxy" | "public" | "audit";
}) {
  const { user } = useAuth();
  if (!devicesEnabled || !user || !props.token) return null;
  return <Panel key={user.id} {...props} />;
}
function Panel({
  token,
  plan,
  settings,
  revision,
  product,
}: {
  token: string;
  plan: string;
  settings?: boolean;
  revision?: number;
  product?: "pr" | "foxy" | "public" | "audit";
}) {
  const [view, setView] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let ongoing = false;
    let repeat = false;
    let expiry: number | undefined;
    function invalidate() {
      setView(null);
      if (ongoing) repeat = true;
      else void refresh();
    }
    async function refresh() {
      if (ongoing || document.hidden) return;
      ongoing = true;
      try {
        const response = await fetch(apiUrl("/api/foxy/devices"), {
          headers: { authorization: "Bearer " + token },
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(12000),
          ]),
        });
        if (!response.ok) throw Error();
        const next: Snapshot = await response.json();
        if (
          !Array.isArray(next.devices) ||
          next.devices.some(
            (d) =>
              !d ||
              typeof d.id !== "string" ||
              typeof d.platform !== "string" ||
              !Number.isFinite(Date.parse(d.expires)),
          ) ||
          next.meter === undefined ||
          (next.meter &&
            (!Array.isArray(next.meter.history) || !validMeter(next.meter)))
        )
          throw Error();
        if (!controller.signal.aborted) {
          window.clearTimeout(expiry);
          // Invalidate before showing a new period or returning to an idle tab.
          expiry = window.setTimeout(
            invalidate,
            Math.min(
              60000,
              next.meter ? Date.parse(next.meter.resets) - Date.now() : 60000,
            ),
          );
          setView(next);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true);
          setView(null);
        }
      } finally {
        ongoing = false;
        if (repeat && !controller.signal.aborted) {
          repeat = false;
          void refresh();
        }
      }
    }
    void refresh();
    const interval = setInterval(refresh, 45000);
    document.addEventListener("visibilitychange", invalidate);
    window.addEventListener("vf:usage", invalidate);
    return () => {
      controller.abort();
      clearInterval(interval);
      window.clearTimeout(expiry);
      document.removeEventListener("visibilitychange", invalidate);
      window.removeEventListener("vf:usage", invalidate);
    };
  }, [token, revision, reload]);
  async function change(id: string, body?: unknown) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(
        apiUrl("/api/foxy/devices/" + encodeURIComponent(id)),
        {
          method: body ? "POST" : "DELETE",
          redirect: "error",
          headers: {
            authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!r.ok) throw Error();
      setReload((n) => n + 1);
      setMessage(body ? "Preferences saved." : "Device disconnected.");
    } catch {
      setMessage("Could not confirm the change. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  if (failed)
    return (
      <p role="alert">
        Usage and devices unavailable.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => setReload((n) => n + 1)}
        >
          Retry
        </button>
      </p>
    );
  if (!view) return <p role="status">Checking usage…</p>;
  const m = view.meter;
  if (settings)
    return (
      <div className="vf-devices">
        <strong>Connected devices</strong>
        {!view.devices.length && <p>No devices connected yet.</p>}
        {view.devices.map((d) => (
          <div className="vf-row" key={d.id}>
            <span>
              <Monitor size={16} /> {d.platform} · {d.id.slice(0, 6)} · until{" "}
              {date(d.expires)}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("Disconnect this Foxy device?")) void change(d.id);
              }}
            >
              Disconnect
            </button>
          </div>
        ))}
        <p role="status">{message}</p>
      </div>
    );
  if (!m) return null;
  const start = new Date(m.resets);
  start.setUTCMonth(start.getUTCMonth() - 1);
  const elapsed = Date.now() - start.getTime();
  const projected =
    elapsed >= 86400000
      ? Math.round(
          (m.used * (Date.parse(m.resets) - start.getTime())) / elapsed,
        )
      : null;
  const available = Math.max(
    0,
    Math.min(
      m.effective,
      m.energy - m.f_used - m.f_held,
      Math.max(0, m.capacity - m.used - m.held - m.reserve_other),
    ),
  );
  if (product && product !== "foxy")
    return (
      <aside className="vf-strip" aria-label={titles[product] + " usage"}>
        <Layers aria-hidden="true" size={20} />
        <strong>{titles[product]}</strong>
        <span>
          {product === "pr"
            ? "Included · no capacity deducted"
            : (m.mode === "shadow" ? "Preview · " : "") +
              m.web_remaining +
              " shared units available · 1 per completed scan"}
        </span>
        <a href="/workspace#capacity">Usage history</a>
      </aside>
    );
  return (
    <section id="capacity" className="vf-panel" aria-label="Monthly usage">
      <div className="vf-row">
        <h2>Usage this month</h2>
        <button type="button" onClick={() => setReload((n) => n + 1)}>
          <RefreshCw size={15} /> Refresh usage
        </button>
      </div>
      <p>
        {m.tier === "foxy_pro" ? "Foxy Pro" : plan} · Resets {date(m.resets)}{" "}
        {new Date(m.resets).toISOString().slice(11,16)} UTC ·{" "}
        {m.mode === "shadow"
          ? "Preview only. Your existing limits still apply."
          : "Pilot. Current plan limits also apply."}
      </p>
      <div className="vf-grid">
        {!product && (
          <article>
            <h3>
              <Layers size={23} /> VibeSane Capacity
            </h3>
            <Gauge
              label="Capacity"
              used={m.used}
              max={m.capacity}
              held={m.held}
            />
            {Object.entries(titles).map(([k, v]) => (
              <div className="vf-row" key={k}>
                <span>{v}</span>
                <b>{k === "pr" ? "Included" : (m.products?.[k] ?? 0)}</b>
              </div>
            ))}
            {projected !== null && (
              <p>Estimated month total at this pace · {projected} units</p>
            )}
          </article>
        )}
        <article className="vf-energy">
          <h3>
            <BatteryCharging /> Foxy Energy <Fox />
          </h3>
          <Gauge
            label="Energy"
            used={m.f_used}
            max={m.energy}
            held={m.f_held}
            available={available}
          />
          <p>
            {m.legacy_used > m.f_used + m.f_held
              ? m.legacy_used +
                " requests admitted on your existing plan. Failed local checks can still count toward that limit."
              : "Each connected scan uses one shared unit."}
          </p>
          <p>
            <b>
              {available} {available === 1 ? "scan" : "scans"}
            </b>{" "}
            available across both limits.
            {!available && (
              <span> Local scans and verification stay free.</span>
            )}
          </p>
          <div className="vf-row">
            <span>Connected devices</span>
            <b>{view.devices.length}</b>
          </div>
          <div className="vf-row">
            <span>Active Fix Passes</span>
            <b>{m.passes}</b>
          </div>
          <a href="/settings#foxy-account">Manage devices</a>
        </article>
        <article className="vf-passes">
          <h3>
            <Repeat2 /> Rechecks included
          </h3>
          <p>
            <strong>{m.rechecks}</strong> local recheck
            {m.rechecks === 1 ? "" : "s"} recorded
          </p>
          <p>
            {m.passes
              ? m.included + " rechecks left on active passes."
              : "No active pass."}{" "}
            Each pass covers five distinct edits in 30 minutes.
          </p>
          {m.passes === 1 && (
            <div className="vf-stamps" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} data-used={n <= 5 - m.included}>
                  {n <= 5 - m.included ? "✓" : n}
                </span>
              ))}
            </div>
          )}
          <p>
            Local verification stays free. These receipts record activity, not a
            certified fix.
          </p>
          {!product && <a href="/workspace/foxy">Open Foxy Activity →</a>}
        </article>
      </div>
      {m.capacity > 0 && m.used * 100 >= m.notify_at * m.capacity && (
        <p role="status">
          You reached your {m.notify_at}% alert. Local Foxy checks remain
          available.
        </p>
      )}
      {m.history.length > 0 && (
        <details>
          <summary>Usage history · last 25 events</summary>
          {m.history.map((e) => (
            <div className="vf-row" key={e.id}>
              <time dateTime={e.occurred}>{date(e.occurred)}</time>
              <span>
                {titles[e.product ?? ""] ?? "Plan"} · {e.kind}
              </span>
              <b>
                {e.used} used · {e.held} held
              </b>
            </div>
          ))}
        </details>
      )}
      <details>
        <summary>Reserve capacity and set an alert</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void change("preferences", {
              reserve: Number(f.get("reserve")),
              notify: Number(f.get("notify")),
            });
          }}
        >
          <label>
            Keep for other tools{" "}
            <input
              name="reserve"
              type="number"
              min="0"
              max={m.capacity}
              required
              defaultValue={m.reserve_other}
            />
          </label>
          <label>
            Show an alert at %{" "}
            <input
              name="notify"
              type="number"
              min="1"
              max="100"
              required
              defaultValue={m.notify_at}
            />
          </label>
          <button disabled={busy}>Save preferences</button>
        </form>
        <p role="status">{message}</p>
      </details>
    </section>
  );
}
