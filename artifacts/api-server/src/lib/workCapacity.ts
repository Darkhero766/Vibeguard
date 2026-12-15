import { pool } from "@workspace/db";
import type { Response } from "express";
import type { AuthedRequest } from "../middlewares/auth";

const capacity = { scans: 2, audit: 4, protection: 2 };
const active = { scans: 0, audit: 0, protection: 0 };

export function workCapacity() {
  return { active: { ...active }, capacity: { ...capacity } };
}

// Cooperative cancellation at phase boundaries. Never discard a completed side effect.
export async function stopRequested(res: Response): Promise<boolean> {
  const result = await pool.query("SELECT cancel_requested FROM public.hosted_jobs WHERE id=$1", [res.locals.jobId]);
  if (!result.rows[0]?.cancel_requested) return false;
  res.locals.cancelled = true;
  res.status(409).json({ error: "Scan cancelled by an operator.", reference: res.locals.jobId });
  return true;
}

export function boundedWork(kind: keyof typeof active, handler: (req: AuthedRequest, res: Response) => Promise<void>) {
  return async (req: AuthedRequest, res: Response) => {
    if (active[kind] >= capacity[kind]) {
      res.set("Retry-After", "15").status(503).json({ error: "Service busy. Retry in 15 seconds." });
      return;
    }
    active[kind]++;
    try {
      const job = await pool.query(`
        INSERT INTO public.hosted_jobs(kind,owner)
        SELECT kind,$2 FROM public.hosted_intake WHERE kind=$1 AND NOT paused RETURNING id`,
        [kind, req.userId ?? null]);
      if (!job.rowCount) {
        res.set("Retry-After", "60").status(503).json({ error: "Scan intake paused. Retry later." });
        return;
      }
      res.locals.jobId = job.rows[0].id;
      res.set("X-Scan-Reference", res.locals.jobId);
      await handler(req, res);
    } finally {
      active[kind]--;
      if (res.locals.jobId) {
        const status = res.headersSent ? res.statusCode : 500;
        const state = res.locals.cancelled ? "cancelled" : status >= 500 ? "failed" : status >= 400 ? "denied" : "finished";
        const bucket = { scans: "public_scans_used", protection: "protected_scans_used", audit: "audit_scans_used" }[kind];
        const refundPeriod = state === "finished" ? null : res.locals.reservation?.monthlyResetAt;
        await pool.query(`WITH closed AS (
          UPDATE public.hosted_jobs SET state=$2, http_status=$3, finished_at=now()
          WHERE id=$1 AND state='running' RETURNING owner
        ) UPDATE public.usage SET ${bucket}=${bucket}-1, scans_used=greatest(0,scans_used-1),
          monthly_scans_used=greatest(0,monthly_scans_used-1)
          WHERE owner IN (SELECT owner FROM closed) AND ${bucket}>0
            AND date_trunc('milliseconds',monthly_reset_at)=$4::timestamptz`,
          [res.locals.jobId, state, status, refundPeriod ?? null])
          .catch(() => req.log?.warn({ jobId: res.locals.jobId }, "Job finalization pending"));
      }
    }
  };
}
