import type { Baseline, Project } from './projectSetup';

export type ChangeCheck = {
  id: string;
  event: string;
  sha: string;
  status: string;
  findingsCount: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  createdAt: string;
};

export function nextReview(project: Project, report: Baseline | null) {
  const counts = [
    ['Critical', project.criticalCount],
    ['High', project.highCount],
    ['Medium', project.mediumCount],
  ] as const;
  const [severity, count] = counts.find(([, n]) => n > 0) ?? [null, 0];
  const finding = report?.findings.find((f) => f.severity === severity);
  return { severity, count, finding };
}

// These are counts per change, not a cumulative balance of open issues.
// A failed job with zero results has no usable measurement.
export function checkHistory(events: ChangeCheck[], days: 7 | 30, now: number) {
  const cutoff = now - days * 86_400_000;
  let excluded = 0;
  const points = [];
  for (const event of events) {
    const time = Date.parse(event.createdAt);
    if (time < cutoff) continue;
    const n = event.findingsCount;
    if (
      !Number.isFinite(time) ||
      time > now ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      !['push', 'pull_request'].includes(event.event) ||
      !(event.status === 'success' || (n > 0 && ['neutral', 'failure'].includes(event.status)))
    ) {
      excluded++;
      continue;
    }
    points.push({ time, count: n });
  }
  points.sort((a, b) => a.time - b.time);
  return { points, excluded };
}
