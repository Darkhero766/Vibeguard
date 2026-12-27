import { useEffect, useRef, useState } from "react";
import {
  ChartColumn,
  FileText,
  GitPullRequest,
  House,
  Layers,
  Lock,
  Menu,
  Plus,
  Settings,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { VibeSaneBrand } from "./VibeSaneBrand";
import "../workspace/workspace.css";

export const pages = [
  ["", "Overview", House],
  ["repositories", "Repositories", Layers],
  ["inbox", "Security Inbox", ShieldAlert],
  ["pulls", "Pull Requests", GitPullRequest],
  ["foxy", "Foxy Activity", Zap],
  ["analytics", "Analytics", ChartColumn],
  ["rules", "Security Rules", Lock],
  ["reports", "Reports", FileText],
] as const;

export const route = (slug: string) =>
  slug ? "/workspace/" + slug : "/workspace";

const destinations = [
  ["/", "Home"],
  ["/audit", "SUE"],
  ["/foxy", "Foxy"],
  ["/pricing", "Pricing"],
] as const;

// Presentation only. Authorization and quotas remain server-side.
export function planName(email?: string | null, plan?: string | null) {
  return email?.trim().toLowerCase() === "nightowlclub72@gmail.com"
    ? "Admin"
    : plan === "pro"
      ? "Pro"
      : "Free";
}

export function SiteHeader({
  path,
  scan,
  busy,
}: {
  path: string;
  scan?: () => void;
  busy?: boolean;
}) {
  const { user, usage, signOut, hasGithubToken, disconnectGithub } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const account = useRef<HTMLDetailsElement>(null);
  const name = user?.user_metadata?.full_name;
  const display =
    typeof name === "string" && name.trim() ? name : user?.email || "Account";
  useEffect(() => {
    function dismiss(event: Event) {
      const menu = account.current;
      if (
        menu?.open &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      )
        menu.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  const admin = planName(user?.email) === "Admin";
  const active =
    path.startsWith("/workspace") || path === "/dashboard"
      ? "/"
      : path.startsWith("/audit/")
        ? "/audit"
        : path;
  async function disconnect() {
    setPending(true);
    setError("");
    try {
      await disconnectGithub();
      setConfirm(false);
    } catch {
      setError("Could not disconnect GitHub. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <header className="ws-header">
      <a className="ws-brand" href="/" aria-label="VibeSane home">
        <VibeSaneBrand />
      </a>
      <div className="ws-products">
        {destinations.map(([href, label]) => (
          <a
            key={href}
            href={href}
            aria-current={active === href ? "true" : undefined}
          >
            {label}
          </a>
        ))}
      </div>
      {scan ? (
        <button className="ws-btn yellow" onClick={scan} disabled={busy}>
          <Plus />
          New scan
        </button>
      ) : (
        <a className="ws-btn yellow" href="/#new-scan">
          <Plus />
          New scan
        </a>
      )}
      <details
        className="ws-account"
        ref={account}
        onToggle={(e) => {
          if (!e.currentTarget.open) {
            setConfirm(false);
            setError("");
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && account.current) {
            account.current.open = false;
            account.current.querySelector("summary")?.focus();
          }
        }}
      >
        <summary aria-label="Account menu">
          {String(display).charAt(0).toUpperCase()}
        </summary>
        <div>
          <strong>{display}</strong>
          {admin ? (
            <small>Admin · Unlimited</small>
          ) : (
            usage &&
            usage.owner === user?.id && (
              <small>
                {usage.plan === "pro" ? "Pro" : "Free"} ·{" "}
                {Math.max(0, usage.scans_limit - usage.scans_used)} scans left
              </small>
            )
          )}
          {admin && (
            <a href="/admin">
              <ChartColumn />
              Admin dashboard
            </a>
          )}
          <a href="/settings">
            <Settings />
            Settings
          </a>
          <a href="/refer">Refer &amp; earn</a>
          {hasGithubToken &&
            (confirm ? (
              <div>
                <p>Remove VibeSane’s access to your GitHub repositories?</p>
                <button disabled={pending} onClick={disconnect}>
                  Disconnect
                </button>{" "}
                <button disabled={pending} onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                {error && <p role="alert">{error}</p>}
              </div>
            ) : (
              <button onClick={() => setConfirm(true)}>
                Disconnect GitHub
              </button>
            ))}
          <button
            onClick={async () => {
              await signOut();
              window.location.assign("/");
            }}
          >
            Log out
          </button>
        </div>
      </details>
    </header>
  );
}

// Product pages share the same destinations without loading any repository data.
export function ProductHeader({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <div className="ws ws-site" id="top">
      <SiteHeader path={path} />
      <div
        className="ws-product-menu"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            toggle.current?.focus();
          }
        }}
      >
        <div className="ws-toolbar">
          <button
            className="ws-switch"
            ref={toggle}
            aria-controls="product-menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Menu /> Menu
          </button>
          <a className="ws-inline" href="/">
            <House /> Overview
          </a>
        </div>
        <nav id="product-menu" hidden={!open} aria-label="Workspace">
          {pages.map(([slug, label, Icon]) => (
            <a key={slug} href={route(slug)}>
              <Icon />
              {label}
            </a>
          ))}
          <a
            aria-current={path === "/settings" ? "page" : undefined}
            href="/settings"
          >
            <Settings />
            Settings
          </a>
        </nav>
      </div>
    </div>
  );
}
