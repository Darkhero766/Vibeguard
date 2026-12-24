import { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'wouter';
import OriginalApp from './AppOriginal';
import AffiliatePage from './pages/AffiliatePage';
import AffiliateWelcomePopup from './components/AffiliateWelcomePopup';
import SEOPage from './pages/SEOPage';
import CheckoutPage from './pages/CheckoutPage';
import PublicScanPage from './pages/PublicScanPage';
import AdminPage from './pages/AdminPage';
import SettingsPage from './pages/SettingsPage';
import TermsPage from './pages/TermsPage';
import AuditPage from './pages/AuditPage';
import AuditReportPage from './pages/AuditReportPage';
import ContactPage from './pages/ContactPage';
import SecurityDisclosurePage from './pages/SecurityDisclosurePage';
import AccessibilityPage from './pages/AccessibilityPage';
import FoxyPage from './pages/FoxyPage';
import { AuthProvider } from './contexts/AuthContext';
import { supabase } from './lib/supabase';

const Workspace = lazy(() => import('./workspace/Workspace'));
const REFERRAL_STORAGE_KEY = 'vs_referral_code';
const SEO_PATHS = new Set(['/github-security-scanner','/github-protection','/vibe-coding-security','/supabase-security','/nextjs-security']);

function BrandMigration() {
  useEffect(() => {
    const replaceBrand = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) nodes.push(node as Text);
      for (const text of nodes) if (text.nodeValue?.includes('VibeGuard') && !text.parentElement?.closest('[data-preserve-text]')) text.nodeValue = text.nodeValue.replaceAll('VibeGuard', 'VibeSane');
      if (document.title.includes('VibeGuard')) document.title = document.title.replaceAll('VibeGuard', 'VibeSane');
    };
    replaceBrand();
    const observer = new MutationObserver(replaceBrand);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  return null;
}

function ReferralAttribution() {
  useEffect(() => {
    const claim = async () => {
      const code = localStorage.getItem(REFERRAL_STORAGE_KEY);
      if (!code) return;
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return;
      const { error } = await supabase.rpc('claim_affiliate_referral', { p_code: code });
      if (!error) localStorage.removeItem(REFERRAL_STORAGE_KEY);
    };
    void claim();
  }, []);
  return null;
}

function PublicScanFlowBridge() {
  useEffect(() => {
    const onSubmit = (event: Event) => {
      const target = event.target as HTMLFormElement | null;
      if (!target || !(target instanceof HTMLFormElement)) return;
      const input = target.querySelector<HTMLInputElement>('#repo-url');
      if (!input) return;
      const repoUrl = input.value.trim().replace(/\/$/, '');
      if (!/^https:\/\/github\.com\/[-A-Za-z0-9_.]+\/[-A-Za-z0-9_.]+$/.test(repoUrl)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.assign(`/scan-public?repo=${encodeURIComponent(repoUrl)}`);
    };
    document.addEventListener('submit', onSubmit, true);
    return () => document.removeEventListener('submit', onSubmit, true);
  }, []);
  return null;
}

export default function App() {
  const [location] = useLocation();
  const rawPath = location.replace(/\/$/, '') || '/';
  const path = rawPath === '/dashboard' ? '/' : rawPath;

  // Settings has its own appearance controls and may temporarily add the
  // global `dark` class. The main VibeSane dashboard uses its fixed visual
  // system, so restore the dashboard appearance before the browser paints it.
  // This prevents the one-frame low-contrast/glitched dashboard seen after
  // Settings → VibeSane navigation on mobile.
  useLayoutEffect(() => {
    if (path === '/foxy') {
      const preference = window.matchMedia('(prefers-color-scheme: dark)');
      const apply = () => {
        let theme = 'system';
        try { theme = localStorage.getItem('vibesane-theme') ?? 'system'; } catch { /* Storage can be disabled. */ }
        document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && preference.matches));
      };
      apply();
      preference.addEventListener('change', apply);
      return () => preference.removeEventListener('change', apply);
    }
    if (path !== '/settings') {
      document.documentElement.classList.remove('dark');
    }
    return undefined;
  }, [path]);

  if (rawPath === '/dashboard') window.history.replaceState(null, '', `/?${window.location.search.replace(/^\?/, '') || 'upgraded=true'}`);
  const isAffiliatePage = path === '/refer';
  const isCheckoutPage = path === '/checkout';
  const isPublicScanPage = path === '/scan-public';
  const isAdminPage = path === '/admin';
  const isSettingsPage = path === '/settings';
  const isTermsPage = path === '/terms';
  const isAuditPage = path === '/audit';
  const isAuditReportPage = path === '/audit/report';
  const isContactPage = path === '/contact';
  const isSecurityDisclosurePage = path === '/security-disclosure';
  const isAccessibilityPage = path === '/accessibility';
  const isFoxyPage = path === '/foxy';

  if (path === '/workspace' || path.startsWith('/workspace/')) return <AuthProvider><Suspense fallback={<p role="status">Opening workspace…</p>}><Workspace path={path} /></Suspense></AuthProvider>;
  if (isAdminPage) return <><BrandMigration /><AuthProvider><AdminPage /></AuthProvider></>;
  if (isCheckoutPage) return <><BrandMigration /><AuthProvider><CheckoutPage /></AuthProvider></>;
  if (isPublicScanPage) return <><BrandMigration /><AuthProvider><PublicScanPage /></AuthProvider></>;
  if (isAffiliatePage) return <><BrandMigration /><ReferralAttribution /><AuthProvider><AffiliatePage /></AuthProvider></>;
  if (isSettingsPage) return <><BrandMigration /><AuthProvider><SettingsPage /></AuthProvider></>;
  if (isTermsPage) return <><BrandMigration /><AuthProvider><TermsPage /></AuthProvider></>;
  if (isContactPage) return <><BrandMigration /><AuthProvider><ContactPage /></AuthProvider></>;
  if (isSecurityDisclosurePage) return <><BrandMigration /><AuthProvider><SecurityDisclosurePage /></AuthProvider></>;
  if (isAccessibilityPage) return <><BrandMigration /><AuthProvider><AccessibilityPage /></AuthProvider></>;
  if (isFoxyPage) return <><BrandMigration /><AuthProvider><FoxyPage /></AuthProvider></>;
  if (isAuditReportPage) return <><BrandMigration /><AuthProvider><AuditReportPage /></AuthProvider></>;
  if (isAuditPage) return <><BrandMigration /><AuthProvider><AuditPage /></AuthProvider></>;
  if (SEO_PATHS.has(path)) return <AuthProvider><SEOPage path={path} /></AuthProvider>;
  return <><BrandMigration /><ReferralAttribution /><PublicScanFlowBridge /><OriginalApp /><AffiliateWelcomePopup /></>;
}
