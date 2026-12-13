import { useEffect, useRef, useState } from 'react';

type Action = 'login' | 'signup';
type WidgetOptions = {
  sitekey: string;
  action: Action;
  appearance: 'interaction-only';
  theme: 'auto';
  'response-field': false;
  callback: (token: string) => void;
  'error-callback': () => void;
  'expired-callback': () => void;
  'timeout-callback': () => void;
  'unsupported-callback': () => void;
};
type TurnstileApi = {
  render: (element: HTMLElement, options: WidgetOptions) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const api = () => (window as Window & { turnstile?: TurnstileApi }).turnstile;
let pending: Promise<TurnstileApi> | undefined;

// One official script per document, including React Strict Mode remounts.
function loadTurnstile(): Promise<TurnstileApi> {
  const existing = api();
  if (existing) return Promise.resolve(existing);
  if (pending) return pending;
  pending = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    let finished = false;
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
      const instance = api();
      if (!error && instance) resolve(instance);
      else {
        script.remove();
        reject(error ?? new Error('Verification unavailable'));
      }
    };
    const timeout = window.setTimeout(() => finish(new Error('Verification timed out')), 15000);
    script.onload = () => finish();
    script.onerror = () => finish(new Error('Verification unavailable'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}

export function useAuthTurnstile(sitekey: string, action: Action) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const token = useRef<{ value: string; action: Action } | null>(null);
  const [readyAction, setReadyAction] = useState<Action | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    token.current = null;
    setReadyAction(null);
    setFailed(false);
    if (!sitekey) return;
    let active = true;
    const invalidate = () => {
      if (!active) return;
      token.current = null;
      setReadyAction(null);
    };
    const fail = () => {
      if (!active) return;
      invalidate();
      setFailed(true);
    };
    void loadTurnstile().then((instance) => {
      if (!active || !containerRef.current) return;
      const id = instance.render(containerRef.current, {
        sitekey, action, appearance: 'interaction-only', theme: 'auto', 'response-field': false,
        callback: (value) => {
          if (!active) return;
          if (!value || value.length > 2048) { fail(); return; }
          token.current = { value, action };
          setReadyAction(action);
          setFailed(false);
        },
        'error-callback': fail,
        'expired-callback': invalidate,
        'timeout-callback': fail,
        'unsupported-callback': fail,
      });
      widget.current = { api: instance, id };
    }).catch(fail);
    return () => {
      active = false;
      token.current = null;
      const current = widget.current;
      widget.current = null;
      if (current) current.api.remove(current.id);
    };
  }, [sitekey, action, attempt]);

  const takeToken = () => {
    const current = token.current;
    token.current = null;
    setReadyAction(null);
    return current?.action === action ? current.value : undefined;
  };
  const reset = () => {
    token.current = null;
    setReadyAction(null);
    if (widget.current) {
      try { widget.current.api.reset(widget.current.id); }
      catch { setFailed(true); }
    }
  };
  const retry = () => {
    token.current = null;
    setReadyAction(null);
    setFailed(false);
    setAttempt((value) => value + 1);
  };
  return { containerRef, ready: readyAction === action, failed, takeToken, reset, retry };
}
