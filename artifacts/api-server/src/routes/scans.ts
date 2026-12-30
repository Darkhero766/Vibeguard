import { reserveWeb, releaseWeb, CapacityError, type WebHold } from "../lib/vibeFlow";
import { findingOccurrenceKey } from "../lib/findingOccurrence";
import { Router, type IRouter } from "express";
import { CreateScanBody, CreateScanResponse } from "@workspace/api-zod";
import { scanPublicRepository } from "../lib/scanner";
import { scanApiFiles } from "../lib/apiScanner";
import { readRepositoryFilesWithStats } from "../lib/githubRepoReader";
import { scanExtendedFilesV2 } from "../lib/extendedScannerV2";
import { CORE_SECURITY_CHECKS, TOTAL_SECURITY_CHECKS } from "../lib/securityCheckCatalog";
import { optionalAuth, type AuthedRequest } from "../middlewares/auth";
import { getGithubTokenForUser } from "../lib/github";
import { cacheScanResult } from "../lib/scanCache";
import { ensurePlanForUser, consumePublicScan } from "../lib/plan";
import { rateLimit } from "../middlewares/rateLimit";

const router: IRouter = Router();

function errorStatus(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = Number((error as { status: unknown }).status);
    return Number.isFinite(status) ? status : null;
  }
  return null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown repository scan error.";
}

router.post("/scans", rateLimit({ name: "scans", windowMs: 60_000, max: 10 }), optionalAuth, async (req: AuthedRequest, res): Promise<void> => {
  const parsed = CreateScanBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid scan request");
    res.status(400).json({ error: "Enter a valid public GitHub repository URL." });
    return;
  }

  if (req.userId) {
    try {
      const plan = await ensurePlanForUser(req.userId);
      if (!plan.unlimited && plan.publicScansUsed >= plan.publicScansLimit) {
        res.status(429).json({ error: `Public repository scan limit reached (${plan.publicScansLimit}).`, plan });
        return;
      }
    } catch (error) {
      req.log.warn({ err: error }, "Could not load plan; continuing scan for compatibility");
    }
  }

  let githubToken: string | undefined;
  if (req.userId && req.userJwt) {
    try {
      githubToken = (await getGithubTokenForUser(req.userId, req.userJwt)) ?? undefined;
    } catch (error) {
      req.log.warn({ err: error }, "Could not load GitHub provider token; trying public access");
    }
  }

  let hold:WebHold|undefined;
  try {
    if(req.userId) hold=await reserveWeb(req.userId!,"public",req.get("Idempotency-Key"));
    let report;

    let extendedFindings: ReturnType<typeof scanExtendedFilesV2> = [];
    let extendedSucceeded = false;
    let complete = false;
    async function scanSnapshot(token?: string) {
      const { owner, repo, files, coverage } = await readRepositoryFilesWithStats(parsed.data!.repoUrl, token);
      const findings = scanApiFiles(files);
      try {
        extendedFindings = scanExtendedFilesV2(files);
        extendedSucceeded = true;
        complete = coverage.complete && files.length > 0;
      } catch (error) {
        req.log.warn({ err: error }, "Extended checks unavailable");
      }
      return { repo: owner + "/" + repo, repoUrl: parsed.data!.repoUrl, findings, filesScanned: files.length, scannedAt: new Date().toISOString() };
    }

    try {
      report = await scanSnapshot(githubToken);
    } catch (firstError) {
      const status = errorStatus(firstError);
      const message = errorMessage(firstError);
      req.log.warn({ err: firstError, status }, "GitHub API scan failed; falling back to Git clone");
      try {
        report = await scanPublicRepository(parsed.data.repoUrl, githubToken);
      } catch (cloneError) {
        const cloneStatus = errorStatus(cloneError);
        const cloneMessage = errorMessage(cloneError);
        if (githubToken && (cloneStatus === 401 || cloneStatus === 403 || cloneStatus === 404)) {
          req.log.warn({ err: cloneError, status: cloneStatus }, "Authenticated Git clone failed; retrying API anonymously");
          report = await scanSnapshot();
        } else {
          const wrapped = new Error(cloneMessage || message);
          Object.assign(wrapped, { status: cloneStatus ?? status ?? 502 });
          throw wrapped;
        }
      }
    }

    const normalizedExtended = extendedFindings.map((item) => ({
      ...item,
      severity: item.severity === "Low" ? "Medium" : item.severity,
    }));

    const seen = new Set(report.findings.map(f => findingOccurrenceKey(f)));
    const findings = [...report.findings];
    for (const item of normalizedExtended) {
      const key = findingOccurrenceKey(item);
      if (!seen.has(key)) {
        seen.add(key);
        findings.push(item);
      }
    }
    findings.sort((a, b) => a.filePath.localeCompare(b.filePath) || a.line - b.line || a.title.localeCompare(b.title));

    const finalReport = {
      ...report,
      findings,
      checksRun: extendedSucceeded ? TOTAL_SECURITY_CHECKS : CORE_SECURITY_CHECKS,
    };
    if (complete) cacheScanResult(finalReport.repo, finalReport);
    if (req.userId) {
      try { await consumePublicScan(req.userId,hold); } catch (error) { if(hold)throw error;req.log.warn({ err: error }, "Could not record public scan usage"); }
    }
    res.json(CreateScanResponse.parse({ ...finalReport, coverageStatus: complete ? "complete" : "partial" }));
  } catch (error) {
    await releaseWeb(hold);
    if(error instanceof CapacityError){res.status(error.status).json({error:error.message});return;}
    if(hold){res.status(502).json({error:"Could not confirm completion. Check usage history before retrying."});return;}
    const status = errorStatus(error);
    const message = errorMessage(error);
    req.log.error({ err: error, repoUrl: parsed.data.repoUrl, status }, "Repository scan failed");

    if (status === 409 || /repository is empty|empty repository/i.test(message)) {
      res.status(422).json({ error: "This GitHub repository is empty. Add at least one committed file before scanning." });
      return;
    }
    if (status === 404 || /Repository not found|does not exist|GitHub API 404/i.test(message)) {
      res.status(404).json({ error: `Repository not found or inaccessible: ${message}` });
      return;
    }
    if (status === 403) {
      res.status(502).json({ error: `GitHub access was denied or rate-limited: ${message}` });
      return;
    }
    if (status === 401) {
      res.status(502).json({ error: `GitHub authorization failed: ${message}` });
      return;
    }
    if (status === 413) {
      res.status(413).json({ error: message });
      return;
    }
    if (status && status >= 500) {
      res.status(502).json({ error: `Repository download failed: ${message}` });
      return;
    }

    res.status(400).json({ error: message });
  }
});

export default router;
