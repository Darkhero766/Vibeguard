import type { Baseline, Project } from './projectSetup';
import type { Run } from '../workspace/data';

// A PR need not advance the stored push head. Never match by counts alone.
export function matchesScore(project: Project, latest?: Run): boolean {
  return (
    !!latest &&
    latest.kind === project.lastEvent &&
    latest.sha === project.lastSha &&
    latest.total === project.criticalCount + project.highCount + project.mediumCount &&
    latest.outcome !== 'incomplete' &&
    latest.recorded === latest.total
  );
}

export function clearScore(project: Project, latest?: Run) {
  return (
    project.status === 'protected' &&
    project.lastScore === 100 &&
    !!latest &&
    matchesScore(project, latest) &&
    latest.total === 0 &&
    latest.outcome === (latest.kind === 'baseline' ? 'scanned' : 'success')
  );
}

// Explain the server's score only when the current weights reproduce it.
// Older scores and scores capped at zero may not have an exact breakdown.
export function scoreDeductions(project: Project) {
  const groups = [
    ['critical', project.criticalCount, 18],
    ['high', project.highCount, 10],
    ['medium', project.mediumCount, 4],
  ] as const;
  const points = groups.reduce((sum, [, count, weight]) => sum + count * weight, 0);
  if (100 - points !== project.lastScore) return '';
  return groups
    .filter(([, count]) => count > 0)
    .map(([level, count, weight]) => `${count} ${level} −${count * weight}`)
    .join(' · ');
}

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
