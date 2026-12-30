import { useState } from 'react';
import { ArrowRight, ArrowUp, Check, Copy, Gift } from 'lucide-react';
import { getReferralProfile, referralUrl } from '@/lib/referrals';

const guide = [
  [
    'Choose a repository',
    'Connect GitHub and choose which repositories VibeSane can check.',
    '#connected-tools',
  ],
  [
    'Scan a public repo',
    'Review the findings and check which files the scanner skipped.',
    '/scan-public',
  ],
  [
    'Recheck with Foxy',
    'Ask your coding agent to review the fix and explain what still needs testing.',
    '/foxy#install',
  ],
];

function Invite({ uid }: { uid: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'copied' | 'manual' | 'error'>('idle');
  const [url, setUrl] = useState('');
  async function copy() {
    setState('loading');
    let link = url;
    try {
      if (!link) link = referralUrl((await getReferralProfile(uid)).code);
      setUrl(link);
    } catch {
      setState('error');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setState('copied');
    } catch {
      setState('manual');
    }
  }
  return (
    <section
      className="my-16 flex flex-wrap items-center gap-6 border-y-2 border-foreground bg-[#f5decc] p-6 sm:my-24 sm:p-9"
      aria-label="Refer a friend"
    >
      <Gift size={30} aria-hidden="true" />
      <div className="min-w-0 flex-[1_1_290px]">
        <h2 className="font-sans text-2xl font-extrabold leading-tight tracking-normal">
          Invite a friend, earn $5
        </h2>
        <p className="mt-2 text-sm leading-6">
          Earn a one-time commission on a qualifying subscription.{' '}
          <a href="/refer" className="vg-focus font-bold underline underline-offset-4">
            View terms
          </a>
        </p>
      </div>
      <button
        type="button"
        disabled={state === 'loading'}
        onClick={copy}
        className="vg-focus vg-button inline-flex items-center gap-2 border-foreground bg-foreground px-5 py-3 text-sm font-bold text-background"
      >
        {state === 'copied' ? <Check size={16} /> : <Copy size={16} />}
        <span aria-live="polite">
          {state === 'loading'
            ? 'Getting link…'
            : state === 'copied'
              ? 'Link copied'
              : 'Copy invite link'}
        </span>
      </button>
      {state === 'manual' && (
        <p className="basis-full select-all break-all text-sm" role="status">
          Copy your link manually: {url}
        </p>
      )}
      {state === 'error' && (
        <p role="alert" className="basis-full text-sm">
          Your link is unavailable.{' '}
          <a href="/refer" className="underline">
            Open referrals
          </a>
        </p>
      )}
    </section>
  );
}

export function DashboardGuide({ uid }: { uid: string }) {
  return (
    <>
      <section
        className="mt-16 scroll-mt-32 border-t border-foreground/25 pt-12 sm:mt-24 sm:pt-16"
        id="how-it-works"
        aria-labelledby="dashboard-guide"
      >
        <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-primary">
          <span className="h-px w-8 bg-primary" />
          How it works
        </p>
        <h2
          className="mt-4 font-sans text-[28px] font-extrabold leading-tight tracking-normal sm:text-[34px]"
          id="dashboard-guide"
        >
          From first scan to fix
        </h2>
        <ol className="mt-10 grid gap-10 md:grid-cols-3">
          {guide.map(([label, detail, href], i) => (
            <li key={label}>
              <span className="font-mono text-xs tracking-widest text-muted-foreground">0{i + 1}</span>
              <h3 className="mt-3 font-sans text-lg font-extrabold leading-snug tracking-normal">
                <a
                  className="vg-focus inline-flex items-center gap-3 hover:underline hover:underline-offset-4"
                  href={href}
                >
                  {label}
                  <ArrowRight size={16} />
                </a>
              </h3>
              <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">{detail}</p>
            </li>
          ))}
        </ol>
      </section>
      <Invite uid={uid} />
    </>
  );
}

const columns = (onHome: boolean) => [
  {
    title: 'Product',
    links: [
      ['Scanner', '/scan-public'],
      ['PR Review', onHome ? '#connected-tools' : '/github-protection'],
      ['Foxy MCP', '/foxy'],
      ['SUE Audit', '/audit'],
    ],
  },
  {
    title: 'Resources',
    links: [
      ['How it works', onHome ? '#how-it-works' : '/#how-it-works'],
      ['Foxy setup', '/foxy#install'],
      ['Verification demo', '/foxy#verification-replay'],
    ],
  },
  {
    title: 'Account',
    links: [
      ['Settings', '/settings'],
      ['Pricing', '/pricing'],
      ['Refer & earn', '/refer'],
      ['Contact', '/contact'],
    ],
  },
  {
    title: 'Trust',
    links: [
      ['Security', '/security-disclosure'],
      ['Privacy', '/privacy'],
      ['Terms', '/terms'],
      ['Accessibility', '/accessibility'],
    ],
  },
];

export function DashboardFooter({ onHome = true, description }: { onHome?: boolean; description?: React.ReactNode }) {
  return (
    <footer className="border-t-[5px] border-primary bg-[#191614] text-[#faf7ef]">
      <div className="mx-auto max-w-[1040px] px-5 pb-10 pt-14 sm:px-8 sm:pt-20">
        <div className="vg-display text-[clamp(46px,7vw,76px)] leading-[1.05]">
          Build fast. <span className="inline-block text-[#f4c842]">Ship secure.</span>
        </div>
        <div className="mt-12 grid gap-10 border-y border-white/20 py-12 lg:grid-cols-[1fr_3fr]">
          <div>
            <a href="/" className="vg-focus inline-flex items-center gap-3 text-lg font-extrabold">
              <span
                aria-hidden="true"
                className="grid size-7 place-items-center border border-[#f4c842]"
              >
                <span className="grid size-3 place-items-center border border-[#f4c842]">
                  <span className="size-1 bg-[#f4c842]" />
                </span>
              </span>
              VibeSane
            </a>
            <p className="mt-5 max-w-xs text-sm leading-6 text-[#c8c0b8]">
              {description ?? 'Security checks for your code, pull requests and live website.'}
            </p>
          </div>
          <nav
            aria-label="Dashboard footer"
            className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4"
          >
            {columns(onHome).map(({ title, links }) => (
              <div key={title}>
                <h2 className="mb-4 font-mono text-[11px] uppercase tracking-[0.16em] text-[#f4c842]">
                  {title}
                </h2>
                <ul>
                  {links.map(([label, href]) => (
                    <li key={href}>
                      <a
                        className="vg-focus inline-block py-2 text-sm text-[#ece8df] hover:text-[#f4c842] hover:underline"
                        href={href}
                      >
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-7 flex flex-wrap items-center justify-between gap-5 text-xs text-[#ccc6bf]">
          <p>
            © {new Date().getFullYear()} VibeSane. Automated checks don’t replace a full security audit.
          </p>
          <a
            href="#top"
            className="vg-focus inline-flex items-center gap-2 py-2 font-bold text-white hover:text-[#f4c842]"
          >
            Back to top <ArrowUp size={14} />
          </a>
        </div>
      </div>
    </footer>
  );
}
