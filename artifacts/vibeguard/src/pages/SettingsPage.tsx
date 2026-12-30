import { devicesEnabled,FlowCards } from "@/components/FlowCards";
import { apiUrl } from '@/lib/api';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronRight,
  CircleUserRound,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Github,
  LogOut,
  Monitor,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { HomeLayout } from '@/components/HomeLayout';
import { useAuth } from '@/contexts/AuthContext';

const ADMIN_EMAIL = 'nightowlclub72@gmail.com';

type Theme = 'system' | 'light' | 'dark';

type ToggleProps = { checked: boolean; onChange: (value: boolean) => void; label: string };
function isPairing() {
  return (
    window.location.hash === '#foxy-account' ||
    new URLSearchParams(window.location.search).get('destination') === 'foxy'
  );
}

function FoxyAccount({ accessToken }: { accessToken: string }) {
  useEffect(() => {
    if (isPairing()) {
      document.getElementById('foxy-account')?.scrollIntoView();
    }
  }, []);

  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [code, setCode] = useState('');
  const {user}=useAuth();
  const [revision,setRevision]=useState(0);
  async function approve() {
    if(!user||busy)return;
    setBusy(true);setMessage('');setKey('');
    try {
      const displayCode=code.trim().toLowerCase();
      if(devicesEnabled){
        const preview=await fetch(apiUrl('/api/foxy/devices/preview'),{
          method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),
          headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
          body:JSON.stringify({code:displayCode})
        });
        if(preview.ok){
          const data=await preview.json();
          if(data.account!==user.id)throw Error();
          if(!window.confirm('Connect your '+data.platform+' terminal to '+user.email+'? Confirm only if you started this login and the code is '+displayCode.toUpperCase()+'. This device may check and use your Foxy allowance for 30 days.'))return;
          const response=await fetch(apiUrl('/api/foxy/devices/confirm'),{
            method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
            headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
            body:JSON.stringify({code:displayCode,account:user.id,confirmed:true})
          });
          if(response.status!==204)throw Error();
          setCode('');setRevision(n=>n+1);setMessage('Approved. Check your terminal. Your device will appear after connection.');
          return;
        }
        if(preview.status!==410)throw Error();
      }
      if(!window.confirm('Connect only a terminal you started yourself. This replaces your previous Foxy key. Continue?'))return;
      const result = await fetch(apiUrl('/api/foxy/approve'), {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim().toLowerCase() }),
      });
      if (result.status !== 204) throw Error();
      setCode('');
      setMessage('Approved. Check your terminal for confirmation and restart your agent.');
    } catch {
      setMessage('Approval failed. Check the code or run foxy login again.');
    } finally {
      setBusy(false);
    }
  }
  async function changeKey(method: 'POST' | 'DELETE') {
    if (
      !window.confirm(
        method === 'POST'
          ? 'Create a new 30-day key and invalidate any previous key?'
          : 'Revoke the manual key everywhere? Paired devices have separate access.',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    setKey('');
    try {
      const response = await fetch(apiUrl('/api/foxy/key'), {
        method,
        redirect: 'error',
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + accessToken },
      });
      if (!response.ok) throw new Error();
      if (method === 'POST') {
        const data = await response.json();
        if (!/^fx_[a-f0-9]{64}$/.test(data.token)) throw new Error();
        setKey(data.token);
        setMessage(
          'Save this key now in your MCP host secret store as FOXY_ACCESS_TOKEN. Keep it out of project files.',
        );
      } else setMessage('Key revoked.');
    } catch {
      setMessage('Could not confirm the change. Check your connection and sign in again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div id="foxy-account" className="home-sheet mt-6 space-y-4 bg-[var(--lilac)] text-sm leading-6">
      <h3 className="font-sans text-lg font-extrabold">Foxy MCP account</h3>
      <p>
        Connected scans send a usage request to VibeSane. Source code stays local. Use the status tool to
        check your monthly allowance.
      </p>
      <label className="block font-bold" htmlFor="foxy-code">
        Code from your own <code>foxy login</code> terminal
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="foxy-code"
          className="min-w-0 flex-[1_1_170px] border-2 border-black bg-white p-3 font-mono text-base"
          autoComplete="off"
          maxLength={12}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="12 characters"
        />
        <button
          type="button"
          disabled={busy || !/^[a-f0-9]{12}$/i.test(code)}
          onClick={approve}
          className="min-h-11 bg-[#171916] px-4 font-bold text-white disabled:opacity-60"
        >
          Connect terminal
        </button>
      </div>
      <FlowCards token={accessToken} plan="" settings revision={revision}/>
      <p className="border-t border-black/20 pt-4">
        For manual setup, create a 30-day key. Rotating it replaces your existing key.
      </p>
      <div className="flex flex-wrap gap-4">
        <button
          type="button"
          disabled={busy}
          className="min-h-11 border-2 border-[#242522] bg-[#171916] px-3 text-sm font-bold text-white disabled:opacity-60"
          onClick={() => changeKey('POST')}
        >
          Create or rotate key
        </button>
        <button
          type="button"
          disabled={busy}
          className="min-h-11 border-2 border-[#94231b] px-3 text-sm font-bold text-[#94231b]"
          onClick={() => changeKey('DELETE')}
        >
          Revoke key
        </button>
      </div>
      <p role="status">{message}</p>
      {key && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            aria-label="Foxy access key"
            type="password"
            className="h-11 w-full min-w-0 border border-[#242522] bg-white px-2 text-[#171916]"
            autoComplete="off"
            readOnly
            value={key}
            onFocus={(event) => event.target.select()}
          />
          <button
            type="button"
            className="min-h-11 font-bold underline"
            onClick={() =>
              (navigator.clipboard?.writeText(key) ?? Promise.reject()).then(
                () => {
                  setKey('');
                  setMessage('Key copied.');
                },
                () => setMessage('Select the key and copy it manually.'),
              )
            }
          >
            Copy
          </button>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              setKey('');
              setMessage('');
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full border-2 transition ${checked ? 'border-[#e83a2f] bg-[#e83a2f]' : 'border-[#686a65] bg-[#dedbd2]'}`}
    >
      <span
        className={`absolute top-1 h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-[left] ${checked ? 'left-[23px]' : 'left-1'}`}
      />
    </button>
  );
}

function Section({
  icon: Icon,
  id,
  tone,
  title,
  children,
}: {
  icon: typeof ShieldCheck;
  id: string;
  tone: 'mint' | 'lemon' | 'lilac' | 'peach';
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id + '-heading'}
      className="settings-section grid items-start gap-6 md:grid-cols-[minmax(175px,1fr)_minmax(0,2.5fr)] md:gap-12"
    >
      <div className="flex items-center gap-4 md:block">
        <span className="home-icon" style={{ background: `var(--${tone})` }}>
          <Icon size={19} />
        </span>
        <h2
          id={id + '-heading'}
          className="font-sans text-2xl font-extrabold leading-tight tracking-normal md:mt-5"
        >
          {title}
        </h2>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function Row({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-6 first:pt-0 last:border-b-0 last:pb-0">
      <div className="min-w-0 flex-[1_1_230px]">
        <div className="text-base font-extrabold">{label}</div>
        {description && (
          <p className="mt-1.5 max-w-lg text-sm leading-6 text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </div>
  );
}

function StatusChip({ children, good = false }: { children: ReactNode; good?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-2 border-2 px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] ${good ? 'border-[#9bbd65] bg-[#edf4df] text-[#4d672d]' : 'border-[#242522]/15 bg-[#ebe8df] text-[#555850]'}`}
    >
      {good && <span className="h-2 w-2 rounded-full bg-[#8eae58]" />}
      {children}
    </span>
  );
}

export default function SettingsPage() {
  const { user, session, usage, authLoading, signOut, hasGithubToken } = useAuth();
  const [theme, setTheme] = useState<Theme>('system');
  const [securityAlerts, setSecurityAlerts] = useState(true);
  const [scanAlerts, setScanAlerts] = useState(true);
  const [productEmails, setProductEmails] = useState(false);
  const [signedOut, setSignedOut] = useState(false);

  const isAdmin = user?.email?.trim().toLowerCase() === ADMIN_EMAIL;
  const plan = isAdmin ? 'ADMIN' : usage?.plan === 'pro' ? 'PRO' : 'FREE';
  const displayName = user?.user_metadata?.full_name || user?.email || 'VibeSane user';
  const scans = isAdmin ? '∞' : usage ? String(Math.max(0, usage.scans_limit - usage.scans_used)) : '—';

  useEffect(() => {
    const stored = localStorage.getItem('vibesane-theme') as Theme | null;
    const next = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
    setTheme(next);
    const dark =
      next === 'dark' ||
      (next === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  }, []);

  const changeTheme = (next: Theme) => {
    setTheme(next);
    localStorage.setItem('vibesane-theme', next);
    const dark =
      next === 'dark' ||
      (next === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  };

  const handleSignOut = async () => {
    setSignedOut(true);
    await signOut();
    window.location.assign('/');
  };

  if (authLoading)
    return (
      <main role="status" className="p-8">
        Loading settings…
      </main>
    );

  if (!user) {
    return (
      <HomeLayout>
        <div className="home-wrap home-body">
          <p className="home-label">Settings</p>
          <h1 className="home-heading">Sign in to settings</h1>
          <p className="mt-4 max-w-xl leading-7 text-muted-foreground">
            Manage your account, security, billing and data.
          </p>
          <Link
            href={isPairing() ? '/auth?mode=signin&destination=foxy' : '/auth?mode=signin'}
            className="home-button primary mt-8"
          >
            Sign in <ChevronRight size={16} />
          </Link>
        </div>
      </HomeLayout>
    );
  }

  return (
    <HomeLayout>
      <div className="home-wrap home-body">
        <header className="grid items-center gap-9 md:grid-cols-[1fr_320px]">
          <div>
            <p className="home-label">Your workspace</p>
            <h1 className="home-heading">Settings</h1>
            <p className="mt-4 max-w-md text-base leading-7 text-muted-foreground">
              Manage your account, connected tools and preferences.
            </p>
          </div>
          <div className="min-w-0 border-2 border-[#211a17] bg-[#211a17] p-6 text-[#faf8f2] shadow-[5px_5px_0_#e43d2c]">
            <div className="flex items-center justify-between gap-4 font-mono text-[11px] uppercase tracking-widest">
              <span>{plan} plan</span>
              <CreditCard size={18} className="text-[#f4c842]" />
            </div>
            <div className="mt-4 flex flex-wrap items-baseline gap-3">
              <strong className="text-[42px] leading-tight">{scans}</strong>
              <span className="text-sm">scans remaining</span>
            </div>
            <a
              href="#billing"
              className="mt-4 inline-block border-t border-white/25 pt-3 text-sm font-bold underline underline-offset-4"
            >
              Plan &amp; billing
            </a>
          </div>
        </header>

        <nav
          aria-label="Settings sections"
          className="settings-tabs mt-12 flex flex-wrap gap-3 text-sm font-bold"
        >
          <a href="#account" className="py-2 hover:underline">
            Account
          </a>
          {import.meta.env.VITE_FOXY_ACCOUNT_ENABLED === 'true' && session?.access_token && (
            <a href="#foxy-account" className="py-2 hover:underline">
              Foxy MCP
            </a>
          )}
          <a href="#billing" className="py-2 hover:underline">
            Billing
          </a>
          <a href="#security" className="py-2 hover:underline">
            Security
          </a>
          <a href="#notifications" className="py-2 hover:underline">
            Notifications
          </a>
          <a href="#data" className="py-2 hover:underline">
            Data
          </a>
          <a href="#appearance" className="py-2 hover:underline">
            Appearance
          </a>
        </nav>
        <div className="mt-12 grid gap-[var(--section-gap)]">
          <Section icon={CircleUserRound} id="account" tone="mint" title="Account">
            <Row label="Profile" description="Your display name and account email.">
              <div className="min-w-0 max-w-full sm:text-right">
                <div className="text-sm font-extrabold">{displayName}</div>
                <div className="mt-1 max-w-full break-all font-mono text-xs text-muted-foreground">
                  {user.email}
                </div>
              </div>
            </Row>
            {import.meta.env.VITE_FOXY_ACCOUNT_ENABLED === 'true' && session?.access_token && (
              <FoxyAccount key={session.user.id} accessToken={session.access_token} />
            )}
            <Row
              label="Password & sign-in"
              description="Manage authentication and active sign-in sessions."
            >
              <StatusChip>Authentication</StatusChip>
            </Row>
            <Row
              label="Connected GitHub"
              description={
                hasGithubToken
                  ? 'GitHub access is connected for repository workflows.'
                  : 'No GitHub connection is currently active.'
              }
            >
              <StatusChip good={Boolean(hasGithubToken)}>
                <Github size={13} />
                {hasGithubToken ? 'Connected' : 'Not connected'}
              </StatusChip>
            </Row>
            <Row label="Log out" description="End the current VibeSane session on this device.">
              <button
                disabled={signedOut}
                onClick={handleSignOut}
                className="flex items-center gap-2 border-2 border-[#242522] bg-[#242522] px-4 py-2 text-xs font-bold text-white shadow-[3px_3px_0_#e83a2f]"
              >
                <LogOut size={13} />
                {signedOut ? 'Signing out…' : 'Log out'}
              </button>
            </Row>
          </Section>

          <Section icon={CreditCard} id="billing" tone="lemon" title="Plan & billing">
            <Row
              label="Current plan"
              description={
                isAdmin
                  ? 'Administrative account with unlimited scan access.'
                  : plan === 'PRO'
                    ? 'Your Pro plan is active.'
                    : 'Free plan with the current starter allowance.'
              }
            >
              <StatusChip good={plan !== 'FREE'}>{plan}</StatusChip>
            </Row>
            <Row label="Scan allowance" description="Available repository scans this month.">
              <span className="font-mono text-[24px] font-extrabold">
                {scans}
                <span className="ml-1 text-[10px] font-normal text-muted-foreground">remaining</span>
              </span>
            </Row>
            <Row label="Subscription management" description="Manage your plan and payment details.">
              <Link href="/pricing" className="home-button primary">
                Open billing <ExternalLink size={12} />
              </Link>
            </Row>
          </Section>

          <Section icon={ShieldCheck} id="security" tone="peach" title="Security">
            <Row
              label="Security alerts"
              description="Preview alerts for critical or high-severity changes. This switch resets on reload."
            >
              <Toggle checked={securityAlerts} onChange={setSecurityAlerts} label="Security alerts" />
            </Row>
            <Row
              label="GitHub connection"
              description="Repository access is handled through your connected GitHub identity."
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                {hasGithubToken ? 'Connected' : 'Not connected'}
              </span>
            </Row>
            <Row
              label="Two-factor authentication"
              description="An additional authentication layer can be enabled when supported."
            >
              <StatusChip>Coming soon</StatusChip>
            </Row>
            <Row label="Active sessions" description="Review and revoke sessions across your devices.">
              <StatusChip>Coming soon</StatusChip>
            </Row>
          </Section>

          <Section icon={Bell} id="notifications" tone="lilac" title="Notifications">
            <p className="bg-[var(--lilac)] p-4 text-sm leading-6 text-[#211a17]">
              Preview only. Switches reset on reload and do not change email delivery.
            </p>
            <Row label="Scan results" description="Notify me when a scan completes or fails.">
              <Toggle checked={scanAlerts} onChange={setScanAlerts} label="Scan result notifications" />
            </Row>
            <Row
              label="Security findings"
              description="Critical and high-severity security events are the priority."
            >
              <Toggle
                checked={securityAlerts}
                onChange={setSecurityAlerts}
                label="Security finding notifications"
              />
            </Row>
            <Row
              label="Product updates"
              description="New features, product changes and important VibeSane announcements."
            >
              <Toggle
                checked={productEmails}
                onChange={setProductEmails}
                label="Product update emails"
              />
            </Row>
            <Row label="Marketing emails" description="Optional promotional messages. Off by default.">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Off by default
              </span>
            </Row>
          </Section>

          <Section icon={Database} id="data" tone="mint" title="Scan & repository data">
            <Row
              label="Protected repositories"
              description="Manage protected repositories and their monitoring state."
            >
              <Link href="/" className="home-button">
                Open dashboard <ChevronRight size={13} />
              </Link>
            </Row>
            <Row
              label="Public scan results"
              description="One-time public scans are temporary and are not added to protected repository history."
            >
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#4d672d] dark:text-[#bfd798]">
                <Check size={12} />
                Temporary
              </span>
            </Row>
            <Row
              label="Export my data"
              description="Request an export of personal and account data associated with VibeSane."
            >
              <button
                onClick={() =>
                  window.alert(
                    'Self-service export is unavailable. Contact support to request your data.',
                  )
                }
                className="home-button"
              >
                <Download size={13} />
                Export info
              </button>
            </Row>
          </Section>

          <Section icon={Palette} id="appearance" tone="lemon" title="Appearance">
            <Row label="Theme" description="Choose how VibeSane looks on this device.">
              <div className="grid grid-cols-3 overflow-hidden rounded-sm border-2 border-[#242522] bg-[#ebe8df]">
                <button
                  aria-pressed={theme === 'system'}
                  onClick={() => changeTheme('system')}
                  className={`flex items-center justify-center gap-1.5 px-1 py-3 text-[11px] sm:px-3 font-bold ${theme === 'system' ? 'bg-[#242522] text-white' : 'text-[#555850]'}`}
                >
                  <Monitor size={12} />
                  System
                </button>
                <button
                  aria-pressed={theme === 'light'}
                  onClick={() => changeTheme('light')}
                  className={`flex items-center justify-center gap-1.5 border-l-2 border-[#242522] px-1 py-3 text-[11px] sm:px-3 font-bold ${theme === 'light' ? 'bg-[#242522] text-white' : 'text-[#555850]'}`}
                >
                  <Sun size={12} />
                  Light
                </button>
                <button
                  aria-pressed={theme === 'dark'}
                  onClick={() => changeTheme('dark')}
                  className={`flex items-center justify-center gap-1.5 border-l-2 border-[#242522] px-1 py-3 text-[11px] sm:px-3 font-bold ${theme === 'dark' ? 'bg-[#242522] text-white' : 'text-[#555850]'}`}
                >
                  <Moon size={12} />
                  Dark
                </button>
              </div>
            </Row>
            <Row label="Interface language" description="Language used for menus and controls.">
              <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                English
              </span>
            </Row>
          </Section>
        </div>

        <section className="mt-[var(--section-gap)] border-2 border-[#96342b] bg-[#fbefec] shadow-[4px_4px_0_#7d211c]">
          <div className="flex items-start gap-4 border-b-2 border-[#b52b23]/15 px-5 py-5 sm:px-7">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#b52b23]/40 bg-[#e83a2f]/10 text-[#b52b23]">
              <AlertTriangle size={18} />
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#b52b23]">
                Irreversible
              </div>
              <h2 className="mt-1 font-sans text-2xl font-extrabold leading-tight tracking-normal text-[#7d211c]">
                Danger zone
              </h2>
            </div>
          </div>
          <div className="px-5 py-6 sm:px-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div>
                <div className="text-[13px] font-extrabold text-[#7d211c]">Delete account</div>
                <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[#5f4d49]">
                  Contact support to verify your identity and request account deletion.
                </p>
              </div>
              <button
                onClick={() =>
                  window.alert(
                    'Account deletion is not enabled yet. Contact support for a verified deletion request.',
                  )
                }
                className="shrink-0 border-2 border-[#b52b23] bg-[#fff8f6] px-4 py-2 text-xs font-bold text-[#8d211b] shadow-[3px_3px_0_#7d211c]"
              >
                Deletion info
              </button>
            </div>
          </div>
        </section>
      </div>
    </HomeLayout>
  );
}
