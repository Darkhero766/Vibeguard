import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Clipboard,
  Code2,
  Eye,
  Github,
  LockKeyhole,
  ShieldCheck,
  Terminal,
  Workflow,
} from 'lucide-react';
import { Link } from 'wouter';
import { Nav } from '@/components/Nav';
import { Footer } from '@/components/Footer';

const INSTALL_TARGETS = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'codex', label: 'Codex CLI' },
  { value: 'claude', label: 'Claude Code' },
  { value: 'cursor', label: 'Cursor' },
] as const;
type InstallTarget = (typeof INSTALL_TARGETS)[number]['value'];
const INSTALL_COMMANDS: Record<InstallTarget, string> = {
  auto: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent auto',
  codex: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent codex',
  claude: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent claude',
  cursor: 'curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent cursor',
};
const INSTALL_ENABLED = import.meta.env.VITE_FOXY_BETA_INSTALL_ENABLED === 'true';
// No precision, recall, or vulnerability-free claim is published before independent review is complete.

const principles = [
  {
    icon: Eye,
    number: '01',
    title: 'Read-only inspection',
    description:
      'Foxy exposes inspection and verification tools. It does not ship shell, patch, commit, or deployment tools.',
    note: 'Evidence before action',
  },
  {
    icon: LockKeyhole,
    number: '02',
    title: 'Explicit workspace scope',
    description:
      'Authorized repository roots define the boundary. Unsafe paths, incomplete coverage, and out-of-scope work fail closed.',
    note: 'Scoped · bounded · fail closed',
  },
  {
    icon: Workflow,
    number: '03',
    title: 'A measurable repair loop',
    description:
      'Inspect changed code, review the evidence, make changes in your normal editor, then rescan the same scope.',
    note: 'Inspect → Fix → Verify',
  },
  {
    icon: ShieldCheck,
    number: '04',
    title: 'Honest completion status',
    description:
      'Foxy reports unresolved or unknown security state. Your protected CI checks and human review remain authoritative.',
    note: 'No claim of tamper-proof blocking',
  },
];

const workflow = [
  {
    number: '01',
    title: 'Connect your workspace',
    description:
      'Run the installer from your project terminal. Review the exact host configuration changes and approve them yourself.',
  },
  {
    number: '02',
    title: 'Ask your coding agent to inspect',
    description:
      'The agent can call Foxy against the authorized repository scope and review actionable, bounded findings.',
  },
  {
    number: '03',
    title: 'Rescan before delivery',
    description:
      'After you make a change, compare the new scan with the original baseline and inspect the completion result.',
  },
];

const hosts = ['Codex CLI', 'Claude Code', 'Cursor'];

export default function FoxyPage() {
  const [copied, setCopied] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<InstallTarget>('auto');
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
    <div className="flex min-h-[100dvh] flex-col bg-[#f5f6f2] text-[#17201b]">
      <Nav />
      <main className="flex-1">
        <section className="relative isolate overflow-hidden bg-[#0b1410] text-[#f4f5ef]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div className="absolute inset-0 opacity-[0.14] [background-image:linear-gradient(rgba(198,213,195,.16)_1px,transparent_1px),linear-gradient(90deg,rgba(198,213,195,.16)_1px,transparent_1px)] [background-size:48px_48px]" />
            <div className="absolute -right-40 -top-48 h-[620px] w-[620px] rounded-full border border-[#c6d5c3]/10" />
            <div className="absolute -right-16 -top-24 h-[430px] w-[430px] rounded-full border border-[#c6d5c3]/10" />
            <div className="absolute right-20 top-24 h-56 w-56 rounded-full bg-[#b8d6a1]/10 blur-[90px]" />
          </div>

          <div className="relative mx-auto grid w-full max-w-[1200px] gap-14 px-5 pb-16 pt-16 sm:px-8 sm:pb-24 sm:pt-24 lg:grid-cols-[1.08fr_.92fr] lg:items-center">
            <div className="max-w-[690px]">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#b8d6a1]/25 bg-[#b8d6a1]/[0.08] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#c4dda9]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#c4dda9]" />
                Foxy <span className="text-white/40">/</span> by VibeSane
              </div>

              <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.22em] text-[#9eafa3]">
                Local-first security for AI-assisted development
              </p>
              <h1 className="mt-5 max-w-[680px] text-[48px] font-semibold leading-[0.98] tracking-[-0.055em] sm:text-[68px] lg:text-[76px]">
                Let your agent build.
                <span className="mt-2 block text-[#c4dda9]">Let Foxy verify.</span>
              </h1>
              <p className="mt-7 max-w-[590px] text-[15px] leading-7 text-[#c5cec5] sm:text-[17px] sm:leading-8">
                A local security verification layer for AI-written code. Inspect changes,
                understand risks, and verify remediation without handing the security
                verifier permission to rewrite or deploy your project.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3">
                <a
                  href="#install"
                  className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-[#c4dda9] px-5 py-3 text-[13px] font-semibold text-[#132017] shadow-[0_8px_30px_rgba(196,221,169,.12)] transition hover:-translate-y-0.5 hover:bg-[#d4e8bf] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c4dda9]"
                >
                  <Terminal size={16} /> Get Foxy for your agent <ArrowRight size={15} />
                </a>
                <a
                  href="https://github.com/Darkhero766/Vibeguard"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-[13px] font-medium text-white/90 transition hover:border-[#c4dda9]/60 hover:text-[#c4dda9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c4dda9]"
                >
                  <Github size={16} /> Explore source
                </a>
                <Link
                  href="/"
                  className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-[13px] font-medium text-white/90 transition hover:border-[#c4dda9]/60 hover:text-[#c4dda9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c4dda9]"
                >
                  Discover VibeSane
                </Link>
              </div>

              <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-white/10 pt-6 text-[11px] text-[#aebbb1]">
                <span className="inline-flex items-center gap-2"><LockKeyhole size={13} /> Local-first by default</span>
                <span className="inline-flex items-center gap-2"><Eye size={13} /> Read-only MCP surface</span>
                <span className="inline-flex items-center gap-2"><Code2 size={13} /> Reviewable source</span>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-[520px]">
              <div className="absolute -inset-5 rounded-[28px] bg-[#b8d6a1]/[0.07] blur-2xl" />
              <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#111d17] shadow-[0_28px_100px_rgba(0,0,0,.36)]">
                <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#c4dda9]" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#b4c1b6]">Illustrative workflow</span>
                  </div>
                  <span className="rounded-md border border-white/10 px-2 py-1 font-mono text-[9px] text-[#9eafa3]">LOCAL SESSION</span>
                </div>

                <div className="space-y-5 p-5 sm:p-7">
                  <div>
                    <p className="font-mono text-[10px] text-[#8fa397]">PROJECT / CURRENT WORKSPACE</p>
                    <p className="mt-2 text-[18px] font-semibold tracking-tight">Security review</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#09110d] p-4 sm:p-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#d9e8d1]">
                      <Terminal size={14} />
                      <span>$ foxy scan --changed</span>
                    </div>
                    <div className="mt-5 space-y-3 font-mono text-[10px] sm:text-[11px]">
                      <div className="flex items-start gap-3">
                        <span className="text-[#789080]">01</span>
                        <span className="text-[#c1cdc2]">Resolve authorized repository root</span>
                        <span className="ml-auto text-[#c4dda9]">CHECK</span>
                      </div>
                      <div className="flex items-start gap-3">
                        <span className="text-[#789080]">02</span>
                        <span className="text-[#c1cdc2]">Inspect supported changed files</span>
                        <span className="ml-auto text-[#c4dda9]">CHECK</span>
                      </div>
                      <div className="flex items-start gap-3">
                        <span className="text-[#789080]">03</span>
                        <span className="text-[#c1cdc2]">Return evidence for human review</span>
                        <span className="ml-auto text-[#c4dda9]">READY</span>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
                      <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#8fa397]">Permission model</p>
                      <p className="mt-2 text-[14px] font-semibold">Read-only</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
                      <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#8fa397]">Default data flow</p>
                      <p className="mt-2 text-[14px] font-semibold">Local-first</p>
                    </div>
                  </div>
                  <p className="text-[10px] leading-5 text-[#84968a]">
                    Conceptual UI only. This is not a live scan result or a security certification.
                  </p>
                </div>
              </div>
              <div className="relative mt-4 flex items-center justify-between gap-4 rounded-xl border border-[#b8d6a1]/20 bg-[#15231a] px-4 py-3 text-[11px] text-[#c4d4c7]">
                <span className="inline-flex items-center gap-2"><ShieldCheck size={14} className="text-[#c4dda9]" /> Evidence-led verification</span>
                <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#9eafa3]">Human review stays in control</span>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1200px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid gap-8 lg:grid-cols-[.82fr_1.18fr] lg:items-end">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#55734e]">The product</p>
              <h2 className="mt-4 max-w-[480px] text-[34px] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-[48px]">
                A verifier, not another code-writing agent.
              </h2>
            </div>
            <p className="max-w-[650px] text-[14px] leading-7 text-[#58645b]">
              Coding agents are built to move quickly. Foxy adds a separate verification
              step: a bounded view of the workspace, actionable findings, and a clear
              report of what was or was not verified.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {principles.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.number}
                  className="group rounded-2xl border border-[#dbe1d8] bg-white p-6 shadow-[0_8px_28px_rgba(23,32,27,.035)] transition duration-200 hover:-translate-y-1 hover:border-[#b8cbaa] hover:shadow-[0_18px_44px_rgba(23,32,27,.075)] sm:p-7"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eef3e9] text-[#476640]">
                      <Icon size={19} />
                    </span>
                    <span className="font-mono text-[10px] tracking-[0.12em] text-[#849087]">{item.number}</span>
                  </div>
                  <h3 className="mt-6 text-[20px] font-semibold tracking-tight">{item.title}</h3>
                  <p className="mt-3 text-[13px] leading-6 text-[#647067]">{item.description}</p>
                  <p className="mt-5 border-t border-[#edf0eb] pt-4 font-mono text-[9px] uppercase tracking-[0.13em] text-[#55734e]">{item.note}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="border-y border-[#e1e6de] bg-[#edf1e9]">
          <div className="mx-auto w-full max-w-[1200px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr]">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#55734e]">How it works</p>
                <h2 className="mt-4 max-w-[400px] text-[34px] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-[48px]">
                  From code change to a clearer decision.
                </h2>
                <p className="mt-5 max-w-[380px] text-[13px] leading-6 text-[#647067]">
                  Keep your editor, coding agent, CI pipeline, and human review in place.
                  Foxy adds a local verification loop alongside them.
                </p>
              </div>
              <div className="space-y-3">
                {workflow.map((step) => (
                  <article key={step.number} className="grid grid-cols-[48px_1fr] gap-4 rounded-xl border border-[#dce3d8] bg-white p-5 sm:grid-cols-[58px_1fr] sm:p-6">
                    <span className="font-mono text-[12px] text-[#6d8962]">{step.number}</span>
                    <div>
                      <h3 className="text-[17px] font-semibold tracking-tight">{step.title}</h3>
                      <p className="mt-2 text-[13px] leading-6 text-[#647067]">{step.description}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-[1200px] gap-5 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2">
          <div className="rounded-2xl bg-[#102017] p-7 text-[#f1f4ed] shadow-[0_16px_50px_rgba(16,32,23,.12)] sm:p-9">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#c4dda9]">Agent integrations</p>
            <h2 className="mt-4 text-[31px] font-semibold leading-[1.02] tracking-[-0.04em]">Works alongside your coding environment.</h2>
            <div className="mt-7 grid grid-cols-3 gap-2">
              {hosts.map((host) => (
                <div key={host} className="rounded-lg border border-white/15 bg-white/[0.04] px-2 py-3 text-center text-[11px] font-medium sm:px-3 sm:text-[12px]">
                  {host}
                </div>
              ))}
            </div>
            <p className="mt-5 text-[12px] leading-6 text-[#b4c2b6]">
              Adapters are included in the beta candidate. Real install, discovery,
              trust, and completion-gate acceptance remains required for every host
              and operating system advertised as supported.
            </p>
          </div>

          <div className="rounded-2xl border border-[#dbe1d8] bg-white p-7 shadow-[0_8px_28px_rgba(23,32,27,.035)] sm:p-9">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#55734e]">Security boundary</p>
            <h2 className="mt-4 text-[30px] font-semibold leading-[1.02] tracking-[-0.04em]">A useful signal, not a replacement for controls.</h2>
            <p className="mt-5 text-[13px] leading-6 text-[#647067]">
              The completion gate is cooperative. It is not tamper-proof against the
              same local user or a compromised agent. Use required CI checks, protected
              branches, and human review as the authoritative delivery controls.
            </p>
            <a
              href="https://github.com/Darkhero766/Vibeguard"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex items-center gap-2 text-[12px] font-semibold text-[#486541] underline underline-offset-4 transition hover:text-[#17201b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#55734e]"
            >
              Read the engineering notes <ArrowRight size={14} />
            </a>
          </div>
        </section>

        <section id="install" className="mx-auto w-full max-w-[1200px] px-5 pb-20 sm:px-8 sm:pb-24">
          <div className="overflow-hidden rounded-2xl border border-[#dbe1d8] bg-white shadow-[0_16px_50px_rgba(23,32,27,.06)]">
            <div className="grid lg:grid-cols-[1fr_1.05fr]">
              <div className="bg-[#102017] p-7 text-[#f1f4ed] sm:p-9">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#c4dda9]">Foxy release channel</p>
                <div className="mt-5 flex items-center gap-3">
                  <h2 className="text-[34px] font-semibold tracking-[-0.05em]">Foxy</h2>
                  <span className="rounded-full border border-white/20 px-3 py-1 font-mono text-[10px] text-[#cbd8ce]">Beta 0.7.0-beta.6</span>
                </div>
                <p className="mt-4 max-w-[440px] text-[13px] leading-6 text-[#b9c7bc]">
                  The candidate is still subject to independent security review,
                  scanner-accuracy adjudication, and real-host acceptance. No precision,
                  recall, or vulnerability-free claim is published while those reviews
                  remain incomplete.
                </p>
                <div className="mt-7 flex items-start gap-3 border-t border-white/15 pt-5">
                  <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#c4dda9]" />
                  <p className="text-[11px] leading-5 text-[#c1cec3]">
                    Public installation stays disabled until the release evidence and
                    owner-controlled publication gates are satisfied.
                  </p>
                </div>
              </div>

              <div className="p-7 sm:p-9">
                <div className="flex items-center gap-2 text-[#55734e]">
                  <Terminal size={16} />
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em]">Local installer</p>
                </div>
                <h3 className="mt-4 text-[24px] font-semibold tracking-[-0.035em]">One command. Your approval.</h3>
                <p className="mt-3 text-[13px] leading-6 text-[#647067]">
                  Choose the agent in this project. The bootstrap verifies the official
                  GitHub prerelease, archive SHA-256 and package-content digest before
                  it installs anything, then asks you to approve the workspace changes.
                </p>
                <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="AI agent install target">
                  {INSTALL_TARGETS.map((target) => (
                    <button
                      key={target.value}
                      type="button"
                      aria-pressed={selectedTarget === target.value}
                      onClick={() => {
                        setSelectedTarget(target.value);
                        setCopied(false);
                      }}
                      className={`min-h-10 rounded-lg border px-3 py-2 text-[11px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#55734e] ${
                        selectedTarget === target.value
                          ? 'border-[#476640] bg-[#eaf1e5] text-[#29452b]'
                          : 'border-[#dbe1d8] bg-white text-[#647067] hover:border-[#aabca2]'
                      }`}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
                <div className="mt-3">
                  <code className="block overflow-x-auto rounded-xl border border-[#dce3d8] bg-[#f5f7f3] p-4 font-mono text-[11px] leading-6 text-[#26392a]">
                    {installCommand}
                  </code>
                  {INSTALL_ENABLED ? (
                    <button
                      type="button"
                      onClick={copyInstallCommand}
                      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#193323] px-4 py-2.5 text-[11px] font-semibold text-white transition hover:bg-[#294b35] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#55734e]"
                    >
                      {copied ? <Check size={14} /> : <Clipboard size={14} />}
                      {copied ? 'Copied install command' : 'Copy one-command installer'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="mt-3 inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-lg border border-[#dbe1d8] bg-[#f3f5f1] px-4 py-2.5 text-[11px] font-semibold text-[#7b857d]"
                    >
                      <LockKeyhole size={14} />
                      Install unlocks after verified release
                    </button>
                  )}
                </div>
                {!INSTALL_ENABLED && (
                  <div className="mt-4 rounded-xl border border-dashed border-[#cbd4c7] bg-[#f7f9f5] p-4" role="status">
                    <p className="text-[13px] font-semibold text-[#35473a]">Beta release is not published yet</p>
                    <p className="mt-1 text-[12px] leading-5 text-[#6d796f]">
                      The host-specific one-line commands are ready, but installation stays locked
                      until the signed, checksum-verified release asset is publicly available.
                      Selecting a host never changes your computer.
                    </p>
                  </div>
                )}
                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#edf0eb] pt-5 text-[10px] text-[#758078]">
                  <span>Node.js 24.22.3+ (24 LTS) · 26.13.1+ (26 LTS)</span>
                  <span>Git required</span>
                  <span>macOS · Linux · Git Bash</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
