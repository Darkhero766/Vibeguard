import { z } from "zod";
import { apiUrl } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";

const count = z.number().int().nonnegative();
const timestamp = z.string().datetime({ offset: true });
const joined = z.object({
  id: z.string().uuid(),
  email: z.string(),
  joined: timestamp,
  plan: z.enum(["free", "pro"]),
});
const series = z.object({
  day: z.string().date(),
  signups: count,
  checks: count,
  active: count,
});
export const trends = z
  .object({
    updated: timestamp,
    total: count,
    verified: count,
    pro: count,
    scans: count,
    repositories: count,
    events: count,
    unseen: count,
    proLimit: count,
    freeLimit: count,
    repoLimit: count,
    latest: joined.array().max(4),
    daily: series.array().length(90),
  })
  .refine(
    (d) =>
      d.pro <= d.total &&
      d.verified <= d.total &&
      d.daily.every(
        (row, i) =>
          row.day ===
            new Date(Date.parse(d.updated) - (89 - i) * 86400000)
              .toISOString()
              .slice(0, 10) && row.active <= row.checks,
      ),
  );
export const directory = z.object({
  more: z.boolean(),
  users: joined
    .extend({
      signed_in: timestamp.nullable(),
      verified: z.boolean(),
      scans: count,
      resets: timestamp.nullable(),
      expires: timestamp.nullable(),
      repositories: count,
      last_check: timestamp.nullable(),
      history: z.record(z.string().date(), count),
    })
    .array()
    .max(20),
});
export type Trends = z.infer<typeof trends>;
export type Customer = z.infer<typeof directory>["users"][number];
export type Filter = {
  search?: string;
  plan?: string;
  day?: string;
  since?: string;
  page: number;
};
export const dateLabel = (day: string) =>
  new Date(day).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
export const dateTime = (date: string | null) =>
  date
    ? new Date(date).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export const number = (n: number) => n.toLocaleString();

export async function request(
  token: string,
  path: string,
  body?: object,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(70000);
  const response = await fetch(apiUrl("/api/admin/" + path), {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok)
    throw new Error(
      response.status === 401 || response.status === 403
        ? "denied"
        : "unavailable",
    );
  return response.json();
}

export function useDirectory(filters: Filter | { id: string }) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ["directory", filters],
    queryFn: async ({ signal }) =>
      directory.parse(
        await request(session!.access_token, "customers", filters, signal),
      ),
    gcTime: 0,
  });
}
