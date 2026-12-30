import { Check, ShieldCheck, Zap, ArrowRight, Terminal } from 'lucide-react';
import { Link } from 'wouter';
import type { ReactNode } from 'react';
import { HomeLayout } from '@/components/HomeLayout';
import { useAuth } from '@/contexts/AuthContext';

const FREE_FEATURES = [
  '1 complete security scan / month',
  '1 protected repository',
  'Supabase RLS gap detection',
  'Unauthenticated write detection',
  'Client-side service_role key check',
  'SECURITY DEFINER RPC detection',
  'Committed .env file detection',
  'Plain-English findings report',
  'Copy report as text',
];

const PRO_FEATURES = [
  'Everything in Free',
  '10 complete scans / month',
  'Protect up to 5 repositories simultaneously',
  'Priority scanning queue',
  'Scan history & comparison',
  'Team sharing',
  'Webhook notifications',
  'CSV / JSON export',
  'Priority support',
];

const ADMIN_EMAIL = 'nightowlclub72@gmail.com';

export default function PricingPage() {
  const { user, usage, usageLoading } = useAuth();
  const isPro = user?.email?.trim().toLowerCase() === ADMIN_EMAIL || usage?.plan === 'pro';

  return (
    <HomeLayout>
      <div className="home-wrap home-body">
        <header>
          <p className="home-label">Pricing</p>
          <h1 className="home-heading">Choose your plan</h1>
          <p className="mt-4 text-base leading-7 text-muted-foreground">
            Start with one repository. Upgrade when you need more scans and pull request reviews.
          </p>
        </header>
        <div className="mt-12 grid gap-[var(--card-gap)] min-[900px]:grid-cols-3">
          <Plan
            icon={ShieldCheck}
            title="Free"
            tone="mint"
            price="$0"
            period="forever"
            description="One complete scan a month for one protected repository."
            badge={user && usage && !usageLoading && !isPro ? 'Current plan' : undefined}
          >
            {isPro ? (
              <a href="#details" className="home-button">
                Compare features <ArrowRight size={16} />
              </a>
            ) : (
              <Link href={user ? '/' : '/auth?mode=signup'} className="home-button">
                {user ? 'Open dashboard' : 'Get started free'} <ArrowRight size={16} />
              </Link>
            )}
          </Plan>
          <Plan
            icon={Zap}
            title="Pro"
            tone="lemon"
            price="$12.00"
            period="month"
            badge={usageLoading ? undefined : isPro ? 'Pro active' : 'Recommended'}
            description="10 scans a month across up to 5 repositories, plus PR reviews, SUE reviews and standard Foxy access."
          >
            {usageLoading ? (
              <span role="status" className="py-3 text-sm">
                Checking your plan…
              </span>
            ) : isPro ? (
              <Link href="/" className="home-button">
                Open security dashboard <ArrowRight size={16} />
              </Link>
            ) : (
              <a href="/checkout" className="home-button primary">
                Get Pro <ArrowRight size={16} />
              </a>
            )}
          </Plan>
          <Plan
            icon={Terminal}
            title="Foxy Pro"
            tone="lilac"
            price="$24"
            period="month"
            badge="Planned"
            description="More Foxy reviews and shared remediation history for teams. Pilot enrollment opens later."
          >
            <Link href="/foxy" className="home-button">
              Explore Foxy <ArrowRight size={16} />
            </Link>
          </Plan>
        </div>
        <section id="details" className="mt-[var(--section-gap)] border-t border-border pt-12">
          <p className="home-label">Plan details</p>
          <h2 className="home-heading">What’s included</h2>
          <div className="mt-10 grid gap-12 sm:grid-cols-2">
            <FeatureList title="Free" features={FREE_FEATURES} />
            <FeatureList title="Pro" features={PRO_FEATURES} />
          </div>
        </section>
      </div>
    </HomeLayout>
  );
}

function Plan({
  icon: Icon,
  title,
  tone,
  price,
  period,
  badge,
  description,
  children,
}: {
  icon: typeof ShieldCheck;
  title: string;
  tone: 'mint' | 'lemon' | 'lilac';
  price: string;
  period: string;
  badge?: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="home-sheet flex flex-col" style={{ background: `var(--${tone})` }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="home-icon">
          <Icon size={20} />
        </span>
        {badge && (
          <span className="border border-current px-2 py-1 font-mono text-[10px] uppercase tracking-widest">
            {badge}
          </span>
        )}
      </div>
      <h2 className="mt-7 font-sans text-2xl font-extrabold leading-tight tracking-normal">{title}</h2>
      <p className="mt-3 flex flex-wrap items-baseline gap-2">
        <span className="text-[42px] font-extrabold leading-tight">{price}</span>
        <span className="text-sm">/ {period}</span>
      </p>
      <p className="mb-8 mt-4 max-w-prose text-sm leading-6">{description}</p>
      <div className="mt-auto grid">{children}</div>
    </section>
  );
}

function FeatureList({ title, features }: { title: string; features: string[] }) {
  return (
    <div>
      <h3 className="mb-4 font-sans text-2xl font-extrabold leading-tight tracking-normal">{title}</h3>
      <ul className="divide-y divide-border border-y border-border">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-3 py-4 text-sm leading-6">
            <Check size={17} className="mt-1 shrink-0 text-[#546d38] dark:text-[#bcd59d]" />
            {feature}
          </li>
        ))}
      </ul>
    </div>
  );
}
