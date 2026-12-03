# Foxy violet/orbital visual proposal — on hold

Status: **ON HOLD — preserved, not deleted or shipped as the current direction.**

The exact component source from the earlier violet/orbital proposal is preserved in this file for future comparison or restoration. Its original implementation commit is `775be90b4c2b8aa52e658b1d8b9dc1ccfd604fd2`; the related CSS system was introduced in `f101d4140416069dfe594cb6b05e6eebc4bae2c7`.

This archive is a design snapshot only. It is not imported by the production application.

---

```tsx
import { useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clipboard,
  Code2,
  Command,
  Eye,
  Github,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Terminal,
  Workflow,
} from 'lucide-react';
import { Link } from 'wouter';
import { Nav } from '@/components/Nav';
import { Footer } from '@/components/Footer';

const INSTALL_ENABLED = import.meta.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true';

const INSTALL_TARGETS = [
  { value: 'auto', label: 'Auto-detect', detail: 'Detect installed supported agents' },
  { value: 'codex', label: 'Codex CLI', detail: 'Project MCP + completion hook' },
  { value: 'claude', label: 'Claude Code', detail: 'Project MCP + hooks' },
  { value: 'cursor', label: 'Cursor', detail: 'Project MCP configuration' },
] as const;

type InstallTarget = (typeof INSTALL_TARGETS)[number]['value'];

const INSTALL_COMMANDS: Record<InstallTarget, string> = {
  auto: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent auto',
  codex: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent codex',
  claude: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent claude',
  cursor: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent cursor',
};

const PRINCIPLES = [
  {
    number: '01',
    icon: Eye,
    title: 'See what the agent changed',
    text: 'Inspect supported files in an explicitly authorized workspace. Findings carry evidence and scope, not vague AI advice.',
  },
  {
    number: '02',
    icon: LockKeyhole,
    title: 'Keep the boundary small',
    text: 'Foxy is a read-only MCP verifier. It does not receive shell, patch, commit, or deployment tools.',
  },
  {
    number: '03',
    icon: Workflow,
    title: 'Verify the repair',
    text: 'Make changes in your normal editor, rescan the same scope, and compare the result with the original evidence.',
  },
];

const STEPS = [
  ['Connect', 'Choose your agent and review the project-level configuration plan before approving changes.'],
  ['Inspect', 'Ask your coding agent to run a scoped Foxy scan and explain the evidence behind each finding.'],
  ['Verify', 'Rescan after remediation. Unknown or incomplete coverage stays visible instead of being labelled safe.'],
];

function OrbitalMark() {
  return (
    <div className="foxy-orbit-scene" role="img" aria-label="Abstract three-dimensional orbital security symbol">
      <div className="foxy-orbit-grid" />
      <div className="foxy-orbit-system">
        <div className="foxy-orbit-ring foxy-orbit-ring-one" />
        <div className="foxy-orbit-ring foxy-orbit-ring-two" />
        <div className="foxy-orbit-ring foxy-orbit-ring-three" />
        <div className="foxy-orbit-sphere">
          <div className="foxy-sphere-glint" />
          <div className="foxy-sphere-core" />
        </div>
        <span className="foxy-orbit-node foxy-node-one" />
        <span className="foxy-orbit-node foxy-node-two" />
        <span className="foxy-orbit-node foxy-node-three" />
      </div>
      <div className="foxy-orbit-label foxy-orbit-label-top">
        <span className="foxy-orbit-dot" /> LOCAL VERIFICATION
      </div>
      <div className="foxy-orbit-label foxy-orbit-label-bottom">
        <span>01</span> SCOPE LOCKED <i /> READ-ONLY
      </div>
    </div>
  );
}

export default function FoxyPage() {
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
    <div className="foxy-page min-h-screen">
      <Nav />
      <main>
        <section className="foxy-hero">
          <div className="foxy-hero-inner">
            <div className="foxy-hero-copy">
              <div className="foxy-kicker"><span /> VIBESANE / FOXY <b>Beta 0.7.0-beta.6</b></div>
              <p className="foxy-overline">A security layer for AI-assisted development</p>
              <h1>Your agent writes code.<br /><span>Foxy checks the work.</span></h1>
              <p className="foxy-hero-description">
                A local-first security verifier for AI coding workflows. Inspect generated
                changes, understand the evidence, and verify remediation before delivery.
                Your agent keeps building. Your security boundary stays explicit.
              </p>
              <div className="foxy-hero-actions">
                <a href="#install" className="foxy-button foxy-button-primary">
                  Get Foxy for your agent <ArrowUpRight size={16} />
                </a>
                <a href="https://github.com/Darkhero766/Vibeguard" target="_blank" rel="noopener noreferrer" className="foxy-button foxy-button-secondary">
                  <Github size={16} /> Explore source
                </a>
              </div>
              <div className="foxy-hero-meta">
                <span><LockKeyhole size={14} /> Local-first</span>
                <span><Eye size={14} /> Read-only MCP</span>
                <span><Code2 size={14} /> Reviewable source</span>
              </div>
            </div>
            <div className="foxy-hero-art">
              <OrbitalMark />
              <div className="foxy-terminal-card">
                <div className="foxy-terminal-top">
                  <span><i /> FOXY / LOCAL SESSION</span>
                  <span>READ-ONLY MCP</span>
                </div>
                <div className="foxy-terminal-command"><b>$</b> foxy scan --changed</div>
                <div className="foxy-terminal-line"><span>01</span> Resolve authorized workspace <b>OK</b></div>
                <div className="foxy-terminal-line"><span>02</span> Inspect supported files <b>OK</b></div>
                <div className="foxy-terminal-line"><span>03</span> Return evidence for review <b>READY</b></div>
                <div className="foxy-terminal-foot"><Activity size={13} /> SCOPE BOUNDARY ACTIVE <span>ILLUSTRATIVE UI</span></div>
              </div>
            </div>
          </div>
          <div className="foxy-hero-bottom">
            <span>BUILT FOR THE WAY SOFTWARE IS MADE NOW</span>
            <div><b>CODEX CLI</b><i /> <b>CLAUDE CODE</b><i /> <b>CURSOR</b></div>
          </div>
        </section>

        <section className="foxy-section foxy-intro">
          <div className="foxy-section-heading">
            <p className="foxy-section-label">01 / THE IDEA</p>
            <h2>Move fast.<br /><span>Keep the evidence.</span></h2>
          </div>
          <div className="foxy-intro-copy">
            <p className="foxy-lead">
              Coding agents are optimized to produce. Foxy adds a separate verification
              step between generated code and the decision to ship it.
            </p>
            <p>
              It works alongside your editor, coding agent and CI pipeline. It does not
              replace code review, branch protection, or a real security assessment.
              No precision, recall, or vulnerability-free claim is published before independent
              adjudication of the supported scanner rules.
            </p>
            <a href="#how-it-works" className="foxy-text-link">See how it works <ArrowDownRight size={15} /></a>
          </div>
        </section>

        <section className="foxy-principles">
          <div className="foxy-section foxy-principles-inner">
            <div className="foxy-section-heading">
              <p className="foxy-section-label">02 / THE BOUNDARY</p>
              <h2>Small surface.<br /><span>Clear responsibility.</span></h2>
            </div>
            <div className="foxy-principle-grid">
              {PRINCIPLES.map((item) => {
                const Icon = item.icon;
                return (
                  <article className="foxy-principle-card" key={item.number}>
                    <div className="foxy-card-top"><span>{item.number}</span><Icon size={19} /></div>
                    <h3>{item.title}</h3>
                    <p>{item.text}</p>
                    <div className="foxy-card-rule" />
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="foxy-section foxy-workflow">
          <div className="foxy-workflow-heading">
            <p className="foxy-section-label">03 / THE LOOP</p>
            <h2>From first draft<br />to verified change.</h2>
          </div>
          <div className="foxy-step-list">
            {STEPS.map(([title, text], index) => (
              <article className="foxy-step" key={title}>
                <span>0{index + 1}</span>
                <div><h3>{title}</h3><p>{text}</p></div>
                <ArrowUpRight size={18} />
              </article>
            ))}
          </div>
        </section>

        <section className="foxy-hosts">
          <div className="foxy-section foxy-hosts-inner">
            <div>
              <p className="foxy-section-label">04 / AGENT CONNECTIONS</p>
              <h2>Fits into<br />your workflow.</h2>
              <p className="foxy-hosts-copy">
                The beta package includes project-scoped connection adapters for
                supported coding environments. Review each configuration diff and
                approve it in your own terminal.
              </p>
            </div>
            <div className="foxy-host-grid">
              <article><Command size={20} /><b>Codex CLI</b><span>MCP + Stop hook</span></article>
              <article><Code2 size={20} /><b>Claude Code</b><span>MCP + hooks</span></article>
              <article><ScanLine size={20} /><b>Cursor</b><span>MCP integration</span></article>
            </div>
          </div>
        </section>

        <section id="install" className="foxy-section foxy-install-section">
          <div className="foxy-install-shell">
            <div className="foxy-install-intro">
              <p className="foxy-section-label">05 / INSTALL FOXY</p>
              <h2>One command.<br /><span>Your approval.</span></h2>
              <p>
                Select your coding agent. The installer verifies the official GitHub
                prerelease, archive digest and package-content manifest before it
                installs anything. Project configuration is shown for your approval.
              </p>
              <div className="foxy-install-requirements">
                <span><Check size={14} /> Node.js 24.22.3+ or 26.13.1+</span>
                <span><Check size={14} /> Git + curl</span>
                <span><Check size={14} /> macOS / Linux / Git Bash</span>
              </div>
            </div>
            <div className="foxy-install-console">
              <div className="foxy-console-head"><span><Terminal size={15} /> INSTALLER</span><span>USER-APPROVED SETUP</span></div>
              <p id="foxy-agent-target-label" className="foxy-target-label">Choose your agent</p>
              <div className="foxy-target-grid" id="foxy-agent-target" role="group" aria-labelledby="foxy-agent-target-label">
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
              <p className="foxy-target-detail">
                {INSTALL_TARGETS.find((target) => target.value === selectedTarget)?.detail}
              </p>
              <div className="foxy-command-block">
                <code>{installCommand}</code>
              </div>
              {INSTALL_ENABLED ? (
                <button type="button" onClick={copyInstallCommand} className="foxy-copy-button">
                  {copied ? <Check size={15} /> : <Clipboard size={15} />}
                  {copied ? 'Copied to clipboard' : 'Copy one-command installer'}
                </button>
              ) : (
                <button type="button" disabled aria-disabled="true" className="foxy-copy-button is-disabled">
                  <LockKeyhole size={15} /> Install unlocks after verified release
                </button>
              )}
              <div className="foxy-release-note" role="status">
                <ShieldCheck size={17} />
                <div>
                  <b>{INSTALL_ENABLED ? 'Verified release available' : 'Beta release is not published yet'}</b>
                  <p>{INSTALL_ENABLED
                    ? 'Verify the release identity and review the installation plan before continuing.'
                    : 'The host-specific commands are prepared. Installation remains locked until the signed release asset and its SHA-256 metadata are published and verified.'}</p>
                </div>
              </div>
            </div>
          </div>
          <div className="foxy-security-footnote">
            <ShieldCheck size={15} />
            Foxy's completion gate is cooperative, not tamper-proof. Keep protected CI,
            branch rules and human review as the authoritative delivery controls.
          </div>
        </section>

        <section className="foxy-final-cta">
          <div>
            <p className="foxy-section-label">FOXY / VIBESANE</p>
            <h2>Build with your agent.<br /><span>Ship with evidence.</span></h2>
          </div>
          <div className="foxy-final-actions">
            <a href="#install" className="foxy-button foxy-button-primary">Choose your agent <ArrowRight size={16} /></a>
            <Link href="/" className="foxy-text-link">Explore VibeSane <ArrowUpRight size={15} /></Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

```
