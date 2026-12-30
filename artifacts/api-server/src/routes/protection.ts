import { reserveWeb, releaseWeb, CapacityError, type WebHold } from "../lib/vibeFlow";
import { saveRun } from "../lib/workspace";
import { Router } from "express";
import { rateLimit } from "../middlewares/rateLimit";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { getGithubTokenForUser } from "../lib/github";
import { getInstallationIdForUser, getInstallationToken } from "../lib/githubApp";
import { scanPublicRepository } from "../lib/scanner";
import { readRepositoryFilesWithStats } from "../lib/githubRepoReader";
import { scanApiFiles } from "../lib/apiScanner";
import { runExtendedSecurityChecksV2, scanExtendedFilesV2 } from "../lib/extendedScannerV2";
import { TOTAL_SECURITY_CHECKS } from "../lib/securityCheckCatalog";
import {
  getProtectedRepository,
  listProtectedRepositories,
  listProtectionEvents,
  saveProtectedRepository,
} from "../lib/protectionStore";
import { assertRepositoryCapacity, consumeProtectedScan, ensurePlanForUser } from "../lib/plan";

const router = Router();
const githubUrlPattern = /^https:\/\/github\.com\/(?!\.{1,2}\/)[-A-Za-z0-9_.]+\/(?!\.{1,2}$)[-A-Za-z0-9_.]+$/;

function score(findings: Array<{ severity: string }>) {
  return Math.max(
    0,
    100 - findings.reduce((sum, f) => sum + (f.severity === "Critical" ? 18 : f.severity === "High" ? 10 : 4), 0),
  );
}

async function currentSha(repoUrl: string, token?: string) {
  const parsed = new URL(repoUrl);
  const [owner, repo] = parsed.pathname.split("/").filter(Boolean);
  const headers = {
    Accept: "application/vnd.github+json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    { headers, signal: AbortSignal.timeout(15000) },
  );
  if (!response.ok) throw new Error(`GitHub repository metadata failed: ${response.status}`);
  const data = (await response.json()) as { default_branch?: string };
  const branch = data.default_branch ?? "main";
  const refResponse = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`,
    { headers, signal: AbortSignal.timeout(15000) },
  );
  if (!refResponse.ok) throw new Error(`GitHub commit metadata failed: ${refResponse.status}`);
  const commit = (await refResponse.json()) as { sha?: string };
  if (!commit.sha || !/^[a-f0-9]{40}$/i.test(commit.sha))
    throw new Error("GitHub did not return the repository head SHA");
  return commit.sha;
}

async function getBestGithubToken(userId: string, userJwt: string): Promise<string | undefined> {
  const installationId = await getInstallationIdForUser(userId);
  if (installationId) return getInstallationToken(installationId);
  return (await getGithubTokenForUser(userId, userJwt)) ?? undefined;
}

router.get("/protection", requireAuth, async (req: AuthedRequest, res) => {
  try {
    res.json({ repositories: await listProtectedRepositories(req.userId!) });
  } catch (error) {
    req.log.error({ err: error }, "Could not list protected repositories");
    res.status(500).json({ error: "Could not load protected repositories" });
  }
});

router.get("/protection/:repo/events", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const repoParam = req.params.repo;
    if (typeof repoParam !== "string") {
      res.status(400).json({ error: "Invalid repository parameter" });
      return;
    }
    const repo = decodeURIComponent(repoParam);
    const protectedRepo = await getProtectedRepository(repo);
    if (!protectedRepo || protectedRepo.owner !== req.userId) {
      res.status(404).json({ error: "Protected repository not found" });
      return;
    }
    res.json({ repository: protectedRepo, events: await listProtectionEvents(repo) });
  } catch (error) {
    req.log.error({ err: error }, "Could not load protection activity");
    res.status(500).json({ error: "Could not load protection activity" });
  }
});

router.post(
  "/protection",
  rateLimit({ name: "protection", windowMs: 60_000, max: 6 }),
  requireAuth,
  async (req: AuthedRequest, res) => {
    const repoUrl = typeof req.body?.repoUrl === "string" ? req.body.repoUrl.trim().replace(/\/$/, "") : "";
    if (!githubUrlPattern.test(repoUrl)) {
      res.status(400).json({ error: "Enter a valid GitHub repository URL." });
      return;
    }

  let hold:WebHold|undefined;
    try {
      const token = await getBestGithubToken(req.userId!, req.userJwt!);
      const [repoOwner, repoName] = new URL(repoUrl).pathname.split("/").filter(Boolean);
      const repo = `${repoOwner}/${repoName}`;
      const existing = await getProtectedRepository(repo);
      if (existing && existing.owner !== req.userId) {
        res.status(409).json({ error: "This repository is already protected by another VibeSane account." });
        return;
      }
      if (req.body?.workspace === true && (!existing || existing.status !== "protected")) {
        res.status(409).json({ error: "Connect the repository before rescanning." });
        return;
      }
      if (!existing) {
        await assertRepositoryCapacity(req.userId!);
        const plan = await ensurePlanForUser(req.userId!);
        if (!plan.unlimited && plan.protectedScansUsed >= plan.protectedScansLimit) {
          const error = new Error(`Protected repository scan limit reached (${plan.protectedScansLimit}).`);
          Object.assign(error, { status: 429 });
          throw error;
        }
      }

    if(!existing) hold=await reserveWeb(req.userId!,"protected",req.get("Idempotency-Key"));
      const sha = await currentSha(repoUrl, token);
      // An explicit workspace rescan uses the same revision for both engines.
      // Never replace the last baseline with a partial result.
      if (req.body?.workspace === true && existing) {
        const { files, coverage } = await readRepositoryFilesWithStats(repoUrl + "?ref=" + sha, token);
        const findings = [...scanApiFiles(files), ...scanExtendedFilesV2(files)].map((f) => ({
          ...f,
          severity: f.severity === "Low" ? ("Medium" as const) : f.severity,
        }));
        if (!coverage.complete || !files.length) {
          const runId = await saveRun(existing, { kind: "baseline", sha, outcome: "incomplete", findings });
          res.json({ archived: true, partial: true, runId });
          return;
        }
        const saved = await saveProtectedRepository({
          owner: req.userId!,
          repo,
          repoUrl,
          baselineSha: sha,
          score: score(findings),
          report: { findings },
        });
        const runId = await saveRun(saved, { kind: "baseline", sha, outcome: "scanned", findings });
        res.json({
          archived: true,
          runId,
          repository: saved,
          baseline: {
            sha,
            filesScanned: files.length,
            coverageStatus: "complete",
            findings,
            checksRun: TOTAL_SECURITY_CHECKS,
          },
        });
        return;
      }
      let report = await scanPublicRepository(repoUrl, token);
      let extendedFailed = false;
      try {
        const extended = await runExtendedSecurityChecksV2(repoUrl, token);
        const normalized = extended.map((finding) => ({
          ...finding,
          severity: finding.severity === "Low" ? "Medium" : finding.severity,
        }));
        const seen = new Set(report.findings.map((f) => `${f.filePath}:${f.line}:${f.check}:${f.title}`));
        report = {
          ...report,
          findings: [
            ...report.findings,
            ...normalized.filter((f) => !seen.has(`${f.filePath}:${f.line}:${f.check}:${f.title}`)),
          ],
        };
      } catch {
        extendedFailed = true;
        req.log.warn("Extended baseline checks incomplete");
      }

      const saved = await saveProtectedRepository({
        owner: req.userId!,
        repo,
        repoUrl,
        baselineSha: sha,
        score: score(report.findings),
        report,
      });
      if (!existing) await consumeProtectedScan(req.userId!,hold);
      const archived = await saveRun(saved, {
        kind: "baseline",
        sha,
        outcome: extendedFailed ? "incomplete" : "unconfirmed",
        findings: report.findings,
      }).then(
        () => true,
        () => {
          req.log.error("Baseline history unavailable");
          return false;
        },
      );
      res.json({
        archived,
        extendedFailed,
        repository: saved,
        baseline: {
          sha,
          filesScanned: report.filesScanned,
          findings: report.findings,
          checksRun: TOTAL_SECURITY_CHECKS,
        },
      });
    } catch (error) {
    await releaseWeb(hold);
    if(error instanceof CapacityError){res.status(error.status).json({error:error.message});return;}
    if(hold){res.status(502).json({error:"Could not confirm completion. Check usage history before retrying."});return;}
      if (req.body?.workspace === true) {
        req.log.error({ repoUrl }, "Workspace scan failed");
        res.status(502).json({ error: "Could not confirm the workspace scan." });
        return;
      }
      req.log.error({ err: error, repoUrl }, "Could not protect repository");
      const status =
        typeof error === "object" && error !== null && "status" in error
          ? Number((error as { status: unknown }).status)
          : 502;
      res
        .status(status === 429 ? 429 : 502)
        .json({ error: error instanceof Error ? error.message : "Could not protect repository" });
    }
  },
);

export default router;
