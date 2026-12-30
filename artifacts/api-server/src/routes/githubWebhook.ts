import { observe } from "../lib/vibeFlow";
import { conclusion as evaluate, readSettings, saveRun } from "../lib/workspace";
import { getInstallationIdForUser, getInstallationToken } from "../lib/githubApp";
import { Router } from "express";
import crypto from "node:crypto";
import { scanDelta } from "../lib/prScanDelta";
import { logger } from "../lib/logger";
import { getProtectedRepository, recordProtectionEvent } from "../lib/protectionStore";

const router = Router();
type RawRequest = { rawBody?: Buffer };
type GitHubRepo = { full_name: string; html_url: string };
type PullRequestData = { number?: number; html_url?: string; head?: { sha?: string }; base?: { sha?: string } };
type WebhookPayload = {
  action?: string;
  installation?: { id?: number };
  repository?: GitHubRepo;
  ref?: string;
  before?: string;
  after?: string;
  pull_request?: PullRequestData;
};

function verifySignature(rawBody: Buffer, signature: string | undefined): boolean {
  const secret = process.env.GITHUB_APP_WEBHOOK_SECRET;
  if (!secret || !signature?.startsWith("sha256=")) return false;
  const expected = `sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  const expectedBuffer = Buffer.from(expected, "utf8");
  const receivedBuffer = Buffer.from(signature, "utf8");
  return expectedBuffer.length === receivedBuffer.length && crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
}
function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}
async function createCheckRun(token: string, repo: string, sha: string, status: "queued" | "in_progress") {
  const [owner, name] = repo.split("/");
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/check-runs`,
    {
      method: "POST",
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ name: "VibeSane Security", head_sha: sha, status }),
    },
  );
  if (!response.ok) throw new Error(`GitHub check creation failed: ${response.status} ${await response.text()}`);
  return (await response.json()) as { id: number; html_url?: string };
}
async function completeCheckRun(
  token: string,
  repo: string,
  checkId: number,
  conclusion: "success" | "failure" | "neutral",
  report: any,
) {
  const [owner, name] = repo.split("/");
  const findings = Array.isArray(report?.findings) ? report.findings : [];
  const critical = findings.filter((f: any) => f.severity === "Critical").length;
  const high = findings.filter((f: any) => f.severity === "High").length;
  const medium = findings.filter((f: any) => f.severity === "Medium").length;
  const title = report.incomplete
    ? "VibeSane Security — incomplete"
    : `VibeSane Security — ${findings.length} new findings`;
  const summary = report.incomplete
    ? "The comparison could not be fully assessed. Review the changes and retry the check."
    : [
        `Compared \`${report.baseSha}\` with \`${report.headSha}\`.`,
        `${report.changedFiles} changed paths; ${report.filesScanned} head files scanned.`,
        `${critical} critical, ${high} high, ${medium} medium new findings under static checks.`,
        ...findings
          .slice(0, 20)
          .map(
            (item: { severity: string; title: string; line: number }) =>
              `- ${item.severity}: ${item.title} (line ${item.line})`,
          ),
      ].join("\n");
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/check-runs/${checkId}`,
    {
      method: "PATCH",
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ status: "completed", conclusion, output: { title, summary } }),
    },
  );
  if (!response.ok) throw new Error(`GitHub check completion failed: ${response.status} ${await response.text()}`);
}
async function scanEvent(
  payload: WebhookPayload,
  event: "push" | "pull_request",
  delivery: string,
): Promise<void> {
  const repo = payload.repository?.full_name;
  const installationId = payload.installation?.id;
  const sha = event === "pull_request" ? payload.pull_request?.head?.sha : payload.after;
  logger.info(
    { event, action: payload.action, repo, installationId, sha, before: payload.before },
    "GitHub protection webhook received for scan processing",
  );
  if (!repo || !installationId || !sha) {
    logger.error(
      { event, repo, hasInstallationId: Boolean(installationId), hasSha: Boolean(sha) },
      "GitHub protection webhook missing required scan fields",
    );
    return;
  }
  const protectedRepo = await getProtectedRepository(repo);
  logger.info(
    { repo, found: Boolean(protectedRepo), status: protectedRepo?.status },
    "GitHub protection repository lookup completed",
  );
  if (!protectedRepo || protectedRepo.status !== "protected") {
    logger.info({ repo, event, sha }, "Ignoring event for unprotected repository");
    return;
  }
  const pushBase = payload.before && !/^0+$/.test(payload.before) ? payload.before : protectedRepo.lastSha;
  const baseSha = event === "pull_request" ? payload.pull_request?.base?.sha : pushBase;
  logger.info({ repo, event, sha, baseSha }, "GitHub protection comparison range resolved");
  if (!baseSha || baseSha === sha) {
    logger.info({ repo, event, sha, baseSha }, "Ignoring event without a new comparison range");
    return;
  }
  if ((await getInstallationIdForUser(protectedRepo.owner)) !== installationId) {
    logger.warn({ repo, event }, "Unlinked repository installation. Check skipped.");
    return;
  }
  const token = await getInstallationToken(installationId);
  logger.info({ repo, event, sha }, "GitHub installation token created");
  const check = await createCheckRun(token, repo, sha, "in_progress");
  logger.info({ repo, event, sha, checkId: check.id }, "GitHub security check created");
  const context = {
    kind: event,
    sha,
    base: baseSha,
    pr: payload.pull_request?.number,
    delivery: delivery === "unknown" ? undefined : delivery.slice(0, 128),
  };
  try {
    const report = await scanDelta(repo, token, sha, baseSha);
    const settings = await readSettings(protectedRepo);
    const conclusion = evaluate(report.findings, settings.policy);
    await completeCheckRun(token, repo, check.id, conclusion, report);
    await recordProtectionEvent({ repo, event, sha, status: conclusion, report, advanceHead: event === "push" });
    await observe(protectedRepo.owner,event==="pull_request"?"pr":"push",delivery);
    await saveRun(protectedRepo, { ...context, outcome: conclusion, findings: report.findings }).catch(() =>
      logger.error({ repo, sha }, "Could not archive workspace check"),
    );
    logger.info(
      { repo, event, sha, baseSha, changedFiles: report.changedFiles, findings: report.findings.length },
      "Active protection delta scan completed",
    );
  } catch (error) {
    logger.error({ err: error, repo, event, sha }, "Active protection delta scan failed");
    try {
      await completeCheckRun(token, repo, check.id, "failure", {
        findings: [],
        incomplete: true,
        changedFiles: 0,
        checksRun: 0,
      });
    } catch (completionError) {
      logger.error({ err: completionError, repo, event, sha }, "Failed to mark active protection check as failed");
    }
    await saveRun(protectedRepo, { ...context, outcome: "incomplete", findings: [] }).catch(() =>
      logger.error({ repo, sha }, "Could not archive failed check"),
    );
    await recordProtectionEvent({
      repo,
      event,
      sha,
      status: "failure",
      report: { findings: [], incomplete: true },
      advanceHead: false,
    }).catch(() => logger.error({ repo, sha }, "Could not record failed check"));
  }
}

router.post("/github/webhook", async (req, res): Promise<void> => {
  const rawBody = (req as typeof req & RawRequest).rawBody;
  const signature = req.header("x-hub-signature-256");
  if (!rawBody || !verifySignature(rawBody, signature)) {
    res.status(401).json({ error: "Invalid GitHub webhook signature" });
    return;
  }
  const event = req.header("x-github-event") ?? "unknown";
  const delivery = req.header("x-github-delivery") ?? "unknown";
  const payload = req.body as WebhookPayload;
  res.status(202).json({ accepted: true, event, delivery });
  if (
    event === "push" ||
    (event === "pull_request" && ["opened", "reopened", "synchronize"].includes(payload.action ?? ""))
  )
    void scanEvent(payload, event as "push" | "pull_request", delivery).catch((error) =>
      logger.error({ err: error, event, delivery }, "Unhandled active protection job failure"),
    );
});

export default router;
