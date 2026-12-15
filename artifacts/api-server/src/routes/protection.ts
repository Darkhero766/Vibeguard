import { boundedWork, stopRequested } from "../lib/workCapacity";
import { Router } from "express";
import { rateLimit } from "../middlewares/rateLimit";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { getGithubTokenForUser } from "../lib/github";
import { getInstallationIdForUser, getInstallationToken } from "../lib/githubApp";
import { readRepositoryFilesWithStats } from "../lib/githubRepoReader";
import { scanApiFiles } from "../lib/apiScanner";
import { findingOccurrenceKey } from "../lib/findingOccurrence";
import { scanExtendedFilesV2 } from "../lib/extendedScannerV2";
import { TOTAL_SECURITY_CHECKS } from "../lib/securityCheckCatalog";
import { getProtectedRepository, listProtectedRepositories, listProtectionEvents, saveProtectedRepository } from "../lib/protectionStore";
import { assertRepositoryCapacity, consumeProtectedScan } from "../lib/plan";

const router = Router();
const githubUrlPattern = /^https:\/\/github\.com\/[-A-Za-z0-9_.]+\/[-A-Za-z0-9_.]+\/?$/;

function score(findings: Array<{ severity: string }>) {
  return Math.max(0, 100 - findings.reduce((sum, f) => sum + (f.severity === "Critical" ? 18 : f.severity === "High" ? 10 : 4), 0));
}

async function currentSha(repoUrl: string, token?: string) {
  const parsed = new URL(repoUrl);
  const [owner, repo] = parsed.pathname.split("/").filter(Boolean);
  const headers = { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}), "X-GitHub-Api-Version": "2022-11-28" };
  const response = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { headers, signal: AbortSignal.timeout(10000), redirect: "error" });
  if (!response.ok) throw new Error(`GitHub repository metadata failed: ${response.status}`);
  const data = (await response.json()) as { default_branch?: string };
  const branch = data.default_branch ?? "main";
  const refResponse = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`, { headers, signal: AbortSignal.timeout(10000), redirect: "error" });
  if (!refResponse.ok) throw new Error(`GitHub commit metadata failed: ${refResponse.status}`);
  const commit = (await refResponse.json()) as { sha?: string };
  if (!commit.sha) throw new Error("GitHub did not return the repository head SHA");
  return commit.sha;
}

async function getBestGithubToken(userId: string, userJwt: string): Promise<string | undefined> {
  const installationId = await getInstallationIdForUser(userId);
  if (installationId) return getInstallationToken(installationId);
  return (await getGithubTokenForUser(userId, userJwt)) ?? undefined;
}

router.get("/protection", requireAuth, async (req: AuthedRequest, res) => {
  try { res.json({ repositories: await listProtectedRepositories(req.userId!) }); }
  catch (error) { req.log.error({ err: error }, "Could not list protected repositories"); res.status(500).json({ error: "Could not load protected repositories" }); }
});

router.get("/protection/:repo/events", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const repoParam = req.params.repo;
    if (typeof repoParam !== "string") { res.status(400).json({ error: "Invalid repository parameter" }); return; }
    const repo = decodeURIComponent(repoParam);
    const protectedRepo = await getProtectedRepository(repo);
    if (!protectedRepo || protectedRepo.owner !== req.userId) { res.status(404).json({ error: "Protected repository not found" }); return; }
    res.json({ repository: protectedRepo, events: await listProtectionEvents(repo) });
  } catch (error) { req.log.error({ err: error }, "Could not load protection activity"); res.status(500).json({ error: "Could not load protection activity" }); }
});

router.post("/protection", rateLimit({ name: "protection", windowMs: 60_000, max: 6 }), requireAuth, boundedWork("protection", async (req: AuthedRequest, res) => {
  const repoUrl = typeof req.body?.repoUrl === "string" ? req.body.repoUrl.trim().replace(/\/$/, "") : "";
  if (!githubUrlPattern.test(repoUrl)) { res.status(400).json({ error: "Enter a valid GitHub repository URL." }); return; }

  try {
    const token = await getBestGithubToken(req.userId!, req.userJwt!);
    const [repoOwner, repoName] = new URL(repoUrl).pathname.split("/").filter(Boolean);
    const repo = `${repoOwner}/${repoName}`;
    const existing = await getProtectedRepository(repo);
    if (existing && existing.owner !== req.userId) {
      res.status(409).json({ error: "This repository is already protected by another VibeSane account." });
      return;
    }
    if (!existing) await assertRepositoryCapacity(req.userId!);
    const sha = await currentSha(repoUrl, token);
    if (await stopRequested(res)) return;
    const reservation = await consumeProtectedScan(req.userId!);
    res.locals.reservation = reservation;
    // Resolve once and run both scanners on exactly the same commit and file set.
    const { files, coverage } = await readRepositoryFilesWithStats(repoUrl + "?ref=" + encodeURIComponent(sha), token);
    if (await stopRequested(res)) return;
    if (!coverage.complete || !files.length) {
      res.status(422).json({error:"Incomplete coverage. No protected baseline was saved.", coverageStatus:"partial"});
      return;
    }
    const findings = scanApiFiles(files);
    const seen = new Set(findings.map(item=>findingOccurrenceKey(item)));
    for (const item of scanExtendedFilesV2(files)) {
      const key = findingOccurrenceKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({...item, severity:item.severity === "Low" ? "Medium" : item.severity});
    }
    if (await stopRequested(res)) return;
    const saved = await saveProtectedRepository({owner:req.userId!, repo, repoUrl, baselineSha:sha, score:score(findings),
      report:{findings}, repoLimit:reservation.unlimited ? null : reservation.repoLimit});
    res.json({ repository:saved, baseline:{ sha, filesScanned:files.length, findings, coverageStatus:"complete", checksRun:TOTAL_SECURITY_CHECKS } });
  } catch (error) {
    req.log.error({ jobId: res.locals.jobId }, "Could not protect repository");
    const status = typeof error === "object" && error !== null && "status" in error ? Number((error as { status: unknown }).status) : 502;
    res.status(status === 429 ? 429 : 502).json({ error: status===429 ? "Protection limit reached." : "Could not save a verified repository baseline." });
  }
}));

export default router;
