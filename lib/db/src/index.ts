import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;
const connectionString = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;
if (!connectionString) throw new Error("SUPABASE_DB_URL is not set. Add the Supabase Postgres connection string as a server secret.");

const isLocal = connectionString.includes("localhost") || connectionString.includes("127.0.0.1") || connectionString.includes("helium") || connectionString.includes("sslmode=disable");
const ca = process.env.SUPABASE_DB_CA?.replace(/\\n/g, "\n");

const ssl = isLocal
  ? false
  : {
      rejectUnauthorized: true,
      ...(ca ? { ca } : {}),
    };

export const pool = new Pool({
  connectionString,
  ssl,
  // Never allow a database/network problem to block application startup.
  // Render must be able to reach the HTTP health endpoint independently.
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  max: 5,
});
export const db = drizzle(pool, { schema });

// Inspect the deployed schema without changing it. The inspection is scoped to
// tables used by this checkout and requires visibility to the API database role.
const REQUIRED_SCHEMA: Readonly<Record<string, readonly string[]>> = {
  github_tokens: ["owner", "encrypted_token"],
  github_app_installations: ["owner","installation_id","account_login","account_id","account_type","created_at","updated_at"],
  protected_repositories: ["id","owner","repo","repo_url","baseline_sha","last_sha","status","last_score",
    "critical_count","high_count","medium_count","last_event","last_event_at","created_at","updated_at"],
  protection_events: ["id","repo","event","sha","status","findings_count","critical_count","high_count","medium_count","created_at"],
  usage: ["owner","plan","scans_used","scans_limit","monthly_scans_used","monthly_scans_limit","monthly_reset_at",
    "protected_scans_used","public_scans_used","audit_scans_used","pro_expires_at"],
  audit_runs: ["id","owner","url","scanned_at","checks","score","passed","review","missing","not_applicable","product_context","redirect_count"],
  api_rate_limits: ["bucket_key","window_started_at","request_count","updated_at"],
  ...(process.env.FOXY_ACCOUNT_ENABLED === "true"
    ? { foxy_access: ["owner","token_hash","expires_at","period","used"] } : {}),
};

export async function checkRequiredSchema(): Promise<{
  ready: boolean;
  missing: string[];
}> {
  const query = await pool.query<{ table_name: string; column_name: string }>(
    "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ANY($1::text[])",
    [Object.keys(REQUIRED_SCHEMA)],
  );
  const tables = new Map<string, Set<string>>();
  for (const row of query.rows) {
    const columns = tables.get(row.table_name) ?? new Set<string>();
    columns.add(row.column_name);
    tables.set(row.table_name, columns);
  }
  const missing: string[] = [];
  for (const [table, columns] of Object.entries(REQUIRED_SCHEMA)) {
    const existing = tables.get(table);
    for (const col of columns) if (!existing?.has(col)) missing.push(table + "." + col);
  }
  return { ready: missing.length === 0, missing };
}

export async function ensureTables(): Promise<void> {
  // Historical public name retained to avoid breaking callers; no DDL occurs.
  const schema = await checkRequiredSchema();
  if (!schema.ready) throw new Error("Database schema requires reviewed migrations: " + schema.missing.join(", "));
}

export * from "./schema";
