import { VibeSaneBrand } from "./VibeSaneBrand";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Menu, Scale, ShieldCheck, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

import "./SiteTheme.css";
import { ProductHeader } from "./SiteHeader";

export function Nav({ onReset }: { onReset?: () => void } = {}) {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [location] = useLocation();
  const currentPath = location.replace(/\/$/, "") || "/";
  if (user) return <ProductHeader key={currentPath} path={currentPath} />;

  // Returning from the dedicated Settings page to the dashboard should start
  // from a clean dashboard mount. A normal anchor navigation avoids the stale
  // nested-router frame that can briefly show half-rendered dashboard cards.
  const handleLogoClick = () => {
    onReset?.();
    window.location.assign("/");
  };

  return (
    <header id="top" className="public-bar relative z-50 px-3 pt-3 sm:sticky sm:top-0 sm:px-5">
      <div className="mx-auto flex w-full max-w-[1040px] items-center justify-between gap-4 border-2 border-[#101111] bg-[#101111] px-4 py-3 text-[#f4f1ea] shadow-[5px_5px_0_#e34a3b] sm:px-6">
        <a
          href="/"
          onClick={(event) => {
            event.preventDefault();
            handleLogoClick();
          }}
          className="flex items-center gap-2.5 shrink-0"
        >
          <VibeSaneBrand />
        </a>
        <nav className="hidden items-center gap-1 md:flex">
          <a
            href="/#how-it-works"
            className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#b8bbb5] transition-colors hover:bg-[#f4c842] hover:text-[#101111]"
          >
            How it works
          </a>
          <Link
            href="/foxy"
            className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#b8bbb5] transition-colors hover:bg-[#f4c842] hover:text-[#101111]"
          >
            Foxy
          </Link>
          <Link
            href="/pricing"
            className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#b8bbb5] transition-colors hover:bg-[#f4c842] hover:text-[#101111]"
          >
            Pricing
          </Link>
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <Link
            href="/auth?mode=signin"
            className="vg-button vg-focus border border-white/15 bg-white/10 px-3.5 py-2 text-[12px] font-semibold text-white hover:border-[#f4c842] hover:text-[#f4c842]"
          >
            Sign in
          </Link>
          <Link
            href="/auth?mode=signup"
            className="vg-button vg-focus border border-[#f4c842] bg-[#f4c842] px-3.5 py-2 text-[12px] font-semibold text-[#101111] hover:bg-[#ffe27b]"
          >
            Sign up
          </Link>
        </div>
        <button
          className="vg-focus flex h-8 w-8 items-center justify-center text-[#d8dad3] md:hidden"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
        >
          {menuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>
      <div className="mx-auto mt-2 flex w-full max-w-[1040px] items-center gap-1.5 pl-1">
        <Link
          href="/"
          className={`group flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[8px] font-bold uppercase tracking-[0.13em] shadow-[2px_2px_0_#101111] transition-all ${currentPath === "/" ? "border-[#f4c842] bg-[#f4c842] text-[#101111]" : "border-[#343735] bg-[#171918] text-[#9fa39a] hover:border-[#f4c842] hover:text-[#f4c842]"}`}
        >
          <ShieldCheck size={11} /> Security
        </Link>
        <Link
          href="/audit"
          className={`group flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[8px] font-bold uppercase tracking-[0.13em] shadow-[2px_2px_0_#101111] transition-all ${currentPath === "/audit" ? "border-[#e83a2f] bg-[#e83a2f] text-white" : "border-[#343735] bg-[#171918] text-[#9fa39a] hover:border-[#e83a2f] hover:text-[#f04a3f]"}`}
        >
          <Scale size={11} /> SUE
        </Link>
        <Link
          href="/foxy"
          className={`group flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[8px] font-bold uppercase tracking-[0.13em] shadow-[2px_2px_0_#101111] transition-all ${currentPath === "/foxy" ? "border-[#f4c842] bg-[#f4c842] text-[#101111]" : "border-[#343735] bg-[#171918] text-[#9fa39a] hover:border-[#f4c842] hover:text-[#f4c842]"}`}
        >
          Foxy
        </Link>
        <span className="ml-1 font-mono text-[7px] uppercase tracking-[0.16em] text-[#666a63]">
          Product controls
        </span>
      </div>
      {menuOpen && (
        <div className="border-t border-[#303331] bg-[#101111] md:hidden">
          <div className="mx-auto max-w-[1040px] space-y-0 px-5 py-3 sm:px-8">
            <a
              href="/#how-it-works"
              onClick={() => setMenuOpen(false)}
              className="flex items-center py-3 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground"
            >
              How it works
            </a>
            <Link
              href="/foxy"
              onClick={() => setMenuOpen(false)}
              className="flex items-center border-t border-border/50 py-3 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground"
            >
              Foxy
            </Link>
            <Link
              href="/pricing"
              onClick={() => setMenuOpen(false)}
              className="flex items-center border-t border-border/50 py-3 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground"
            >
              Pricing
            </Link>
            <div className="flex gap-5 py-4 font-semibold text-white">
              <Link href="/auth?mode=signin">Sign in</Link>
              <Link href="/auth?mode=signup">Sign up</Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
