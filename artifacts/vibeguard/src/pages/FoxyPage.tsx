import { ProductNavigation } from '@/components/ProductNavigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { FoxyActivity } from '@/components/FoxyActivity';
import { connectedMode } from '@/hooks/useFoxyUsage';
import { reviewPrefix } from '@/lib/foxyReview';
import './FoxyActivity.css';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clipboard,
  Code2,
  Eye,
  KeyRound,
  Lock,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Terminal,
  Workflow,
} from 'lucide-react';
import { Nav } from '@/components/Nav';
import { Footer } from '@/components/Footer';

const INSTALL_ENABLED = import.meta.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true';

const INSTALL_TARGETS = [
  { value: 'auto', label: 'Auto-detect', detail: 'Detect supported coding agents in this workspace.' },
  { value: 'codex', label: 'Codex CLI', detail: 'Local STDIO for Codex CLI. Managed Codex Cloud is experimental.' },
  { value: 'claude', label: 'Claude Code', detail: 'Project MCP connection for Claude Code.' },
  { value: 'cursor', label: 'Cursor', detail: 'Project MCP connection for Cursor.' },
] as const;

type InstallTarget = (typeof INSTALL_TARGETS)[number]['value'];

const INSTALL_COMMANDS: Record<InstallTarget, string> = {
  auto: 'curl -fsSL https://vibesane.app/install.sh | bash',
  codex: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent codex',
  claude: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent claude',
  cursor: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent cursor',
};

const FEATURES = [
  {
    number: '01',
    icon: Eye,
    title: 'Inspect the change',
    text: 'Scan supported files inside an explicitly authorized repository. Findings include file and line evidence for review.',
  },
  {
    number: '02',
    icon: Lock,
    title: 'Keep tools read-only',
    text: 'Foxy exposes security inspection and verification over MCP—not shell, patch, commit or deployment tools.',
  },
  {
    number: '03',
    icon: Workflow,
    title: 'Verify the fix',
    text: 'Make changes in your normal coding workflow, rescan the same scope, and check whether the original finding is resolved.',
  },
];

export default function FoxyPage() {
  const { session, authLoading } = useAuth();
  const [incoming, setIncoming] = useState<string | null>(null);
  useEffect(() => {
    // On a direct visit the browser can look for the fragment before React mounts.
    if (location.hash === '#install') document.getElementById('install')?.scrollIntoView();
    function readLink() {
      if (!location.hash.startsWith(reviewPrefix)) {
        setIncoming(null);
        return;
      }
      const counts = location.hash.slice(reviewPrefix.length);
      history.replaceState(history.state, '', location.pathname + location.search);
      setIncoming(counts.length <= 32 && /^(?:unknown|[0-9.]+)$/.test(counts) ? counts : '');
    }
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);
  const [selectedTarget, setSelectedTarget] = useState<InstallTarget>('auto');
  const [copied, setCopied] = useState(false);
  const installCommand = INSTALL_COMMANDS[selectedTarget];

  const copyInstallCommand = async () => {
    if (!INSTALL_ENABLED) return;
    try {
      await navigator.clipboard.writeText(installCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="foxy-page foxy-home min-h-screen">
      <Nav />
      <ProductNavigation current="/foxy" />
      <main>
        <section className="foxy-home-hero">
          <div className="foxy-home-hero-inner">
            <div className="foxy-home-copy">
              <div className="foxy-home-kicker"><i /> VIBESANE / FOXY <b>·</b> Beta 0.7.0-beta.13</div>
              <p className="foxy-home-eyebrow">Security for the code your agent writes</p>
              <h1 className="foxy-home-title">
                Your agent writes code.<br />
                <span>Foxy checks the work.</span>
              </h1>
              <p className="foxy-home-description">
                A local-first security verification layer for AI coding workflows.
                Inspect generated changes, understand the evidence, and verify
                remediation before delivery.
              </p>
              <div className="foxy-home-actions">
                <a href="#install" className="foxy-home-button foxy-home-button-primary">
                  <Terminal size={16} /> Get Foxy for your agent <ArrowRight size={15} />
                </a>
                <a href="#verification-replay" className="foxy-home-button foxy-home-button-secondary">
                  <Eye size={16} /> See verification evidence
                </a>
              </div>
              <div className="foxy-home-trust">
                <span><LockKeyhole size={13} /> Local-first</span>
                <span><Eye size={13} /> Read-only</span>
                <span><Code2 size={13} /> Evidence-led</span>
              </div>
            </div>
            <div className="foxy-home-art-wrap">
              {connectedMode && !authLoading && (session || incoming !== null) ?
                <FoxyActivity key={JSON.stringify([session?.user.id, incoming])}
                  token={session?.access_token ?? ''} owner={session?.user.id ?? ''}
                  incoming={incoming} dismiss={() => setIncoming(null)} /> : <>
                  <article className="foxy-proof-card">
                    <header><strong>Foxy review</strong><span>Example</span></header>
                    <h2>Check the fix</h2>
                    <p>One finding · auth.ts</p>
                    <ol>
                      <li><b>Hardcoded secret</b><span>High</span></li>
                      <li><b>Whitespace edit</b><span>Still present</span></li>
                      <li><b>Read from environment</b><span>Pattern gone</span></li>
                    </ol>
                  </article>
                  <div className="foxy-home-terminal">
                    <div className="foxy-home-terminal-head"><span><i /> FOXY / LOCAL SESSION</span><b>ILLUSTRATIVE</b></div>
                    <div className="foxy-home-terminal-command"><span>$</span> foxy scan --changed</div>
                    <div className="foxy-home-terminal-row"><em>01</em> Resolve authorized workspace <b>OK</b></div>
                    <div className="foxy-home-terminal-row"><em>02</em> Inspect supported files <b>OK</b></div>
                    <div className="foxy-home-terminal-row"><em>03</em> Return findings with evidence <b>READY</b></div>
                    <div className="foxy-home-terminal-foot"><Activity size={12} /> SCOPE BOUNDARY ACTIVE</div>
                  </div>
              </>}
            </div>
          </div>
          <div className="foxy-home-agent-strip">
            <span>BUILT FOR AI-ASSISTED DEVELOPMENT</span>
            <div><b>CODEX CLI</b><i /><b>CLAUDE CODE</b><i /><b>CURSOR</b></div>
          </div>
        </section>

        <section className="foxy-home-intro foxy-home-wrap">
          <div>
            <p className="foxy-home-section-label">01 / THE IDEA</p>
            <h2 className="foxy-home-heading">Move fast.<br /><span>Keep the evidence.</span></h2>
          </div>
          <div className="foxy-home-intro-copy">
            <p className="foxy-home-lead">
              Coding agents are optimized to produce. Foxy adds a separate verification
              step between generated code and the decision to ship it.
            </p>
            <p>
              It works alongside your editor, coding agent and CI pipeline. It does not
              replace code review, branch protection, or a professional security assessment.
            </p>
            <a className="foxy-home-text-link" href="#how-it-works">See how it works <ArrowUpRight size={14} /></a>
          </div>
        </section>

        <section className="foxy-home-review-section" aria-labelledby="foxy-review-heading">
          <div className="foxy-home-review-layout foxy-home-wrap">
            <div className="foxy-home-review-copy">
              <p className="foxy-home-section-label">02 / PRODUCT WALKTHROUGH</p>
              <h2 id="foxy-review-heading" className="foxy-home-heading">
                Security feedback.<br /><span>With a reason.</span>
              </h2>
              <p>
                A useful finding should show where it came from, what the code is doing,
                and what deserves a human decision. Foxy keeps the evidence next to the
                risk instead of hiding it behind a score.
              </p>
              <div className="foxy-home-review-points">
                <span><Check size={14} /> File and line context</span>
                <span><Check size={14} /> Scope-bound inspection</span>
                <span><Check size={14} /> Review before remediation</span>
              </div>
              <p className="foxy-home-review-footnote">
                The interface at right is a static example, not a live scan or a claim
                about measured detection accuracy.
              </p>
            <details id="verification-replay" className="foxy-replay"><summary>Replay a verified beta.9 MCP session</summary>
              <ol><li>The installed MCP scanned a synthetic JavaScript file and reported <code>eval_usage</code>.</li>
              <li>A formatting-only edit retained the finding. Foxy returned <code>findings_remain</code>.</li>
              <li>After replacing the evaluation with string conversion and restarting MCP, Foxy recovered the baseline and returned <code>rescan_clean</code>. This verifies disappearance of the static pattern.</li></ol>
              <a href="https://github.com/Darkhero766/Vibeguard/blob/9a70ebac37a9d826b0706b9a6391584e448beb17/artifacts/api-server/scripts/test-agentshield-mcp-smoke.mjs">Reproduce this synthetic check</a>
            </details>
            </div>


            <figure className="foxy-home-review-demo" aria-label="Illustrative Foxy security review interface">
              <figcaption>ILLUSTRATIVE PRODUCT PREVIEW · NO LIVE SCAN</figcaption>
              <div className="foxy-home-review-window">
                <div className="foxy-home-review-topbar">
                  <div className="foxy-home-review-brand"><i /><i /><i /><b>FOXY / REVIEW</b></div>
                  <span>READ-ONLY SESSION</span>
                </div>
                <div className="foxy-home-review-repo">
                  <div><small>WORKSPACE</small><b>sample-app</b></div>
                  <div><small>INSPECTING</small><b>supabase / migrations</b></div>
                  <span>EXAMPLE</span>
                </div>
                <div className="foxy-home-review-body">
                  <aside className="foxy-home-review-sidebar">
                    <small>REPOSITORY</small>
                    <div className="foxy-home-review-file is-active"><span>SQL</span> update_notes.sql</div>
                    <div className="foxy-home-review-file"><span>TS</span> session.ts</div>
                    <div className="foxy-home-review-file"><span>JSON</span> config.json</div>
                    <div className="foxy-home-review-scope">
                      <small>SCOPE</small>
                      <b>Authorized root</b>
                      <span><i /> Workspace only</span>
                    </div>
                  </aside>
                  <div className="foxy-home-review-code">
                    <div className="foxy-home-review-code-head"><span>update_notes.sql</span><b>SQL</b></div>
                    <div className="foxy-home-code-line"><em>38</em><code>create policy "notes_update"</code></div>
                    <div className="foxy-home-code-line"><em>39</em><code>on public.notes</code></div>
                    <div className="foxy-home-code-line"><em>40</em><code>for update to authenticated</code></div>
                    <div className="foxy-home-code-line is-highlight"><em>41</em><code>using (true);</code></div>
                    <div className="foxy-home-code-line"><em>42</em><code>-- review row ownership scope</code></div>
                    <div className="foxy-home-review-code-foot">5 LINES SHOWN · EXAMPLE CONTENT</div>
                  </div>
                  <aside className="foxy-home-review-finding">
                    <div className="foxy-home-review-severity"><i /> POTENTIAL ISSUE</div>
                    <h3>Broad update predicate</h3>
                    <p>
                      In this example, <code>USING (true)</code> matches every existing
                      row for the policy. Confirm whether an owner-scoped predicate is
                      required before shipping.
                    </p>
                    <div className="foxy-home-review-evidence">
                      <small>EVIDENCE</small>
                      <b>update_notes.sql · line 41</b>
                    </div>
                    <div className="foxy-home-review-next">
                      <small>HUMAN REVIEW</small>
                      <span>Check intended roles and row ownership. Foxy does not apply a fix.</span>
                    </div>
                  </aside>
                </div>
                <div className="foxy-home-review-bottom">
                  <span><ShieldCheck size={12} /> FINDING WITH SOURCE CONTEXT</span>
                  <b>NO AUTOMATIC CHANGES</b>
                </div>
              </div>
            </figure>
          </div>
        </section>

        <section className="foxy-home-feature-section">
          <div className="foxy-home-wrap">
            <div className="foxy-home-section-label foxy-home-section-label-dark"><i /> 03 / THE SECURITY BOUNDARY</div>
            <h2 className="foxy-home-feature-title">Small surface.<br />Clear responsibility.</h2>
            <p className="foxy-home-feature-description">
              Keep the verifier independent from the agent that produced the code.
              Foxy reports what it can verify—and keeps incomplete coverage visible.
            </p>
            <div className="foxy-home-feature-grid">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article className="foxy-home-feature-card" key={feature.number}>
                    <div className="foxy-home-feature-card-top"><span>{feature.number}</span><Icon size={19} /></div>
                    <h3>{feature.title}</h3>
                    <p>{feature.text}</p>
                    <div className="foxy-home-feature-line" />
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="foxy-home-how foxy-home-wrap">
          <div>
            <p className="foxy-home-section-label">04 / THE LOOP</p>
            <h2 className="foxy-home-heading">From first draft<br />to verified change.</h2>
          </div>
          <div className="foxy-home-steps">
            <article><span>01</span><div><h3>Connect</h3><p>Choose your agent and review the project-level configuration plan before approving changes.</p></div></article>
            <article><span>02</span><div><h3>Inspect</h3><p>Ask your coding agent to run a scoped Foxy scan and explain the evidence behind each finding.</p></div></article>
            <article><span>03</span><div><h3>Verify</h3><p>Rescan after remediation. Unknown or incomplete coverage stays visible instead of being labelled safe.</p></div></article>
          </div>
        </section>

        <section className="foxy-home-hosts">
          <div className="foxy-home-wrap foxy-home-hosts-inner">
            <div>
              <p className="foxy-home-section-label foxy-home-section-label-dark">05 / AGENT CONNECTIONS</p>
              <h2 className="foxy-home-feature-title">Fits into<br />your workflow.</h2>
              <p className="foxy-home-hosts-copy">
                Foxy connects to supported coding environments through MCP.
                Project configuration is scoped, reviewable and approved in your own terminal.
              </p>
            </div>
            <div className="foxy-home-host-grid">
              <article><Terminal size={19} /><b>Codex CLI</b><span>MCP + Stop hook</span></article>
              <article><Code2 size={19} /><b>Claude Code</b><span>MCP + hooks</span></article>
              <article><ScanLine size={19} /><b>Cursor</b><span>MCP integration</span></article>
            </div>
          </div>
        </section>

        <section id="install" className="foxy-home-install-section foxy-home-wrap">
          <div className="foxy-home-install-shell">
            <div className="foxy-home-install-copy">
              <p className="foxy-home-section-label">06 / INSTALL FOXY</p>
              <h2 className="foxy-home-heading">One command.<br /><span>Your approval.</span></h2>
              <p>
                Select your coding agent. The bootstrap verifies the official GitHub
                prerelease, archive digest and package-content manifest before installation.
                It previews project changes for approval.
              </p>
              <div className="foxy-home-requirements">
                <span><Check size={13} /> Node.js 24.22.3+ or 26.13.1+</span>
                <span><Check size={13} /> Git and curl</span>
                <span><Check size={13} /> Linux, macOS or Windows Git Bash</span>
              </div>
            </div>
            <div className="foxy-home-console">
              <div className="foxy-home-console-head"><span><Terminal size={14} /> INSTALL COMMAND PREVIEW</span><b>USER-APPROVED SETUP</b></div>
              <p className="foxy-home-target-label" id="foxy-agent-target-label">Choose your agent</p>
              <div className="foxy-home-target-grid" id="foxy-agent-target" role="group" aria-labelledby="foxy-agent-target-label">
                {INSTALL_TARGETS.map((target) => (
                  <button
                    key={target.value}
                    type="button"
                    aria-pressed={selectedTarget === target.value}
                    onClick={() => { setSelectedTarget(target.value); setCopied(false); }}
                    className={selectedTarget === target.value ? 'is-selected' : ''}
                  >
                    {target.label}
                  </button>
                ))}
              </div>
              <p className="foxy-home-target-detail">{INSTALL_TARGETS.find((target) => target.value === selectedTarget)?.detail}</p>
              <div className="foxy-home-command"><code>{installCommand}</code></div>
              {INSTALL_ENABLED ? (
                <button type="button" onClick={copyInstallCommand} className="foxy-home-copy-button">
                  {copied ? <Check size={14} /> : <Clipboard size={14} />}
                  {copied ? 'Copied to clipboard' : 'Copy one-command installer'}
                </button>
              ) : (
                <button type="button" disabled aria-disabled="true" className="foxy-home-copy-button is-disabled">
                  <LockKeyhole size={14} /> Install unlocks after verified release
                </button>
              )}
              <details>
                <summary>Connect your VibeSane account (optional)</summary>
                <p>Local scans work offline. To track connected usage, run <code>foxy login</code> in an interactive terminal.
                  If a browser doesn’t open, go to <a href="/settings#foxy-account" className="underline">Foxy settings</a> on any device.
                  Enter the code from your own terminal within five minutes. Approval replaces the previous key.</p>
                <p>Restart your agent, then run <code>foxy account</code> to check usage. Use <code>foxy logout</code> to remove the local key.
                  Revoke access in Settings to disconnect other copies.</p>
              </details>
              <details>
                <summary>Installing in a terminal without prompts?</summary>
                <p>The installer places Foxy in <code>~/.local/bin</code>. Open your project in an interactive terminal and run <code>~/.local/bin/foxy install --agent auto</code> to review the setup. Restart the agent after approval.</p>
              </details>
              <details><summary>Installed but your agent cannot see Foxy?</summary><p>Open a terminal in your project, run <code>~/.local/bin/foxy install</code>, review the configuration, then restart your agent. Use <code>~/.local/bin/foxy doctor</code> for local diagnostics.</p></details>
              <div className="foxy-home-release-note" role="status">
                <ShieldCheck size={17} />
                <div>
                  <b>{INSTALL_ENABLED ? 'Verified release available' : 'Installation is disabled for this deployment'}</b>
                  <p>{INSTALL_ENABLED
                    ? 'Verify the release identity and review the installation plan before continuing.'
                    : 'The published beta is available on GitHub. This deployment has disabled the copy button.'}</p>
                </div>
              </div>
            </div>
          </div>
          <p className="foxy-home-disclaimer">
            <ShieldCheck size={14} />
            Foxy uses static security heuristics. It does not certify that a repository is secure.
            No precision, recall, or vulnerability-free claim is published before independent adjudication. Foxy's completion gate is cooperative, not tamper-proof; keep protected CI, branch rules and human review as the authoritative delivery controls.
          </p>
        </section>

        <section className="foxy-home-final">
          <div className="foxy-home-wrap foxy-home-final-inner">
            <div>
              <p className="foxy-home-section-label">VIBESANE / FOXY</p>
              <h2 className="foxy-home-heading">Build with your agent.<br /><span>Ship with evidence.</span></h2>
            </div>
            <a href="#install" className="foxy-home-button foxy-home-button-primary">Choose your agent <ArrowRight size={15} /></a>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
