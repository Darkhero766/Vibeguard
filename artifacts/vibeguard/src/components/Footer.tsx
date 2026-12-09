import { Link } from 'wouter';

export function Footer() {
  return (
    <footer className="vs-footer border-t border-border bg-background">
      <div className="mx-auto w-full max-w-[1040px] px-5 py-8 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-[12px] leading-5 text-muted-foreground">
            VibeSane provides security review tools for supported workflows.
            This tool is not a substitute for a full security audit.
          </p>
          <div className="flex shrink-0 flex-wrap items-center gap-5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            <Link href="/refer" className="text-primary transition-colors hover:text-foreground">Refer &amp; Earn</Link>
            <Link href="/foxy" className="hover:text-foreground transition-colors">Foxy</Link>
            <Link href="/github-protection" className="hover:text-foreground transition-colors">PR Review</Link>
            <Link href="/github-security-scanner" className="hover:text-foreground transition-colors">Scanner</Link>
            <Link href="/contact" className="hover:text-foreground transition-colors">Contact</Link>
            <Link href="/security-disclosure" className="hover:text-foreground transition-colors">Security</Link>
            <Link href="/accessibility" className="hover:text-foreground transition-colors">Accessibility</Link>
            <Link href="/terms" className="hover:text-foreground transition-colors">Terms</Link>
            <Link href="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
