export type Project = {
  repo: string;
  repoUrl: string;
  status: string;
  lastScore: number;
  lastSha: string;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lastEvent?: string | null;
  lastEventAt?: string | null;
};
export type Baseline = {
  repo: string;
  repoUrl: string;
  revision: string;
  scannedAt: string;
  filesScanned: number;
  coverageStatus: 'complete' | 'unconfirmed';
  findings: Array<{
    id: string;
    severity: 'Critical' | 'High' | 'Medium';
    title: string;
    description: string;
    filePath: string;
    line: number;
    check: string;
  }>;
};
export const installCommand = 'curl -fsSL https://vibesane.app/install.sh | bash';
export const repoUrlPattern =
  /^https:\/\/github\.com\/(?!\.{1,2}\/)[-A-Za-z0-9_.]+\/(?!\.{1,2}$)[-A-Za-z0-9_.]+$/;
export const storageKey = (uid: string, repo: string, kind: string) =>
  'vs:project:' + JSON.stringify([uid, repo.toLowerCase(), kind]);
export function readTab<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
export function writeTab(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function publicWebsite(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw Error('Enter the full website address, including https://.');
  }
  if (
    url.hostname.endsWith('.localhost') ||
    url.hostname.endsWith('.local') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.hostname.includes('.')
  )
    throw Error('Use a public HTTPS address without credentials, query parameters or fragments.');
  return url.href;
}
export function isProject(p: Project) {
  return (
    !!p &&
    typeof p.repo === 'string' &&
    repoUrlPattern.test('https://github.com/' + p.repo) &&
    p.repoUrl === 'https://github.com/' + p.repo &&
    typeof p.status === 'string' &&
    typeof p.lastSha === 'string' &&
    /^[\da-f]{40}$/i.test(p.lastSha) &&
    [p.lastScore, p.criticalCount, p.highCount, p.mediumCount].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) &&
    p.lastScore <= 100
  );
}
function consistentFindings(p: Project, findings: Baseline['findings']) {
  if (!Array.isArray(findings)) return false;
  const counts = { Critical: 0, High: 0, Medium: 0 };
  for (const f of findings) {
    if (
      !f ||
      typeof f.title !== 'string' ||
      typeof f.filePath !== 'string' ||
      !Object.hasOwn(counts, f.severity)
    )
      return false;
    counts[f.severity]++;
  }
  return (
    counts.Critical === p.criticalCount && counts.High === p.highCount && counts.Medium === p.mediumCount
  );
}
export function baselineResult(
  repoUrl: string,
  data: {
    repository: Project;
    baseline: Pick<Baseline, 'filesScanned' | 'findings'> & {
      sha: string;
      incomplete?: boolean;
      coverageStatus?: string;
    };
  },
) {
  const p = data?.repository,
    scan = data?.baseline;
  if (
    !isProject(p) ||
    p.lastEvent !== 'baseline' ||
    !p.lastEventAt ||
    !Number.isFinite(Date.parse(p.lastEventAt)) ||
    p.repoUrl !== repoUrl ||
    p.status !== 'protected' ||
    !scan ||
    scan.incomplete ||
    (scan.coverageStatus !== undefined && scan.coverageStatus !== 'complete') ||
    scan.sha !== p.lastSha ||
    !Number.isSafeInteger(scan.filesScanned) ||
    scan.filesScanned <= 0 ||
    !consistentFindings(p, scan.findings)
  )
    throw Error('Could not confirm the baseline. Refresh the project before retrying.');
  const report: Baseline = {
    repo: p.repo,
    repoUrl,
    revision: p.lastSha,
    coverageStatus: scan.coverageStatus === 'complete' ? 'complete' : 'unconfirmed',
    scannedAt: p.lastEventAt,
    filesScanned: scan.filesScanned,
    findings: scan.findings,
  };
  return { project: p, report };
}
export function matchesBaseline(project: Project, report: Baseline | null) {
  return (
    !!report &&
    report.repo === project.repo &&
    report.repoUrl === project.repoUrl &&
    report.revision === project.lastSha &&
    (report.coverageStatus === 'complete' || report.coverageStatus === 'unconfirmed') &&
    project.lastEvent === 'baseline' &&
    !!project.lastEventAt &&
    report.scannedAt === project.lastEventAt &&
    Number.isSafeInteger(report.filesScanned) &&
    report.filesScanned > 0 &&
    consistentFindings(project, report.findings)
  );
}
export function appInstallUrl(raw: string) {
  const url = new URL(raw);
  if (
    url.origin !== 'https://github.com' ||
    url.username ||
    url.password ||
    !/^\/apps\/[\w-]+\/installations\/new$/.test(url.pathname) ||
    !url.searchParams.get('state')
  )
    throw Error('Unexpected GitHub installation URL.');
  return url.href;
}
export async function projectRequest(url: string, token: string, body?: object, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(body ? 150000 : 20000);
  return sendProjectRequest(url, token, body, signal ? AbortSignal.any([timeout, signal]) : timeout);
}

async function sendProjectRequest(
  url: string,
  token: string,
  body: object | undefined,
  signal: AbortSignal,
) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch((error) => {
    // A dropped response body is a network failure. Invalid JSON is not.
    if (response.ok && error instanceof TypeError) throw error;
    return null;
  });
  signal.throwIfAborted();
  if (!response.ok || !data)
    throw Object.assign(
      Error(
        typeof data?.error === 'string'
          ? data.error.slice(0, 200)
          : 'Unable to confirm this request. Refresh and try again.',
      ),
      { status: response.status },
    );
  return data;
}

function waitForRetry(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

// The first CORS preflight can wait for the API to start. Give it time to
// finish, but also recover from browsers that drop that connection early.
// Only the dashboard's read-only requests use this policy. Never replay setup.
export async function readDashboard(url: string, token: string, owner: AbortSignal) {
  const budget = AbortSignal.any([owner, AbortSignal.timeout(90_000)]);
  const backoff = [750, 1750, 5000, 10000, 15000, 20000, 20000];
  for (let attempt = 0; ; attempt++) {
    budget.throwIfAborted();
    const signal = AbortSignal.any([budget, AbortSignal.timeout(65_000)]);
    try {
      return await sendProjectRequest(url, token, undefined, signal);
    } catch (error) {
      budget.throwIfAborted();
      const status = (error as { status?: number })?.status;
      const network = error instanceof TypeError || signal.aborted;
      const temporary = status !== undefined && [408, 502, 503, 504].includes(status);
      if (attempt >= backoff.length || (!network && !(temporary && attempt < 2))) throw error;
      await waitForRetry(backoff[attempt], budget);
    }
  }
}

export type Audit = { auditId?: string | null; url: string; scannedAt: string; checks: unknown[] };
export function githubChoices(data: unknown): string[] {
  if (
    !Array.isArray(data) ||
    !data.every(
      (item) =>
        item &&
        typeof item.fullName === 'string' &&
        repoUrlPattern.test('https://github.com/' + item.fullName),
    )
  )
    throw Error('Invalid GitHub repository list.');
  return [...new Set<string>(data.map((item) => item.fullName))];
}
export function projectList(data: { repositories: Project[] }) {
  if (!Array.isArray(data?.repositories) || !data.repositories.every(isProject))
    throw Error('Unable to confirm protected repositories.');
  return data.repositories;
}
export class InvalidGitHubReturn extends Error {}

export function githubReturn(url: URL) {
  const query = url.searchParams;
  const action = query.get('setup_action');
  if (action === 'request') return 'pending';
  if (!query.has('installation_id') && action !== 'install') return null;
  const installationId = Number(query.get('installation_id')),
    state = query.get('state');
  if (!state || !Number.isSafeInteger(installationId) || installationId <= 0)
    throw new InvalidGitHubReturn('GitHub returned an incomplete connection. Reconnect GitHub.');
  return { installationId, state };
}
export function validAudit(report: Audit | null): report is Audit {
  return (
    !!report &&
    typeof report.url === 'string' &&
    /^https?:\/\//.test(report.url) &&
    typeof report.scannedAt === 'string' &&
    Number.isFinite(Date.parse(report.scannedAt)) &&
    Array.isArray(report.checks) &&
    report.checks.length > 0 &&
    report.checks.every((check) => check && typeof check === 'object' && 'id' in check)
  );
}

// A short-lived display hint only. Do not store permissions, reports or tokens,
// or use this as a Project to authorize scans or mark a tool active.
const summaryKey = (uid: string) => storageKey(uid, '', 'recent-check');
// Only numeric and timestamp display metrics may outlive the tab. No repo name, SHA,
// paths, permissions, tokens or finding details are copied to local storage.
const previewKey = (uid: string) => storageKey(uid, '', 'preview-v1');
export function forgetCheck(uid: string) {
  try {
    sessionStorage.removeItem(summaryKey(uid));
  } catch {
    /* storage may be disabled */
  }
  try {
    localStorage.removeItem(previewKey(uid));
  } catch {
    /* independent of tab storage */
  }
}

export function rememberCheck(uid: string, project?: Project) {
  if (
    !project ||
    !isProject(project) ||
    !project.lastEventAt ||
    !Number.isFinite(Date.parse(project.lastEventAt))
  ) {
    forgetCheck(uid);
    return;
  }
  const summary = {
    savedAt: Date.now(),
    checkedAt: project.lastEventAt,
    findings: project.criticalCount + project.highCount + project.mediumCount,
    changeOnly: project.lastEvent !== 'baseline',
  };
  writeTab(summaryKey(uid), { ...summary, repo: project.repo });
  try {
    localStorage.setItem(
      previewKey(uid),
      JSON.stringify({ ...summary, checkedAt: new Date(summary.checkedAt).toISOString() }),
    );
  } catch {
    /* use the tab alone */
  }
}

export function recentCheck(uid: string) {
  const item = readTab<{
    savedAt: number;
    repo: string;
    checkedAt: string;
    findings: number;
    changeOnly: boolean;
  }>(summaryKey(uid));
  if (!item) return null;
  const elapsed = Date.now() - item.savedAt;
  if (
    !Number.isSafeInteger(item.savedAt) ||
    elapsed < 0 ||
    elapsed >= 30 * 60 * 1000 ||
    typeof item.repo !== 'string' ||
    !repoUrlPattern.test('https://github.com/' + item.repo) ||
    typeof item.checkedAt !== 'string' ||
    !Number.isFinite(Date.parse(item.checkedAt)) ||
    !Number.isSafeInteger(item.findings) ||
    item.findings < 0 ||
    typeof item.changeOnly !== 'boolean'
  ) {
    try {
      sessionStorage.removeItem(summaryKey(uid));
    } catch {
      /* ignore unavailable tab storage */
    }
    return null;
  }
  return item;
}

export function dashboardPreview(uid: string) {
  const tab = recentCheck(uid);
  if (tab) return tab;
  try {
    const item = JSON.parse(localStorage.getItem(previewKey(uid)) ?? 'null');
    if (!item) return null;
    const { savedAt, checkedAt, findings, changeOnly } = item;
    const age = Date.now() - savedAt;
    if (
      Number.isSafeInteger(savedAt) &&
      age >= 0 &&
      age < 24 * 60 * 60 * 1000 &&
      typeof checkedAt === 'string' &&
      Number.isFinite(Date.parse(checkedAt)) &&
      Number.isSafeInteger(findings) &&
      findings >= 0 &&
      typeof changeOnly === 'boolean'
    )
      return { savedAt, checkedAt, findings, changeOnly, repo: null };
    localStorage.removeItem(previewKey(uid));
  } catch {
    /* preview is optional */
  }
  return null;
}
