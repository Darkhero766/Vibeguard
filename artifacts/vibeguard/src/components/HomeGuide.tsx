import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  FileSearch,
  Github,
  GitPullRequest,
  Globe,
  ListChecks,
  type LucideIcon,
  Lock,
  Plus,
  Terminal,
} from 'lucide-react';

const eyebrow = 'flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-primary';
const title =
  'mt-4 max-w-2xl text-balance font-sans text-[28px] font-extrabold leading-tight tracking-normal sm:text-[36px]';

export function ReportExample() {
  return (
    <section
      aria-labelledby="report-example"
      className="grid gap-8 border-y border-border py-14 sm:py-20 lg:grid-cols-[.9fr_1.1fr] lg:items-center lg:gap-14"
    >
      <div>
        <p className={eyebrow}>
          <FileSearch size={15} /> Sample report
        </p>
        <h2 id="report-example" className="vg-display mt-5 text-[44px] leading-[1.06] sm:text-[62px]">
          What does a finding <span className="text-primary">look like?</span>
        </h2>
        <p className="mt-5 max-w-md text-[15px] leading-7 text-muted-foreground">
          Imagine you’re building a shared notes app. The database migration creates a table for private
          notes, but it leaves out the rule that keeps each person’s notes private.
        </p>
        <a
          href="/scan-public"
          className="vg-focus mt-6 inline-flex items-center gap-2 text-sm font-bold underline underline-offset-4 hover:text-primary"
        >
          Scan a public repository <ArrowRight size={15} />
        </a>
      </div>
      <article className="min-w-0 border-2 border-foreground bg-card shadow-[5px_5px_0_hsl(var(--foreground))]">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-foreground px-5 py-4 font-mono text-[11px] text-background">
          <span>migrations/notes.sql · line 4</span>
          <span className="border border-[#e7d3b3] bg-[#f8efe1] px-2 py-1 text-[10px] uppercase tracking-widest text-[#85541f]">
            Example
          </span>
        </div>
        <div className="p-5 sm:p-7">
          <h3 className="font-sans text-xl font-bold tracking-normal">Missing row-level security</h3>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            If signed-in users can read this table, they may be able to read notes that belong to someone
            else.
          </p>
          <div className="mt-5 border-t border-border pt-5">
            <p className={eyebrow}>Suggested fix</p>
            <p className="mt-2 text-sm leading-6">
              Enable row-level security and restrict reads to the owner of each note.
            </p>
          </div>
          <div className="mt-5 border-l-2 border-[#66763e] bg-[#eef1e4] px-4 py-3 text-[13px] leading-6 text-[#39452b]">
            <strong>Verify the change.</strong> Use two test accounts. Each should see its own notes and
            none of the other account’s notes.
          </div>
        </div>
      </article>
    </section>
  );
}

const steps = [
  {
    icon: Github,
    surface: 'bg-[#f8dfc7]',
    num: '01',
    title: 'Paste your public repo URL',
    desc: 'Drop in any public GitHub repository URL. No installation, no tokens, no permissions needed.',
  },
  {
    icon: FileSearch,
    surface: 'bg-[#e3def4]',
    num: '02',
    title: 'Review the security checks',
    desc: 'Look for missing access policies, exposed credentials and risky database writes in supported files.',
  },
  {
    icon: Lock,
    surface: 'bg-[#cfe8dc]',
    num: '03',
    title: 'Get a plain-English report',
    desc: 'Every finding includes a clear explanation, the exact file path, and the line number so you know exactly what to fix.',
  },
];

const guideGrid = 'mt-10 grid gap-7 min-[900px]:grid-cols-3';
const guideCard =
  'flex min-w-0 flex-col items-start border-2 border-foreground p-6 shadow-[5px_5px_0_hsl(var(--foreground))] sm:p-7';
const guideTitle = 'mt-6 text-balance font-sans text-xl font-extrabold leading-snug tracking-normal';
const guideCopy = 'mt-2 text-sm leading-6 text-foreground/80';

function GuideIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-11 place-items-center border-2 border-foreground bg-card shadow-[2px_2px_0_hsl(var(--foreground))]"
    >
      <Icon size={22} strokeWidth={1.75} />
    </span>
  );
}

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="steps-heading"
      className="mt-24 border-t border-border pt-16 pb-20"
    >
      <p className={eyebrow}>
        <span className="h-px w-8 bg-primary" />
        How it works
      </p>
      <h2 id="steps-heading" className={title}>
        From a GitHub link to your first report.
      </h2>
      <ol className={guideGrid}>
        {steps.map(({ icon, num, title, desc, surface }) => (
          <li key={num} className={`${guideCard} ${surface}`}>
            <div className="flex w-full items-center justify-between">
              <GuideIcon icon={icon} />
              <span
                aria-hidden="true"
                className="vg-display text-[46px] leading-none text-foreground/65"
              >
                {num}
              </span>
            </div>
            <h3 className={guideTitle}>{title}</h3>
            <p className={guideCopy}>{desc}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const products = [
  {
    icon: GitPullRequest,
    surface: 'bg-[#f6e5af]',
    name: 'Repository Scanner',
    description: 'Scan a public repository once, or connect GitHub to check pushes and pull requests.',
    link: 'Scan a repository',
    href: '/scan-public',
  },
  {
    icon: Globe,
    surface: 'bg-[#f4d9d5]',
    name: 'SUE Product Audit',
    description:
      'Review your public website for the privacy, terms and support information visitors need.',
    link: 'Explore SUE',
    href: '/audit',
  },
  {
    icon: Terminal,
    surface: 'bg-[#d5e6f4]',
    name: 'Foxy MCP',
    description:
      'Ask your coding agent to check local edits and review the same finding again after a fix.',
    link: 'Set up Foxy',
    href: '/foxy',
  },
];
const questions = [
  [
    'Can I try a scan before installing the GitHub App?',
    'Yes. Start with the URL of a public GitHub repository. For private repositories or automatic PR checks, sign in and choose which repositories the GitHub App can access.',
  ],
  [
    'What happens when I connect a repository?',
    'VibeSane runs an initial scan and sets up checks for pushes and pull requests. You can also enter a website address for SUE or copy the Foxy setup command.',
  ],
  [
    'Do I need a live website to check my code?',
    'No. Repository scans and Foxy work before launch. SUE needs a public website that you have permission to audit.',
  ],
  [
    'Does connecting GitHub install Foxy on my computer?',
    'No. Run the setup command in your local repository, review the proposed agent configuration and approve it. You can use Foxy locally without connecting an account.',
  ],
  [
    'What does a scan with no findings mean?',
    'The checks that ran reported no issues. Review which files were scanned, check any coverage warnings and test access controls with different user roles before release.',
  ],
];

const checklist = [
  'Check which files the scan skipped.',
  'Test that one account can’t read another’s data.',
  'Rescan the changed files after your fix.',
];

const prompts = [
  {
    label: 'Review changes',
    text: 'Use Foxy to scan my changed files. For each finding, show the file, line and evidence. List any files or checks that were skipped.',
  },
  {
    label: 'Recheck a fix',
    text: 'Use Foxy to recheck the earlier finding. Explain what changed, whether the issue still appears and what I need to test manually.',
  },
];

const cardStyle =
  'flex min-w-0 flex-col border-2 border-foreground p-6 shadow-[5px_5px_0_hsl(var(--foreground))] sm:p-8';
const cardLabel = 'flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.15em]';
const cardHeading = 'vg-display mb-5 mt-5 text-[40px] leading-[1.06] sm:text-[52px]';

function MergeChecklist() {
  const [checked, setChecked] = useState(() => checklist.map(() => false));
  const count = checked.filter(Boolean).length;
  return (
    <article aria-labelledby="merge-checklist" className={`${cardStyle} bg-[#dce7cd] dark:bg-[#283523]`}>
      <p className={cardLabel}>
        <ListChecks size={20} aria-hidden="true" /> Manual checklist
      </p>
      <h2 className={cardHeading} id="merge-checklist">
        Ready to merge?
      </h2>
      <div className="mb-6 divide-y divide-foreground/20 border-y border-foreground/20">
        {checklist.map((item, index) => (
          <label
            key={item}
            className="flex cursor-pointer items-start gap-3 py-4 text-sm font-semibold leading-6"
          >
            <input
              type="checkbox"
              className="vg-focus mt-0.5 size-5 shrink-0 cursor-pointer accent-foreground"
              checked={checked[index]}
              onChange={() =>
                setChecked((items) => items.map((value, i) => (i === index ? !value : value)))
              }
            />
            {item}
          </label>
        ))}
      </div>
      <div className="mt-auto flex items-center gap-4">
        <span role="status" className="font-mono text-xs">
          {count} of {checklist.length} checked
        </span>
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {checklist.map((item, index) => (
            <span
              key={item}
              className={`h-2 flex-1 ${index < count ? 'bg-foreground' : 'bg-foreground/15'}`}
            />
          ))}
        </div>
      </div>
    </article>
  );
}

function PromptText({ text }: { text: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }
  return (
    <>
      <p className="my-5 select-all border-l-2 border-foreground/40 pl-4 text-sm leading-6">{text}</p>
      <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-4">
        <button
          type="button"
          onClick={copy}
          className="vg-button vg-focus inline-flex items-center gap-2 border-foreground bg-foreground px-4 py-3 text-[13px] font-bold text-background"
        >
          {status === 'copied' ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          <span aria-live="polite">{status === 'copied' ? 'Copied' : 'Copy prompt'}</span>
        </button>
        <a
          href="/foxy#install"
          className="vg-focus inline-flex items-center gap-2 text-[13px] font-bold underline underline-offset-4"
        >
          Set up Foxy <ArrowRight size={15} aria-hidden="true" />
        </a>
      </div>
      {status === 'manual' && (
        <p role="status" className="mt-3 text-sm">
          Select the prompt above and copy it manually.
        </p>
      )}
    </>
  );
}

function FoxyPrompts() {
  const [prompt, setPrompt] = useState(prompts[0]);
  return (
    <article aria-labelledby="foxy-prompts" className={`${cardStyle} bg-[#dce6f2] dark:bg-[#232e40]`}>
      <p className={cardLabel}>
        <Terminal size={20} aria-hidden="true" /> Agent prompts
      </p>
      <h2 className={cardHeading} id="foxy-prompts">
        Give Foxy a task
      </h2>
      <div role="group" aria-label="Choose a prompt" className="flex flex-wrap gap-2">
        {prompts.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={option === prompt}
            onClick={() => setPrompt(option)}
            className="vg-focus border border-foreground/50 px-3 py-2.5 text-[13px] font-bold hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-background aria-pressed:shadow-[2px_2px_0_hsl(var(--foreground))]"
          >
            {option.label}
          </button>
        ))}
      </div>
      <PromptText key={prompt.label} text={prompt.text} />
    </article>
  );
}

export function ProductGuide() {
  return (
    <>
      <section aria-labelledby="product-guide" className="py-16 sm:py-20">
        <p className={eyebrow}>
          <span className="h-px w-8 bg-primary" />
          VibeSane tools
        </p>
        <h2 className={title} id="product-guide">
          What would you like to check?
        </h2>
        <div className={guideGrid}>
          {products.map(({ icon, name, description, link, href, surface }) => (
            <a
              key={name}
              href={href}
              className={`${guideCard} ${surface} vg-focus group motion-safe:transition-transform motion-safe:hover:-translate-y-1`}
            >
              <GuideIcon icon={icon} />
              <h3 className={guideTitle}>{name}</h3>
              <p className={`${guideCopy} mb-7`}>{description}</p>
              <span className="mt-auto flex w-full items-center justify-between gap-3 border-t border-foreground/25 pt-4 text-sm font-bold underline-offset-4 group-hover:underline">
                {link}
                <ArrowRight size={15} />
              </span>
            </a>
          ))}
        </div>
      </section>
      <section aria-label="Before you merge" className="mb-16 grid gap-7 sm:mb-20 lg:grid-cols-2">
        <MergeChecklist />
        <FoxyPrompts />
      </section>
      <section
        aria-labelledby="home-questions"
        className="grid items-start gap-8 border-t border-border py-16 sm:py-20 lg:grid-cols-[1fr_1.8fr] lg:gap-16"
      >
        <div>
          <p className={eyebrow}>
            <span className="h-px w-8 bg-primary" />
            Common questions
          </p>
          <h2 className={title} id="home-questions">
            Before your first scan
          </h2>
        </div>
        <div className="divide-y divide-border border-y border-border">
          {questions.map(([question, answer]) => (
            <details key={question} className="group">
              <summary className="vg-focus flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-[15px] font-bold [&::-webkit-details-marker]:hidden">
                {question}
                <Plus
                  aria-hidden="true"
                  size={18}
                  className="shrink-0 text-primary group-open:rotate-45"
                />
              </summary>
              <p className="pb-6 pr-4 text-sm leading-6 text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
