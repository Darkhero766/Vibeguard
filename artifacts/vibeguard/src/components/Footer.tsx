import { ArrowUpRight } from 'lucide-react';

export function Footer() {
  return (
    <footer className="vs-footer">
      <div className="vs-footer-inner">
        <div className="vs-footer-brand">
          <a href="/"><span aria-hidden="true" />VibeSane</a>
          <p>Security checks for AI-assisted development, from your editor to GitHub.</p>
        </div>
        <nav aria-label="Products">
          <h2>Products</h2>
          <a href="/foxy">Foxy MCP</a>
          <a href="/github-protection">PR review</a>
          <a href="/">Repository scanner</a>
          <a href="/audit">SUE</a>
        </nav>
        <nav aria-label="Developer resources">
          <h2>Developers</h2>
          <a href="/foxy#install">Install Foxy <ArrowUpRight size={14} /></a>
          <a href="/supabase-security">Supabase security</a>
          <a href="/nextjs-security">Next.js security</a>
          <a href="/vibe-coding-security">Vibe coding security</a>
        </nav>
        <nav aria-label="Support and account">
          <h2>Support</h2>
          <a href="/contact">Contact us</a>
          <a href="/settings">Account settings</a>
          <a href="/pricing">Pricing</a>
          <a href="/refer">Refer &amp; Earn</a>
        </nav>
        <nav aria-label="Trust and legal">
          <h2>Trust</h2>
          <a href="/security-disclosure">Report a security issue</a>
          <a href="/privacy">Privacy policy</a>
          <a href="/terms">Terms of use</a>
          <a href="/accessibility">Accessibility</a>
        </nav>
        <div className="vs-footer-base">
          <span>© {new Date().getFullYear()} VibeSane</span>
          <span>Public repository scans are automated checks. A full security audit requires human review.</span>
        </div>
      </div>
    </footer>
  );
}
