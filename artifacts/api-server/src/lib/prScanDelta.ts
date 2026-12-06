import { scanApiFiles } from "./apiScanner";
import { readRepositoryFilesWithStats } from "./githubRepoReader";
import { scanExtendedFilesV2 } from "./extendedScannerV2";
import { TOTAL_SECURITY_CHECKS } from "./securityCheckCatalog";

async function getChangedFiles(token: string, repo: string, baseSha: string, headSha: string) {
  const response = await fetch(`https://api.github.com/repos/${repo}/compare/${baseSha}...${headSha}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`GitHub comparison failed (HTTP ${response.status})`);
  const data = await response.json() as { merge_base_commit?: { sha?: string }; files?: { filename: string; status: string; previous_filename?: string }[] };
  if (!Array.isArray(data.files) || data.files.length >= 300) throw new Error("Changed-file inventory missing or at the compare API limit");
  const mergeBaseSha = data.merge_base_commit?.sha;
  if (!mergeBaseSha || !/^[a-f0-9]{40}$/i.test(mergeBaseSha)) throw new Error("GitHub comparison omitted a valid merge base");
  const basePaths: string[] = [];
  const headPaths: string[] = [];
  const renamedPaths = new Map<string, string>();
  for (const file of data.files) {
    if (!file.filename || !["modified", "added", "removed", "renamed", "copied", "changed"].includes(file.status)) throw new Error("Unknown comparison entry");
    if (file.status !== "removed") headPaths.push(file.filename);
    if (file.status === "renamed") {
      if (!file.previous_filename) throw new Error("Missing previous path");
      renamedPaths.set(file.previous_filename, file.filename);
    }
    if (file.status !== "added" && file.status !== "copied") basePaths.push(file.previous_filename ?? file.filename);
  }
  return { mergeBaseSha, basePaths, headPaths, renamedPaths, count: data.files.length };
}
function findingKey(finding: { filePath: string; line: number; check: string; title: string }, path = finding.filePath) {
  return JSON.stringify([path, finding.line, finding.check, finding.title]);
}

export async function scanDelta(repo: string, token: string, headSha: string, baseSha: string) {
  const repoUrl = `https://github.com/${repo}`;
  const { mergeBaseSha, basePaths, headPaths, renamedPaths, count } = await getChangedFiles(token, repo, baseSha, headSha);
  async function scanRevision(sha: string, paths: string[]) {
    if (!paths.length) return { findings: [], filesScanned: 0 };
    const { files, coverage } = await readRepositoryFilesWithStats(`${repoUrl}?ref=${sha}`, token, paths);
    if (!coverage.complete || coverage.unsupportedRequestedPaths.length || coverage.selfExcludedPaths.length) throw new Error("Incomplete changed-file coverage");
    return { findings: [...scanApiFiles(files), ...scanExtendedFilesV2(files)], filesScanned: files.length };
  }
  const [base, head] = await Promise.all([scanRevision(mergeBaseSha, basePaths), scanRevision(headSha, headPaths)]);
  const seen = new Set(base.findings.map(finding => findingKey(finding, renamedPaths.get(finding.filePath))));
  const findings = head.findings.filter(item => {
    const key = findingKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(item => ({ ...item, severity: item.severity === "Low" ? "Medium" as const : item.severity }));
  return { repo, repoUrl, findings, filesScanned: head.filesScanned, changedFiles: count, checksRun: TOTAL_SECURITY_CHECKS,
    scanMode: "delta", baseSha, mergeBaseSha, headSha, scannedAt: new Date().toISOString() };
}
