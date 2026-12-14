import type { Response } from "express";
import type { AuthedRequest } from "../middlewares/auth";

const capacity = { scans: 2, audit: 4 };
const active = { scans: 0, audit: 0 };

export function workCapacity() {
  return { active: { ...active }, capacity: { ...capacity } };
}

export function boundedWork(kind: keyof typeof active, handler: (req: AuthedRequest, res: Response) => Promise<void>) {
  return async (req: AuthedRequest, res: Response) => {
    if (active[kind] >= capacity[kind]) {
      res.set("Retry-After", "15").status(503).json({ error: "Service busy. Retry in 15 seconds." });
      return;
    }
    active[kind]++;
    try {
      await handler(req, res);
    } finally {
      active[kind]--;
    }
  };
}
