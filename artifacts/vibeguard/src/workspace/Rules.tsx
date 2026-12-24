import { useState } from 'react';
import { Lock, Plus, ShieldCheck, X } from 'lucide-react';
import { name, useWrite, type Context } from './data';

export default function Rules({ ctx }: { ctx: Context }) {
  const { config, catalog } = ctx.data;
  const [policy, update] = useState(config.policy);
  const [tab, show] = useState('Repository rules');
  const [add, adding] = useState(false);
  const { busy, error, write } = useWrite(ctx);
  const [extra, set] = useState<string[]>([]);
  const ids = [
    ...new Set([
      'unauthenticated_write',
      'rls_policy_missing',
      'hardcoded_secret',
      'cookie_insecure',
      'dangerous_html',
      ...config.policy.block,
      ...extra,
    ]),
  ];
  const choices = catalog.filter((c) => !ids.includes(c.id));
  const [invalid, issue] = useState('');
  const dirty = JSON.stringify(policy) !== JSON.stringify(config.policy);
  const remaining = policy.exceptions.filter((e) => policy.block.includes(e.rule));
  function toggle(id: string, on: boolean) {
    update({ ...policy, block: on ? [...policy.block, id] : policy.block.filter((r) => r !== id) });
  }
  return (
    <>
      <div className="ws-row">
        <div className="ws-tabs">
          {['Repository rules', 'Exceptions', 'Foxy memory'].map((t) => (
            <button key={t} aria-pressed={t === tab} onClick={() => show(t)}>
              {t}
            </button>
          ))}
        </div>
        {choices.length > 0 && (
          <button
            className="ws-btn"
            onClick={() => {
              show('Repository rules');
              adding(!add);
            }}
          >
            <Plus />
            Add rule
          </button>
        )}
      </div>
      <p>
        High and Critical findings always fail the VibeSane check. Choose which additional findings
        should fail it. To prevent merges, require this check in GitHub branch protection.
      </p>
      <section className="ws-card">
        {tab === 'Repository rules' ? (
          <>
            {add && (
              <select
                aria-label="Add a check"
                value=""
                onChange={(e) => {
                  set([...extra, e.target.value]);
                  toggle(e.target.value, true);
                  adding(false);
                }}
              >
                <option disabled value="">
                  Choose a scanner check
                </option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            {ids.map((id) => (
              <label className="ws-rule" key={id}>
                <Lock />
                <span>
                  <b>{name(ctx.data, id)}</b>
                  <code>{id}</code>
                </span>
                <span>{policy.block.includes(id) ? 'Fail check' : 'Default'}</span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={name(ctx.data, id)}
                  checked={policy.block.includes(id)}
                  onChange={(e) => toggle(id, e.target.checked)}
                />
              </label>
            ))}
          </>
        ) : tab === 'Exceptions' ? (
          <>
            <h2>Temporary exceptions</h2>
            <p>
              Exact paths only. An exception restores default severity handling for that rule. Findings
              remain visible. Removing the rule also removes its exceptions on save.
            </p>
            {remaining.map((e, i) => (
              <div className="ws-row" key={i}>
                <div>
                  <b>{name(ctx.data, e.rule)}</b>
                  <code>{e.path}</code>
                  <p>
                    {e.reason} · {Date.parse(e.until) <= Date.now() ? 'Expired' : 'Until'}{' '}
                    {new Date(e.until).toLocaleDateString()}
                  </p>
                </div>
                <button
                  aria-label="Remove exception"
                  onClick={() =>
                    update({ ...policy, exceptions: policy.exceptions.filter((x) => x !== e) })
                  }
                >
                  <X />
                </button>
              </div>
            ))}
            {policy.block.length > 0 ? (
              <form
                className="ws-actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const val = (s: string) => String(f.get(s)).trim();
                  if (!val('path') || val('reason').length < 5 || remaining.length >= 30) {
                    issue(
                      'Enter an exact path and a reason of at least 5 characters. Limit 30 exceptions.',
                    );
                    return;
                  }
                  update({
                    ...policy,
                    exceptions: [
                      ...remaining,
                      {
                        rule: val('rule'),
                        path: val('path'),
                        reason: val('reason'),
                        until: new Date(Date.now() + Number(val('days')) * 86400000).toISOString(),
                      },
                    ],
                  });
                  issue('');
                  e.currentTarget.reset();
                }}
              >
                <select aria-label="Exception rule" name="rule">
                  {policy.block.map((id) => (
                    <option key={id} value={id}>
                      {name(ctx.data, id)}
                    </option>
                  ))}
                </select>
                <input
                  required
                  maxLength={512}
                  name="path"
                  placeholder="Exact file path"
                  aria-label="Exact file path"
                />
                <input
                  required
                  minLength={5}
                  maxLength={240}
                  name="reason"
                  placeholder="Reason"
                  aria-label="Reason"
                />
                <select name="days" aria-label="Expiry">
                  {[1, 7, 30, 90].map((d) => (
                    <option value={d} key={d}>
                      {d} days
                    </option>
                  ))}
                </select>
                <button className="ws-btn">Add exception</button>
              </form>
            ) : (
              <p>Enable a rule first.</p>
            )}
            {invalid && <p role="alert">{invalid}</p>}
          </>
        ) : (
          <>
            <h2>Foxy memory</h2>
            <p>
              Choose the test guidance included in prompts copied from this repository. Local agent
              settings stay unchanged.
            </p>
            <select
              aria-label="Test guidance"
              value={policy.memory}
              onChange={(e) => update({ ...policy, memory: e.target.value })}
            >
              <option value="default">Focused tests</option>
              <option value="ownership">Two-account ownership tests</option>
              <option value="regression">Regression suite</option>
              <option value="coverage">Coverage gaps and runtime tests</option>
            </select>
          </>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      <div className="ws-actions end">
        <button
          className="ws-inline"
          disabled={busy}
          onClick={() => {
            update(config.policy);
            set([]);
            adding(false);
          }}
        >
          Discard
        </button>
        <button
          className="ws-btn yellow"
          disabled={busy || !dirty}
          onClick={() =>
            write(
              'settings',
              {
                version: config.version,
                policy: { ...policy, exceptions: remaining },
                cadence: config.cadence,
              },
              ctx.refresh,
            )
          }
        >
          <ShieldCheck />
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </>
  );
}
