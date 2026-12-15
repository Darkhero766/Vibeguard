import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowRight, ChevronDown, Copy, RefreshCw } from 'lucide-react';
import { useFoxyUsage } from '@/hooks/useFoxyUsage';
import { parseReview, reviewInstruction, type Review } from '@/lib/foxyReview';

function ReviewDetails({ review }: { review: Review }) {
  if (review === 'unknown') return <>
    <h2>Recheck incomplete</h2>
    <p>Ask your agent to check coverage and recheck the latest edit before closing the task.</p>
  </>;
  const { removed, remaining, added } = review;
  const open = remaining + added;
  return <>
    <h2>{open ? `${open} finding${open === 1 ? '' : 's'} to review`
      : removed ? 'No findings left in scope' : 'No patterns detected'}</h2>
    <dl>
      {[['Removed', removed], ['Remaining', remaining], ['New', added]].map(([label, count]) =>
        <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>
    <details>
      <summary>What changed <ChevronDown size={16} /></summary>
      <p>Static findings went from {removed + remaining} to {open}. {removed > 0
        ? 'Removed patterns disappeared from the checked files.'
        : 'No earlier pattern disappeared.'}</p>
      <p>{open ? 'Review the open findings with your agent and recheck after editing.'
        : 'Run project tests to confirm the behavior.'} This summary covers static checks only.</p>
    </details>
  </>;
}

function savedReview(key: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof value?.counts !== 'string' || !Number.isSafeInteger(value.time)
      || value.time > Date.now() || value.time < 0) return null;
    const review = parseReview(value.counts);
    return review ? { review, time: Number(value.time) } : null;
  } catch { return null; }
}

export function FoxyActivity({ token, owner, incoming, dismiss }: {
  token: string; owner: string; incoming: string | null; dismiss: () => void;
}) {
  const { usage, error, refresh } = useFoxyUsage(token, true);
  const key = 'foxy.review.v1.' + owner;
  const [saved, setSaved] = useState(() => owner ? savedReview(key) : null);
  const [pasted, setPasted] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [manualCopy, setManualCopy] = useState(false);
  const importPanel = useRef<HTMLDetailsElement>(null);
  const [invalid, setInvalid] = useState(false);
  const preview = pasted ?? incoming;
  const active = Boolean(token && usage?.active);
  const [observed, setObserved] = useState<{ used: number; increase: number; time: Date } | null>(null);
  useEffect(() => {
    if (!usage?.active) {
      setObserved(null);
      return;
    }
    const now = new Date();
    setObserved(previous => {
      if (previous?.used === usage.used) return previous;
      const increase = previous ? Math.max(0, usage.used - previous.used) : 0;
      return { used: usage.used, increase, time: now };
    });
  }, [usage]);
  const review = preview !== null ? parseReview(preview) : active ? saved?.review : null;

  useEffect(() => {
    if (incoming !== null || location.hash === '#activity') {
      document.getElementById('activity')?.scrollIntoView({ block: 'center' });
    }
  }, [incoming]);

  function remember() {
    if (!active || !review || preview === null) return;
    const time = Date.now();
    const counts = review === 'unknown' ? 'unknown' : [review.removed, review.remaining, review.added].join('.');
    try {
      localStorage.setItem(key, JSON.stringify({ counts, time }));
      setSaved({ review, time });
      setPasted(null);
      dismiss();
      setNotice('Saved on this device.');
    } catch { setNotice('This browser blocked saving. Your preview is still open.'); }
  }

  function clear() {
    setNotice('');
    if (preview !== null) {
      setPasted(null);
      dismiss();
      return;
    }
    try {
      localStorage.removeItem(key);
      setSaved(null);
    } catch { setNotice('Could not clear browser storage.'); }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(reviewInstruction);
      setNotice('Copied. Paste into your coding agent with the next task.');
    } catch { setNotice('Select and copy the instruction below.'); setManualCopy(true); }
  }

  return <section className="foxy-activity" id="activity" tabIndex={-1} aria-label="Foxy activity">
    <div className="fa-top">
      <strong><Activity size={17} /> Foxy activity</strong>
      {token && <button type="button" onClick={refresh} aria-label="Refresh Foxy activity"><RefreshCw size={16} /></button>}
    </div>
    {token && <div aria-live="polite" className="fa-usage">
      {error ? 'Account unavailable. Refresh to try again.' : !usage ? 'Checking connection…' : active ?
        <><span>Key active</span><b>{usage.used} / {usage.limit} requests this month</b></> :
        <a href="/settings#foxy-account">Connect Foxy <ArrowRight size={15} /></a>}
      {active && observed && observed.increase > 0 && <div className="fa-recent">
        <Activity size={14} /> {observed.increase} new scan request{observed.increase === 1 ? '' : 's'} · {observed.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </div>}
    </div>}
    <div className="fa-body">
      {preview !== null || review ? <>
        <small>{preview !== null ? 'Imported preview · Unverified' : 'Last saved recheck · Imported'}</small>
        {review ? <ReviewDetails review={review} /> : <p>This review link is invalid. Ask your agent for a new one.</p>}
        {preview === null && saved && <p>Saved here on {new Date(saved.time).toLocaleString()}.</p>}
        <div className="fa-actions">
          {preview !== null && active && review &&
            <button type="button" className="fa-primary" onClick={remember}>{saved ? 'Replace saved review' : 'Save on this device'}</button>}
          <button type="button" onClick={clear}>{preview !== null ? 'Dismiss preview' : 'Clear saved review'}</button>
        </div>
      </> : active ? <>
        <h2>{usage?.used ? 'See your last recheck' : 'Ready for your first check'}</h2>
        <p>Give your coding agent this instruction with your next task. Open the review link it returns to see what changed.</p>
      </> : !error && usage && <p>Run <code>foxy login</code> in your terminal and approve the code in Settings.</p>}
      {active && <>
        <button type="button" className="fa-primary" onClick={copyPrompt}><Copy size={15} /> Copy agent instruction</button>
        {manualCopy && <textarea aria-label="Instruction to copy" readOnly onFocus={e => e.target.select()} value={reviewInstruction} />}
        <details ref={importPanel}>
          <summary>Already have a summary? <ChevronDown size={16} /></summary>
          <form onSubmit={event => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem('summary') as HTMLInputElement;
            const parsed = parseReview(input.value);
            setInvalid(!parsed);
            if (parsed) {
              setPasted(input.value.trim());
              setNotice('');
              input.value = '';
              if (importPanel.current) importPanel.current.open = false;
              document.getElementById('activity')?.focus();
            }
          }}>
            <label>Paste only the counts from <code>review.summary</code>
              <input name="summary" maxLength={100} autoComplete="off" placeholder="2 removed · 1 remaining · 0 new" />
            </label>
            {invalid && <p role="alert">Use the three counts in the format shown above.</p>}
            <button type="submit">Preview summary <ArrowRight size={15} /></button>
          </form>
        </details>
      </>}
      <div role="status">{notice}</div>
    </div>
    <footer>Beta.13 counts requests before scans run. Review links include counts or an incomplete status. Code and prompts stay out of the card.</footer>
  </section>;
}
