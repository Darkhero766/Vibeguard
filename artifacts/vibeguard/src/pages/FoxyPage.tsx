import { useState } from 'react';
import { ArrowRight, Check, Clipboard, Eye, Github, Lock, ShieldCheck, Terminal, Workflow } from 'lucide-react';
import { Link } from 'wouter';
import { Nav } from '@/components/Nav';
import { Footer } from '@/components/Footer';

const INSTALL_COMMAND = 'curl -fsSL https://vibesane.app/install.sh | bash';
const INSTALL_ENABLED = import.meta.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true';

const capabilities = [
  {
    icon: Eye,
    title: 'Read-only by design',
    description: 'The MCP surface exposes security inspection and verification tools. It does not provide shell, patch, commit, or deployment tools.',
    detail: 'Review before you act',
  },
  {
    icon: Lock,
    title: 'Workspace boundaries',
    description: 'Authorized repository roots scope what Foxy can inspect. Unsafe paths and out-of-scope workspaces fail closed.',
    detail: 'Explicit roots · fail closed',
  },
  {
    icon: Workflow,
    title: 'Verify the fix',
    description: 'Scan changed files, review actionable findings, make changes in your normal editor, then rescan to verify remediation.',
    detail: 'Inspect → Fix → Verify',
  },
  {
    icon: ShieldCheck,
    title: 'Completion signal',
    description: 'A cooperative completion gate reports unresolved findings. Protected CI checks and human review remain the authoritative external controls.',
    detail: 'No false promise of tamper-proof blocking',
  },
];

const steps = [
  ['01', 'Connect locally', 'Install the CLI and explicitly authorize the project root in your coding agent.'],
  ['02', 'Inspect changes', 'Ask your agent to run a scoped security scan and examine the findings.'],
  ['03', 'Verify before delivery', 'Rescan after remediation and review the completion status alongside your normal CI and code review.'],
];

export default function FoxyPage() {
  const [copied, setCopied] = useState(false);

  const copyInstallCommand = async () => {
    if (!INSTALL_ENABLED) return;
    try {
      await navigator.clipboard.writeText(INSTALL_COMMAND);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <Nav />
      <main className="flex-1">
        <section className="relative isolate overflow-hidden border-b border-border bg-[#101311] text-[#f4f1ea]">
          <div className="pointer-events-none absolute inset-0 opacity-40" aria-hidden="true">
            <div className="absolute inset-0 bg-[linear-gradient(rgba(244,200,66,.08)_1px,transparent_1px),linear-gradient(90deg,rgba(244,200,66,.08)_1px,transparent_1px)] bg-[size:34px_34px]" />
            <div className="absolute -right-20 top-10 h-72 w-72 rounded-full border border-[#f4c842]/20 sm:h-[430px] sm:w-[430px]" />
            <div className="absolute -right-8 top-22 h-52 w-52 rounded-full border border-[#f4c842]/20 sm:h-[330px] sm:w-[330px]" />
            <div className="absolute right-20 top-40 h-24 w-24 rounded-full border border-[#e34a3b]/30 sm:right-36 sm:top-52 sm:h-40 sm:w-40" />
          </div>
          <div className="relative mx-auto grid w-full max-w-[1120px] gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
            <div className="max-w-[720px]">
              <div className="inline-flex items-center gap-2 border border-[#f4c842]/50 bg-[#f4c842]/10 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#f4c842]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#f4c842]" />
                Foxy · by VibeSane
              </div>
              <p className="mt-7 font-mono text-[10px] uppercase tracking-[0.2em] text-[#a8ada5]">Local-first security for AI coding workflows</p>
              <h1 className="mt-5 text-[58px] leading-[.86] tracking-[0.01em] sm:text-[82px] lg:text-[94px]">
                Let your agent build.
                <span className="mt-2 block text-[#f4c842]">Let Foxy verify.</span>
              </h1>
              <p className="mt-7 max-w-[600px] text-[15px] leading-7 text-[#c2c6be] sm:text-[17px]">
                Foxy is a local security verification layer for AI-assisted development. Inspect code changes, surface actionable risks, and verify remediation before delivery—without giving the security agent permission to rewrite or deploy your project.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="https://github.com/Darkhero766/Vibeguard" target="_blank" rel="noopener noreferrer" className="vg-button vg-focus inline-flex items-center gap-2 border-2 border-[#f4c842] bg-[#f4c842] px-5 py-3 text-[12px] font-bold uppercase tracking-[0.08em] text-[#101311]">
                  <Github size={15} /> View source <ArrowRight size={14} />
                </a>
                <Link href="/" className="vg-button vg-focus inline-flex items-center gap-2 border border-white/25 bg-white/5 px-5 py-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-white hover:border-[#f4c842] hover:text-[#f4c842]">
                  Explore VibeSane
                </Link>
              </div>
            </div>

            <aside className="border border-[#495047] bg-[#171c18]/95 p-5 shadow-[8px_8px_0_rgba(244,200,66,.16)] sm:p-7">
              <div className="flex items-center justify-between border-b border-[#343b34] pb-4">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#a8ada5]">Release channel</span>
                <span className="border border-[#f4c842]/50 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[#f4c842]">Pre-release</span>
              </div>
              <div className="mt-6 flex items-baseline justify-between gap-3">
                <span className="text-[36px] font-semibold tracking-[-0.05em]">Foxy</span>
                <span className="font-mono text-[10px] text-[#a8ada5]">Beta 0.7.0-beta.6</span>
              </div>
              <p className="mt-2 text-[13px] leading-6 text-[#c2c6be]">The candidate is undergoing independent security, scanner-accuracy adjudication, and real-host acceptance review. No precision, recall, or vulnerability-free claim is published; public installation remains disabled until the release gates are complete.</p>
              <div className="mt-6 border border-[#495047] bg-[#101311] p-4">
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#a8ada5]">
                  <Terminal size={13} /> Installer status
                </div>
                <p className="mt-3 text-[13px] font-semibold text-[#f4f1ea]">{INSTALL_ENABLED ? 'Public installer enabled' : 'Public installer not available yet'}</p>
                <p className="mt-1 text-[11px] leading-5 text-[#9da49b]">{INSTALL_ENABLED ? 'Use the command below to install the approved release.' : 'This page will not offer an install command until the release owner enables it after review.'}</p>
                {INSTALL_ENABLED ? (
                  <div className="mt-4">
                    <code className="block break-all border border-[#343b34] bg-[#090b09] p-3 font-mono text-[11px] leading-5 text-[#f4c842]">{INSTALL_COMMAND}</code>
                    <button type="button" onClick={copyInstallCommand} className="vg-button vg-focus mt-3 inline-flex items-center gap-2 border border-[#f4c842] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#f4c842] hover:bg-[#f4c842] hover:text-[#101311]">
                      {copied ? <Check size={13} /> : <Clipboard size={13} />}
                      {copied ? 'Copied' : 'Copy install command'}
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 border border-dashed border-[#6a5740] bg-[#f4c842]/5 px-3 py-3 font-mono text-[10px] uppercase leading-5 tracking-[0.08em] text-[#d8c58f]">
                    Install disabled · review required
                  </div>
                )}
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="border border-[#343b34] p-3"><p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#8f988e]">MCP surface</p><p className="mt-1 text-[13px] font-semibold">Read-only</p></div>
                <div className="border border-[#343b34] p-3"><p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#8f988e]">Default data flow</p><p className="mt-1 text-[13px] font-semibold">Local-first</p></div>
              </div>
            </aside>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="max-w-[680px]">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">Security model</p>
            <h2 className="mt-4 text-[36px] leading-[.92] sm:text-[54px]">A verifier, not another code-writing agent.</h2>
            <p className="mt-5 text-[14px] leading-7 text-muted-foreground">Foxy is designed to sit beside your coding agent and independently inspect the workspace. Its job is to produce evidence and a completion signal—not to take over your editor or silently change your code.</p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {capabilities.map((item, index) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="group border-2 border-foreground bg-card p-6 shadow-[5px_5px_0_hsl(var(--foreground))] transition-transform hover:-translate-y-1 sm:p-7">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex h-10 w-10 items-center justify-center border border-primary/40 bg-primary/10 text-primary"><Icon size={19} /></span>
                    <span className="font-mono text-[10px] text-muted-foreground">0{index + 1}</span>
                  </div>
                  <h3 className="mt-6 text-[21px] font-bold">{item.title}</h3>
                  <p className="mt-3 text-[13px] leading-6 text-muted-foreground">{item.description}</p>
                  <p className="mt-5 border-t border-border pt-4 font-mono text-[9px] uppercase tracking-[0.12em] text-primary">{item.detail}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="border-y border-border bg-secondary/50">
          <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr]">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">Workflow</p>
                <h2 className="mt-4 text-[36px] leading-[.92] sm:text-[50px]">A clear path from change to confidence.</h2>
                <p className="mt-5 text-[13px] leading-6 text-muted-foreground">Use Foxy as a verification step in your existing development process. Keep your regular CI, code review, and release controls in place.</p>
              </div>
              <div className="space-y-3">
                {steps.map(([number, title, description]) => (
                  <div key={number} className="grid grid-cols-[46px_1fr] gap-4 border border-border bg-card p-5 sm:grid-cols-[60px_1fr] sm:p-6">
                    <span className="font-mono text-[14px] text-primary">{number}</span>
                    <div><h3 className="text-[18px] font-bold">{title}</h3><p className="mt-2 text-[13px] leading-6 text-muted-foreground">{description}</p></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-[1120px] gap-6 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2">
          <div className="border-2 border-foreground bg-[#101311] p-7 text-[#f4f1ea] shadow-[6px_6px_0_hsl(var(--foreground))] sm:p-9">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#f4c842]">Agent integrations</p>
            <h2 className="mt-4 text-[34px] leading-[.9]">Fits into the tools you already use.</h2>
            <div className="mt-7 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {['Codex CLI', 'Claude Code', 'Cursor'].map((host) => <div key={host} className="border border-white/20 px-3 py-3 text-center text-[12px] font-semibold">{host}</div>)}
            </div>
            <p className="mt-5 text-[12px] leading-6 text-[#aeb5ab]">Adapters are included in the beta candidate. Live install, discovery, trust, and completion-gate acceptance is still required for each advertised host and operating system before general availability.</p>
          </div>
          <div className="border-2 border-foreground bg-card p-7 shadow-[6px_6px_0_hsl(var(--foreground))] sm:p-9">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Important boundary</p>
            <h2 className="mt-4 text-[30px] leading-[.95]">Security gates need independent controls.</h2>
            <p className="mt-5 text-[13px] leading-6 text-muted-foreground">The completion gate is cooperative. It is not tamper-proof against the same local user or a compromised agent. Use required CI checks, protected branches, and human review as the authoritative delivery controls.</p>
            <a href="https://github.com/Darkhero766/Vibeguard" target="_blank" rel="noopener noreferrer" className="vg-focus mt-6 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-primary underline underline-offset-4 hover:text-foreground">Inspect the engineering work <ArrowRight size={13} /></a>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
