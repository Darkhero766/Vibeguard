import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { apiUrl } from '@/lib/api';
import { projectRequest } from '@/lib/projectSetup';

const count = z.number().int().nonnegative(),
  time = z.string().datetime(),
  sha = z.string().regex(/^[a-f0-9]{40}$/i);
const state = z.enum(['open', 'resolved', 'recheck']);
const severity = z.enum(['Critical', 'High', 'Medium']);
export const run = z
  .object({
    id: z.string().uuid(),
    sha,
    kind: z.enum(['baseline', 'push', 'pull_request']),
    pr: count.nullable(),
    outcome: z.enum(['scanned', 'unconfirmed', 'success', 'neutral', 'failure', 'incomplete']),
    total: count,
    recorded: count,
    created: time,
  })
  .refine((r) => r.total >= r.recorded);
const config = z.object({
  version: count,
  policy: z.object({
    block: z.string().array(),
    memory: z.string(),
    exceptions: z
      .object({ rule: z.string(), reason: z.string(), until: time, path: z.string() })
      .array(),
  }),
  cadence: z.enum(['off', 'weekly', 'monthly']),
  due: time.nullable(),
});
export const summary = z.object({
  repo: z.string(),
  runs: run.array(),
  more: z.boolean(),
  config,
  catalog: z.object({ id: z.string(), name: z.string() }).array(),
});
const location = { n: count, path: z.string(), line: count, rule: z.string() };
export const items = z.object({
  run: z.string().uuid(),
  items: z.object({ ...location, version: count, severity, state, updated: time }).array(),
});
export const activity = z.object({
  activity: z
    .object({
      ...location,
      action: state,
      created: time,
      run: z.string().uuid(),
      sha,
      pr: count.nullable(),
    })
    .array(),
});
export const pulls = z.object({
  pulls: z
    .object({
      number: count,
      title: z.string(),
      branch: z.string(),
      sha,
      state: z.enum(['open', 'merged', 'closed']),
      run: run.nullable(),
    })
    .array(),
  more: z.boolean(),
});
const totals = { checks: count, observations: count, incomplete: count };
export const metrics = z.object({
  daily: z.object({ day: z.string(), resolved: count, ...totals }).array(),
  median: z.number().nonnegative().nullable(),
  states: z.object({ state, severity, amount: count }).array(),
  reports: z.object({ start: time, finish: time, cadence: z.string(), ...totals }).array(),
});
export type Summary = z.infer<typeof summary>;
export type Run = z.infer<typeof run>;
export type Item = z.infer<typeof items>['items'][number];
export type Config = Summary['config'];
export type Scope = { token: string; repo: string };
export type Context = Scope & {
  data: Summary;
  refresh: () => void;
  scan: () => void;
  select: (run: Run | string, n?: number) => void;
};
export const date = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
export const label = (r: Run) => (r.kind === 'baseline' ? 'Repo scan' : r.pr ? 'PR #' + r.pr : 'Push');
export const name = (data: Summary, id: string) =>
  data.catalog.find((c) => c.id === id)?.name ?? id.replaceAll('_', ' ');
export const message = (e: unknown) =>
  (e as { status?: number })?.status === 409
    ? (e as Error).message
    : 'Request failed. Refresh to confirm the latest status.';
function endpoint(repo: string, view: string) {
  return apiUrl(
    '/api/workspace/' + view + (view.includes('?') ? '&' : '?') + 'repo=' + encodeURIComponent(repo),
  );
}
export function useRead<T>({ token, repo }: Scope, view: string, schema: z.ZodType<T>) {
  const [rev, set] = useState(0);
  const query = useQuery({
    queryKey: ['workspace', repo, view, rev],
    enabled: !!repo && !!view,
    queryFn: async ({ signal }) =>
      schema.parse(await projectRequest(endpoint(repo, view), token, undefined, signal)),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    gcTime: 0,
  });
  return {
    value: query.error ? undefined : query.data,
    error: query.error ? message(query.error) : undefined,
    retry: () => set((x) => x + 1),
  };
}
export function useWrite({ token, repo }: Scope) {
  const [busy, set] = useState(false),
    [error, fail] = useState('');
  async function write(view: 'settings' | 'triage', payload: object, done: () => void) {
    if (busy) return;
    set(true);
    fail('');
    try {
      const result = await projectRequest(
        endpoint(repo, view),
        token,
        payload,
        AbortSignal.timeout(20000),
      );
      if (result.ok !== true) throw Error();
      done();
    } catch (e) {
      fail(message(e));
    } finally {
      set(false);
    }
  }
  return { busy, error, write };
}
