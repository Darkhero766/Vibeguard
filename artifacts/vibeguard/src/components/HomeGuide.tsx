import { ArrowRight, FileSearch, GitPullRequest, Globe, Plus, Terminal } from 'lucide-react';

const eyebrow = 'flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-primary';
const title =
  'mt-4 max-w-xl font-sans text-[28px] font-bold leading-tight tracking-normal sm:text-[36px]';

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
        <h2 id="report-example" className="vg-display mt-5 text-[44px] leading-[.95] sm:text-[62px]">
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

const products = [
  {
    icon: GitPullRequest,
    name: 'Repository Scanner',
    description: 'Scan a public repository once, or connect GitHub to check pushes and pull requests.',
    link: 'Scan a repository',
    href: '/scan-public',
  },
  {
    icon: Globe,
    name: 'SUE Product Audit',
    description:
      'Review your public website for the privacy, terms and support information visitors need.',
    link: 'Explore SUE',
    href: '/audit',
  },
  {
    icon: Terminal,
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
        <div className="mt-9 grid gap-5 lg:grid-cols-3">
          {products.map(({ icon: Icon, name, description, link, href }) => (
            <a
              key={name}
              href={href}
              className="vg-focus group flex flex-col items-start border border-border bg-card p-6 transition-colors hover:border-primary/50 sm:p-7"
            >
              <span className="grid h-11 w-11 place-items-center rounded-[9px] border border-primary/40 bg-primary/[0.06] text-primary">
                <Icon size={22} strokeWidth={1.6} />
              </span>
              <h3 className="mt-5 font-sans text-lg font-bold tracking-normal">{name}</h3>
              <p className="mb-7 mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
              <span className="mt-auto inline-flex items-center gap-2 text-[13px] font-bold group-hover:text-primary">
                {link}
                <ArrowRight size={15} />
              </span>
            </a>
          ))}
        </div>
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
