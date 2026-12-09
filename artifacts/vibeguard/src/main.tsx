import { createRoot } from 'react-dom/client';

import App from './App';
import PublicScanPage from './pages/PublicScanPage';
import { AuthProvider } from './contexts/AuthContext';

import './index.css';

// Keep the dedicated public-scan route at the entry point as a hard fallback.
// This prevents the legacy Wouter router in AppOriginal from ever turning
// /scan-public into its 404 page, including after repeated mobile scans.
if (import.meta.env.VITE_SENTRY_DSN) {
  void import('@sentry/react').then(({ init }) => init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    beforeBreadcrumb: () => null,
    beforeSend(event) {
      // Keep auth callbacks, repository names and scan contents out of telemetry.
      return {
        type: event.type, event_id: event.event_id, timestamp: event.timestamp, level: event.level,
        platform: 'javascript', message: 'Unhandled frontend error',
        exception: { values: event.exception?.values?.map(error => ({
          type: 'ApplicationError', value: 'Frontend exception',
          stacktrace: { frames: error.stacktrace?.frames?.flatMap(frame => {
            try {
              const url = new URL(frame.filename ?? '', location.origin);
              if (url.origin === location.origin && /^\/assets\/[\w.-]+\.js$/.test(url.pathname)) {
                return [{ filename: url.pathname, lineno: frame.lineno, colno: frame.colno }];
              }
            } catch { /* Ignore malformed frame URLs. */ }
            return [];
          }) },
        })) },
      };
    },
  })).catch(() => {});
}

const themePreference = window.matchMedia('(prefers-color-scheme: dark)');
function applyInitialTheme() {
  let preference = 'system';
  try { preference = localStorage.getItem('vibesane-theme') ?? 'system'; } catch { /* optional storage */ }
  document.documentElement.classList.toggle('dark', preference === 'dark' || (preference === 'system' && themePreference.matches));
}
applyInitialTheme();
themePreference.addEventListener('change', applyInitialTheme);
const path = window.location.pathname.replace(/\/$/, '') || '/';
const root = createRoot(document.getElementById('root')!);

if (path === '/scan-public') {
  root.render(
    <AuthProvider>
      <PublicScanPage />
    </AuthProvider>,
  );
} else {
  root.render(<App />);
}
