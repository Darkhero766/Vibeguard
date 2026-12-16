import type { Finding, ScanReport } from "@workspace/api-zod";
import { readRepositoryFilesWithStats, type RepositoryReadCoverage } from "./githubRepoReader";
import { contextualizeTestFixtureFinding } from "./scannerFindingContext";

type RepositoryFile = { path: string; content: string };

function lineAt(content: string, index: number): number {
  return content.slice(0, index).split("\n").length;
}


function finding(id: string, severity: Finding["severity"], title: string, description: string, filePath: string, line: number, check: Finding["check"]): Finding {
  return contextualizeTestFixtureFinding({ id, severity, title, description, filePath, line, check });
}
function stripSqlComments(sql: string): string {
  // Retain character offsets and newlines for precise findings and event order.
  const blank = (match: string) => match.replace(/[^\n]/g, " ");
  return sql.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/--[^\n]*/g, blank);
}

/**
 * Mask comments and string/template literal contents without changing source
 * offsets or line numbers. Regex-only stripping can be led astray by ordinary
 * apostrophes in comments ("can't") and `//` within quoted URLs.
 * A masked fake role guard must never count as real authorization.
 */
function maskSourceComments(source: string, python: boolean): string {
  let mode: "code" | "line" | "block" | "single" | "double" | "template" = "code";
  let out = "";
  for (let i = 0; i < source.length; i++) {
    const char = source[i], next = source[i + 1];
    if (mode === "code") {
      if (char === "/" && next === "/") { mode = "line"; out += "  "; i++; continue; }
      if (char === "/" && next === "*") { mode = "block"; out += "  "; i++; continue; }
      if (python && char === "#") { mode = "line"; out += " "; continue; }
      if (char === "'") { mode = "single"; out += char; continue; }
      if (char === '"') { mode = "double"; out += char; continue; }
      if (char === String.fromCharCode(96)) { mode = "template"; out += char; continue; }
      out += char; continue;
    }
    if (mode === "line") {
      if (char === "\n") { mode = "code"; out += "\n"; } else out += " ";
      continue;
    }
    if (mode === "block") {
      if (char === "*" && next === "/") { mode = "code"; out += "  "; i++; }
      else out += char === "\n" ? "\n" : " ";
      continue;
    }
    out += char;
    if (char === "\\" && i + 1 < source.length) { i++; out += source[i]; continue; }
    if ((mode === "single" && char === "'") || (mode === "double" && char === '"')
      || (mode === "template" && char === String.fromCharCode(96))) mode = "code";
  }
  return out;
}

function maskJsNonExecutable(source: string): string {
  let mode: "code" | "line" | "block" | "single" | "double" | "template" = "code";
  let out = "";
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const next = source[i + 1];
    if (mode === "code") {
      if (char === "/" && next === "/") { mode = "line"; out += "  "; i++; continue; }
      if (char === "/" && next === "*") { mode = "block"; out += "  "; i++; continue; }
      if (char === "'") { mode = "single"; out += " "; continue; }
      if (char === '"') { mode = "double"; out += " "; continue; }
      if (char === String.fromCharCode(96)) { mode = "template"; out += " "; continue; }
      out += char;
      continue;
    }
    if (mode === "line") {
      if (char === "\n") { mode = "code"; out += "\n"; }
      else out += " ";
      continue;
    }
    if (mode === "block") {
      if (char === "*" && next === "/") { mode = "code"; out += "  "; i++; }
      else out += char === "\n" ? "\n" : " ";
      continue;
    }
    if (char === "\\") {
      out += " ";
      if (i + 1 < source.length) { i++; out += source[i] === "\n" ? "\n" : " "; }
      continue;
    }
    if ((mode === "single" && char === "'") ||
        (mode === "double" && char === '"') ||
        (mode === "template" && char === String.fromCharCode(96))) {
      mode = "code"; out += " "; continue;
    }
    if (char === "\n" && mode !== "template") { mode = "code"; out += "\n"; continue; }
    out += char === "\n" ? "\n" : " ";
  }
  return out;
}

export function scanApiFiles(files: RepositoryFile[]): Finding[] {
  const findings: Finding[] = [];

  // Process the supplied migrations in file order. A CREATE TABLE without RLS
  // is not a surviving vulnerability if a later supplied migration enables RLS
  // or drops the table. For bounded source subsets this only represents the
  // provided evidence, NOT the complete live database migration state.
  const sqlFiles = files.filter(f => /\.sql$/i.test(f.path))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const states = new Map<string, { filePath: string; line: number; enabled: boolean; name: string }>();
  // A monorepo can contain multiple independent projects, each with a
  // migrations/ directory. Never let one project's ALTER/DROP conceal a
  // separate project's unprotected table with the same SQL name.
  const lineage = (p: string) => {
    const normalized = p.replace(/\\/g, "/");
    const marker = /(^|\/)migrations?\//ig;
    const found = [...normalized.matchAll(marker)].at(-1);
    return found ? normalized.slice(0, (found.index ?? 0) + found[0].length)
      : normalized.slice(0, normalized.lastIndexOf("/") + 1);
  };
  const sqlIdentifier = (quoted: string | undefined, bare: string | undefined, fallback = "public") => {
    if (quoted !== undefined) return quoted.replace(/""/g, '"');
    return (bare ?? fallback).toLowerCase();
  };
  // PostgreSQL folds unquoted identifiers to lowercase but preserves quoted
  // identifier case. Keeping the two forms distinct prevents "Notes" and
  // notes from sharing one synthetic RLS state.
  const tableDdl = /\b(create\s+table\s+(?:if\s+not\s+exists\s+)?|drop\s+table\s+(?:if\s+exists\s+)?|alter\s+table\s+(?:if\s+exists\s+)?)(?:(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))\s*\.\s*)?(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))/gi;
  // Only schemas exposed by the standard Supabase API are assumed reachable by
  // untrusted API callers. Internal schemas such as auth and extensions are not
  // automatically reported. Custom exposed schemas require project API config,
  // which is outside this bounded static inference.
  const automaticallyExposedSchemas = new Set(["public", "storage"]);
  for (const file of sqlFiles) {
    const sql = stripSqlComments(file.content);
    for (const match of sql.matchAll(tableDdl)) {
      const schema = sqlIdentifier(match[2], match[3]);
      const table = sqlIdentifier(match[4], match[5]);
      if (!automaticallyExposedSchemas.has(schema)) continue;
      const id = lineage(file.path) + "\u0000" + schema + "." + table;
      const action = match[1].trim().toLowerCase();
      const line = lineAt(file.content, match.index ?? 0);
      if (action.startsWith("create")) {
        states.set(id, { filePath: file.path, line, enabled: false, name: id });
      } else if (action.startsWith("drop")) {
        states.delete(id);
      } else {
        const state = states.get(id);
        if (!state) continue;
        const afterName = sql.slice((match.index ?? 0) + match[0].length);
        if (/^\s+enable\s+row\s+level\s+security\b/i.test(afterName)) state.enabled = true;
        if (/^\s+disable\s+row\s+level\s+security\b/i.test(afterName)) state.enabled = false;
      }
    }
  }
  for (const state of states.values()) {
    if (!state.enabled) findings.push(finding(
      `rls-${state.filePath}-${state.line}`,
      "Critical",
      `No RLS enable statement found for "${state.name}" in scanned migrations`,
      `Table ${state.name} is created without a surviving ENABLE ROW LEVEL SECURITY statement in supplied SQL files. Full migration history, grants and live state must be checked before claiming exposure.`,
      state.filePath, state.line, "rls",
    ));
  }

  // Parse individual schema-qualified function bodies, not the "public" schema.
  // This handles dollar-quoted PL/pgSQL and SQL bodies; other body forms are
  // unclassified rather than misreported as confirmed unprotected RPCs.
  for (const file of sqlFiles) {
    const sql = stripSqlComments(file.content);
    const starts = [...sql.matchAll(/\bcreate\s+(?:or\s+replace\s+)?function\s+((?:(?:"[A-Za-z_][\w$]*"|[A-Za-z_][\w$]*)\s*\.\s*)?(?:"[A-Za-z_][\w$]*"|[A-Za-z_][\w$]*))\s*\(/gi)];
    for (let i = 0; i < starts.length; i++) {
      const match = starts[i];
      const stop = starts[i + 1]?.index ?? sql.length;
      const declaration = sql.slice(match.index ?? 0, stop).slice(0, 30000);
      const as = /\bas\s+(\$[A-Za-z_0-9]*\$)/i.exec(declaration);
      if (!as) continue;
      const startBody = (as.index ?? 0) + as[0].length;
      const endBody = declaration.indexOf(as[1], startBody);
      if (endBody < 0) continue;
      const header = declaration.slice(0, as.index);
      const suffix = declaration.slice(endBody + as[1].length).split(";")[0];
      if (!/\bsecurity\s+definer\b/i.test(header + " " + suffix)) continue;
      // A trigger-returning function is not an ordinary callable PostgREST RPC.
      if (/\breturns\s+trigger\b/i.test(header)) continue;
      const body = declaration.slice(startBody, endBody);
      // PL/pgSQL commonly binds auth.uid() into a local UUID and refuses a
      // null user before doing privileged work. Recognize that guard without
      // claiming that it authorizes arbitrary cross-tenant operations.
      const uidBinding = /\b([A-Za-z_]\w*)\s+(?:uuid|text)\s*:=\s*auth\.uid\s*\(\s*\)/i.exec(body);
      const rejectsMissingUid = Boolean(uidBinding &&
        new RegExp("\\bif\\s+" + uidBinding[1] +
          "\\s+is\\s+null\\s+then\\s+raise\\s+exception\\b", "i").test(body));
      const guarded = /\b(?:where|if|and|or|using|with\s+check)\b[\s\S]{0,240}\bauth\.(?:uid|jwt)\s*\(/i.test(body) ||
        /\bif\s+(?:not\s+)?(?:public\.)?is_[A-Za-z_]*(?:admin|owner|member|authorized)\s*\([^)]*\)\s+then[\s\S]{0,300}\braise\s+exception\b/i.test(body) ||
        rejectsMissingUid;
      const line = lineAt(file.content, match.index ?? 0);
      // Authenticated does not mean authorized to move someone else's rows.
      // Keep sensitive data-recovery code visible without falsely saying it
      // lacks an authentication guard.
      const transfersOwners =
        /\bupdate\s+(?:public\.)?[A-Za-z_]\w*\s+set\s+owner_id\s*=\s*[A-Za-z_]\w*\s+where\s+owner_id\s*=\s*[A-Za-z_]\w*/i.test(body) &&
        /\bfrom\s+(?:public\.)?profiles\b/i.test(body) &&
        /\bauth\.uid\s*\(/i.test(body);
      if (transfersOwners && guarded) {
        findings.push(finding(
          "tenant-recovery-" + file.path + "-" + line, "High",
          "Privileged account recovery transfers ownership between users",
          "A SECURITY DEFINER function checks authentication but transfers existing data to a different owner using profile records. Review verified-email trust, profile editability, effective EXECUTE grants and concurrent recovery before treating this as safe; this is not proof of exploitability.",
          file.path, line, "privileged_account_recovery",
        ));
        continue;
      }
      // An authenticated SECURITY DEFINER function must not upgrade another
      // account just because auth.uid() is non-null. This is a review lead,
      // not a claim that RPC EXECUTE grants make it exploitable.
      const explicitAdminGuard = /\bif\s+(?:not\s+)?(?:public\.)?is_[A-Za-z_]*(?:admin|owner|authorized)\s*\([^)]*\)\s+then[\s\S]{0,300}\braise\s+exception\b/i.test(body);
      const suspiciousEntitlementUpdate = [...body.matchAll(/\bupdate\s+(?:public\.)?usage\s+set\s+([^;]{0,700})/gi)]
        .some(update => {
          const statement = update[1];
          if (!/\bplan\s*=\s*'pro'/i.test(statement)) return false;
          const target = /\bwhere\s+(?:(?:[A-Za-z_]\w*)\.)?(?:owner|user_id)\s*=\s*([A-Za-z_]\w*)\b/i.exec(statement)?.[1] ?? "";
          if (!/^(?:p_|param_|input_|target_)(?:target_)?(?:user|owner|account|id)[A-Za-z0-9_]*$/i.test(target)) return false;
          // The matched parameter is an identifier, so it is already safe to
          // embed in a bounded RegExp. Owner == auth.uid() is not vulnerable.
          const directBinding = new RegExp("\\b" + target + "\\s*(?:=|is\\s+not\\s+distinct\\s+from)\\s*auth\\.uid\\s*\\(", "i").test(body) ||
            new RegExp("\\bauth\\.uid\\s*\\(\\s*\\)\\s*=\\s*" + target + "\\b", "i").test(body);
          const rejectedCrossAccount = new RegExp(
            "\\bif\\s+" + target + "\\s*(?:<>|!=)\\s*auth\\.uid\\s*\\(\\s*\\)\\s+then[\\s\\S]{0,220}\\braise\\s+exception\\b",
            "i").test(body);
          return !directBinding && !rejectedCrossAccount && !explicitAdminGuard;
        });
      if (suspiciousEntitlementUpdate) {
        findings.push(finding(
          "entitlement-write-" + file.path + "-" + line, "High",
          "Privileged subscription grant may target another account",
          "A SECURITY DEFINER function sets usage.plan to Pro using a caller-supplied owner parameter. A login check does not bind that target to auth.uid(). Verify actual function EXECUTE grants, independent admin authorization and deployed migration state before asserting exploitability.",
          file.path, line, "privileged_entitlement_write",
        ));
        continue;
      }
      if (guarded) continue;
      const funcName = match[1].split(".").at(-1)?.replaceAll('"', "") ?? match[1];
      findings.push(finding(
        "rpc-" + file.path + "-" + line, "High",
        'SECURITY DEFINER function "' + funcName + '" lacks a detected in-body authorization guard',
        "No recognizable in-body access check was found. Verify actual EXECUTE grants, trigger/RPC reachability, and deployed migration state before asserting exploitability.",
        file.path, line, "unprotected_rpc",
      ));
    }
  }

  // RLS restricts rows, not columns. An unrestricted authenticated UPDATE
  // grant plus owner-only profile RLS may permit role self-promotion if a
  // privileged admin function trusts that role. Separate migration roots
  // never contribute evidence to one another.
  type ProfilePolicy = {
    command: string;
    roles: string[];
    permissive: boolean;
    usingExpression: string;
    checkExpression: string;
  };
  type GrantEvidence = { path: string; line: number };
  const profileScopes = new Map<string, {
    tableUpdateGrants: Map<string, GrantEvidence>;
    roleColumnUpdateGrants: Map<string, GrantEvidence>;
    policies: Map<string, ProfilePolicy>;
    usesPlatformAdmin: boolean;
    checksAdminRole: boolean;
  }>();
  const profilePolicyPattern = /\b(create|alter|drop)\s+policy\s+(?:if\s+exists\s+)?(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))\s+on\s+(?:(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))\s*\.\s*)?(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))(?=\s|;)([^;]*);/gi;
  for (const file of sqlFiles) {
    const sql = stripSqlComments(file.content);
    const key = lineage(file.path);
    const state = profileScopes.get(key) ?? {
      tableUpdateGrants: new Map<string, GrantEvidence>(),
      roleColumnUpdateGrants: new Map<string, GrantEvidence>(),
      policies: new Map<string, ProfilePolicy>(),
      usesPlatformAdmin: false,
      checksAdminRole: false,
    };
    for (const policy of sql.matchAll(profilePolicyPattern)) {
      const schema = sqlIdentifier(policy[4], policy[5]);
      const table = sqlIdentifier(policy[6], policy[7]);
      if (schema !== "public" || table !== "profiles") continue;

      const policyName = sqlIdentifier(policy[2], policy[3], "");
      const action = policy[1].toLowerCase();
      const tail = policy[8] ?? "";
      if (action === "drop") {
        state.policies.delete(policyName);
        continue;
      }

      if (action === "alter") {
        const existing = state.policies.get(policyName);
        if (!existing) continue;

        // ALTER POLICY replaces only clauses it explicitly names.
        // Omitted TO / USING / WITH CHECK clauses retain their old values.
        const rename = /^\s*rename\s+to\s+(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))\s*$/i.exec(tail);
        if (rename) {
          const renamed = sqlIdentifier(rename[1], rename[2], "");
          state.policies.delete(policyName);
          state.policies.set(renamed, existing);
          continue;
        }

        const roleClause = /\bto\s+((?:"(?:""|[^"])*"|[A-Za-z_][A-Za-z0-9_$]*)(?:\s*,\s*(?:"(?:""|[^"])*"|[A-Za-z_][A-Za-z0-9_$]*))*)/i.exec(tail)?.[1];
        if (roleClause !== undefined) {
          existing.roles = roleClause.split(",").map((role) => {
            const value = role.trim();
            const quoted = /^"((?:""|[^"])*)"$/.exec(value);
            const bare = /^([A-Za-z_][A-Za-z0-9_$]*)$/.exec(value);
            return sqlIdentifier(quoted?.[1], bare?.[1], "");
          });
        }
        const usingMatch = /\busing\s*\(([^)]*)\)/i.exec(tail);
        const checkMatch = /\bwith\s+check\s*\(([^)]*)\)/i.exec(tail);
        if (usingMatch) existing.usingExpression = usingMatch[1];
        if (checkMatch) existing.checkExpression = checkMatch[1];
        state.policies.set(policyName, existing);
        continue;
      }

      const command = /\bfor\s+(all|select|insert|update|delete)\b/i.exec(tail)?.[1]?.toLowerCase() ?? "all";
      const roleClause = /\bto\s+((?:"(?:""|[^"])*"|[A-Za-z_][A-Za-z0-9_$]*)(?:\s*,\s*(?:"(?:""|[^"])*"|[A-Za-z_][A-Za-z0-9_$]*))*)/i.exec(tail)?.[1];
      const roles = roleClause
        ? roleClause.split(",").map((role) => {
            const value = role.trim();
            const quoted = /^"((?:""|[^"])*)"$/.exec(value);
            const bare = /^([A-Za-z_][A-Za-z0-9_$]*)$/.exec(value);
            return sqlIdentifier(quoted?.[1], bare?.[1], "");
          })
        : ["public"];
      const usingExpression = /\busing\s*\(([^)]*)\)/i.exec(tail)?.[1] ?? "";
      // PostgreSQL defaults WITH CHECK to USING for ALL/UPDATE policies.
      const checkExpression = /\bwith\s+check\s*\(([^)]*)\)/i.exec(tail)?.[1] ?? usingExpression;
      const permissive = !/\bas\s+restrictive\b/i.test(tail);
      state.policies.set(policyName, { command, roles, permissive, usingExpression, checkExpression });
    }
    // Table-wide UPDATE and a column-only UPDATE grant on "role" are both
    // sufficient privileges for self-promotion when effective RLS policies
    // permit the row update. Track both privilege forms independently.
    const profileGrantPattern = /\b(grant|revoke)\s+(all(?:\s+privileges)?|update(?:\s*\(([^)]*)\))?)\s+on\s+(?:table\s+)?(?:(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))\s*\.\s*)?(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))\s+(?:to|from)\s+((?:"(?:""|[^"])*"|[A-Za-z_][A-Za-z0-9_$]*)(?:\s*,\s*(?:"(?:""|[^"])*"|[A-Za-z_][A-Za-z0-9_$]*))*)\s*;/gi;
    for (const grant of sql.matchAll(profileGrantPattern)) {
      const schema = sqlIdentifier(grant[4], grant[5]);
      const table = sqlIdentifier(grant[6], grant[7]);
      if (schema !== "public" || table !== "profiles") continue;
      const grantees = grant[8].split(",").map((role) => {
        const value = role.trim();
        const quoted = /^"((?:""|[^"])*)"$/.exec(value);
        const bare = /^([A-Za-z_][A-Za-z0-9_$]*)$/.exec(value);
        return sqlIdentifier(quoted?.[1], bare?.[1], "");
      }).filter((role) => role === "authenticated" || role === "public");
      if (grantees.length === 0) continue;
      const action = grant[1].toLowerCase();
      const privilege = grant[2].trim();
      const columns = grant[3];
      const evidence = { path: file.path, line: lineAt(file.content, grant.index ?? 0) };
      const tableUpdate = /^all(?:\s+privileges)?$/i.test(privilege) ||
        (/^update\b/i.test(privilege) && columns === undefined);
      const roleColumnUpdate = /^update\b/i.test(privilege) && columns !== undefined &&
        columns.split(",").some((column) => {
          const value = column.trim();
          const quoted = /^"((?:""|[^"])*)"$/.exec(value);
          const bare = /^([A-Za-z_][A-Za-z0-9_$]*)$/.exec(value);
          return sqlIdentifier(quoted?.[1], bare?.[1], "") === "role";
        });
      for (const grantee of grantees) {
        const tableGrants = state.tableUpdateGrants;
        const roleGrants = state.roleColumnUpdateGrants;
        if (tableUpdate) {
          if (action === "revoke") tableGrants.delete(grantee);
          else tableGrants.set(grantee, evidence);
        } else if (roleColumnUpdate) {
          if (action === "revoke") roleGrants.delete(grantee);
          else roleGrants.set(grantee, evidence);
        }
      }
    }
    // These signals can be split across migration files in the same lineage.
    // Keep them independently so a helper definition and the role comparison
    // are not required to appear in one physical SQL file.
    if (/\bis_platform_admin\s*\(/i.test(sql)) state.usesPlatformAdmin = true;
    if (/\brole\s*=\s*'admin'/i.test(sql)) state.checksAdminRole = true;
    profileScopes.set(key, state);
  }
  for (const state of profileScopes.values()) {
    const survivingPolicies = [...state.policies.values()].filter((policy) =>
      (policy.command === "all" || policy.command === "update")
      && policy.roles.some((role) => role === "public" || role === "authenticated"));
    // Two policy shapes create the role-promotion risk:
    // (1) owner-scoped WITH CHECK (auth.uid() and no role constraint), and
    // (2) an unconditional permissive WITH CHECK (true).
    // ALTER POLICY may widen USING while preserving WITH CHECK, so do not
    // require auth.uid() to remain in both expressions.
    const hasOwnerScopedCheck = survivingPolicies.some((policy) =>
      policy.permissive
      && /\bauth\.uid\s*\(/i.test(policy.checkExpression)
      && !/\brole\b/i.test(policy.checkExpression));
    const hasUnconditionalPermissiveCheck = survivingPolicies.some((policy) =>
      policy.permissive && /^\s*true\s*$/i.test(policy.checkExpression));
    const grantEvidence = [...state.tableUpdateGrants.values(), ...state.roleColumnUpdateGrants.values()][0];
    if (!grantEvidence || (!hasOwnerScopedCheck && !hasUnconditionalPermissiveCheck) || !(state.usesPlatformAdmin && state.checksAdminRole)) continue;
    const additionalPolicyNote = hasOwnerScopedCheck
      ? " An owner-scoped WITH CHECK policy is present; RLS restricts resulting rows, not columns."
      : " An unconditional permissive WITH CHECK policy is present; PostgreSQL OR-combines permissive policies.";

    findings.push(finding(
      "role-self-promotion-" + grantEvidence.path + "-" + grantEvidence.line,
      "High",
      "Profile self-update may permit promotion to an administrative role",
      "An authenticated table-wide UPDATE grant or a column-level UPDATE grant on the role column, an owner-scoped self-update policy and a role-trusting admin helper appear together." + additionalPolicyNote + " Check effective column privileges, remaining restrictive policies and deployed migration order before confirming the escalation.",
      grantEvidence.path, grantEvidence.line, "role_self_promotion",
    ));
  }

  for (const file of files.filter((f) => /\.(?:[cm]?[jt]sx?)$/i.test(f.path))) {
    const serviceRoleUsage = /(?:process\.env\.[A-Z0-9_]*SERVICE_ROLE_KEY|import\.meta\.env\.[A-Z0-9_]*SERVICE_ROLE_KEY|(?:window|globalThis)\.__ENV\.[A-Z0-9_]*SERVICE_ROLE_KEY|Deno\.env\.get\(\s*["'][^"']*SERVICE_ROLE_KEY[^"']*["']\)|createClient\s*\([\s\S]{0,500}(?:service[_-]?role|SERVICE_ROLE_KEY))/gi;
    for (const match of file.content.matchAll(serviceRoleUsage)) {
      const line = lineAt(file.content, match.index ?? 0);
      if (/(^|\/)api\/|(^|\/)server\/|(^|\/)middleware\.|\.server\./i.test(file.path)) continue;
      // A shared utils/ module containing a server-side admin credential is NOT
      // automatically a browser bundle leak. Keep it visible as a High review
      // lead, reserve Critical for explicit client-bound source. A client import
      // graph / emitted build is still required to confirm actual disclosure.
      const browserBound = /^\s*["']use client["']\s*;?/m.test(file.content.slice(0, 400)) ||
        /(^|\/)(?:components|client|hooks)\//i.test(file.path) ||
        /\.client\.[cm]?[jt]sx?$/i.test(file.path) ||
        /(?:window|globalThis)\.__ENV\./.test(match[0]) ||
        /import\.meta\.env\./.test(match[0]);
      findings.push(finding(
        `service-role-${file.path}-${line}`,
        browserBound ? "Critical" : "High",
        browserBound
          ? "Service-role credential referenced in browser-targeted source"
          : "Service-role credential referenced in a shared module; check import boundary",
        browserBound
          ? "A browser-targeted module references a service-role credential. Verify whether the credential is embedded in client bundles and whether the path is reachable."
          : "This may be a legitimate server-only Supabase admin helper. Inspect imports, build output and public environment exposure before claiming a client secret leak.",
        file.path, line, "service_role_client",
      ));
    }

    // Calling Map.delete/Set.delete is not a database write. Find the first
    // actual candidate mutation instead of blindly taking any .delete().
    // This is important for webhook routes staging in-memory subscriptions.
    const write = [...file.content.matchAll(/\.(?:insert|update|delete|upsert)\s*\(/gi)]
      .find(candidate => {
        const beforeCandidate = file.content.slice(0, candidate.index ?? 0);
        const receiver = /([A-Za-z_$][\w$]*)\s*$/.exec(beforeCandidate)?.[1] ?? "";
        if (!receiver) return true;
        const declaredCollection = new RegExp(
          "\\b(?:const|let|var)\\s+" + receiver +
          "\\s*(?::[^=\\n]+)?=\\s*new\\s+(?:Map|Set)\\b", "i").test(file.content);
        return !declaredCollection;
      })?.index ?? -1;
    if (write >= 0 && /(?:^|\/)app\/(?:\([^/]+\)\/)*api(?:\/[^/]+)*\/route\.[cm]?tsx?$/i.test(file.path)) {
      const before = file.content.slice(0, write);
      // Recognize a locally checked, awaited authorization guard without trusting
      // comments, unguarded calls, or an unrelated middleware filename.
      // Exclude quoted source from the heuristic: a string containing
      // 'if (!session) return' must not be mistaken for an auth check.
      const activeBeforeWrite = maskJsNonExecutable(before);
      // A call to getUser/getServerSession is NOT authorization by itself.
      // Require a checked, explicitly denying branch before the mutation.
      // This is intentionally conservative: custom middleware may still need
      // human review, and absence of this finding is not proof of auth.
      // Only a direct immediate rejection (or one in a simple braced block)
      // counts as proof of denial. A return hidden in a nested conditional or
      // callback must NOT clear an unauthenticated-write finding.
      const authorizedValue = /\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?(?:requireAuth\s*\([^)]*\)|requireUser\s*\([^)]*\)|auth\.getUser\s*\([^)]*\)|getServerSession\s*\([^)]*\)|session\.user)\s*;/g;
      let protectedByGuard = false;
      for (const guard of activeBeforeWrite.matchAll(authorizedValue)) {
        const variable = guard[1].replaceAll('$', '\\$');
        const checkedVariable = guard[0].includes('auth.getUser')
          ? variable + String.raw`\.data\.user` : variable;
        const denial = new RegExp('\\bif\\s*\\(\\s*!\\s*' + checkedVariable +
          '\\s*\\)\\s*(?:\\{\\s*)?(?:return|throw)\\b');
        if (denial.test(activeBeforeWrite.slice((guard.index ?? 0) + guard[0].length))) {
          protectedByGuard = true;
          break;
        }
      }
      if (!protectedByGuard) {
        // A verified source comparison (pinned ArnasDon/wacrm) exposed routes
        // that await requireRole from a server-side account-auth module.
        // Treat that as a contextual review lead, NOT as a proved missing
        // login check, and do not entirely suppress a possible vulnerability.
        // Calls to unrelated helpers or in another route must remain High.
        const importedAccountRole = /\bimport\s*\{[^}]*\brequireRole\b[^}]*\}\s*from\s*['"]@\/lib\/auth\/account['"]/m.test(file.content);
        const handlers = [...activeBeforeWrite.matchAll(/\bexport\s+(?:async\s+function\s+(?:GET|POST|PUT|PATCH|DELETE)\s*\(|const\s+(?:GET|POST|PUT|PATCH|DELETE)\s*=)/g)];
        const lastHandler = handlers.at(-1)?.index ?? -1;
        const beforeInHandler = lastHandler >= 0 ? activeBeforeWrite.slice(lastHandler) : "";
        const awaitedRoleHelper = importedAccountRole && /\bawait\s+requireRole\s*\(/.test(beforeInHandler);
        // Signed provider webhooks must not require a signed-in user. They
        // authenticate the provider with a signature instead. Keep a review
        // warning when the verifier and mutation are in the same handler.
        const webhookPath = /(?:^|\/)(?:webhooks?\/stripe|stripe\/webhook)\/route\.[cm]?tsx?$/i.test(file.path);
        const signedWebhook = webhookPath && /\bstripe\.webhooks\.constructEvent\s*\(/.test(beforeInHandler);
        const contextualGuard = awaitedRoleHelper || signedWebhook;
        const line = lineAt(file.content, write);
        findings.push(finding(
          "write-" + file.path + "-" + line,
          contextualGuard ? "Medium" : "High",
          awaitedRoleHelper
            ? "Database write follows an imported role guard; verify its implementation"
            : signedWebhook
              ? "Database write follows Stripe signature verification; review webhook trust"
              : "Database write is missing an auth check",
          awaitedRoleHelper
            ? "The handler awaits requireRole imported from an account-auth module before the write. Inspect the imported helper, throw/deny behavior, route boundaries and database RLS before claiming an unauthenticated mutation. This warning is retained for manual review."
            : signedWebhook
              ? "A Stripe webhook signature-verification call precedes the mutation. Confirm invalid signatures abort the handler, the signed object controls the write target and replay is handled. This is not evidence of a missing browser login."
              : "This API route writes to the database without a detected authentication check before the write.",
          file.path, line, "unauthenticated_write",
        ));
      }
    }
  }

  // Detect JWT signing keys separately so callers get a stable, rule-specific
  // result. Match the original source for literal values, but use the lexical
  // mask to reject candidates inside comments or quoted strings. This is a
  // bounded source heuristic, not an AST or runtime proof. Never emit values.
  for (const file of files.filter(f => /\.[cm]?[jt]sx?$/i.test(f.path))) {
    const executable = maskJsNonExecutable(file.content);
    const jwtAssignments = [
      /\b(?:const|let|var)\s+(JWT_SECRET|JWT_SIGNING_KEY|jwtSecret)\s*(?::\s*[^=;\r\n]+)?=\s*(["'])([^"'\r\n]{16,256})\2/g,
      /\b(JWT_SECRET|JWT_SIGNING_KEY)\s*:\s*(["'])([^"'\r\n]{16,256})\2/g,
    ];
    for (const pattern of jwtAssignments) {
      for (const match of file.content.matchAll(pattern)) {
        const identifier = match[1];
        const valueOffset = match[0].indexOf(match[2]);
        const activeDeclaration = executable.slice(match.index ?? 0, (match.index ?? 0) + valueOffset);
        if (!activeDeclaration.includes(identifier)) continue;
        const literal = match[3].trim();
        if (/^(?:example|placeholder|changeme|replace|your_|dummy|fake|not_a_secret|test_only)/i.test(literal)) continue;
        const line = lineAt(file.content, match.index ?? 0);
        findings.push(finding(
          "jwt-secret-" + file.path + "-" + line,
          "High",
          "JWT signing secret is hardcoded in source",
          "A JWT signing key name is assigned a long string literal in source. This static heuristic does not prove runtime use; move real signing material to protected server-side key management and rotate any key that may have been exposed. The literal is intentionally excluded from this finding.",
          file.path, line, "hardcoded_jwt_secret" as Finding["check"],
        ));
      }
    }
    // Recognize straightforward compile-time concatenation as a literal secret
    // too. The value is used only for placeholder checks and never reported.
    const joinedJwtAssignments = /\b(?:const|let|var)\s+(JWT_SECRET|JWT_SIGNING_KEY|jwtSecret)\s*(?::\s*[^=;\r\n]+)?=\s*(["'])([^"'\r\n]{8,128})\2\s*\+\s*(["'])([^"'\r\n]{8,128})\4/g;
    for (const match of file.content.matchAll(joinedJwtAssignments)) {
      const identifier = match[1];
      const valueOffset = match[0].indexOf(match[2]);
      const activeDeclaration = executable.slice(match.index ?? 0, (match.index ?? 0) + valueOffset);
      const literal = (match[3] + match[5]).trim();
      if (!activeDeclaration.includes(identifier) || literal.length < 16
        || /^(?:example|placeholder|changeme|replace|your_|dummy|fake|not_a_secret|test_only)/i.test(literal)) continue;
      const line = lineAt(file.content, match.index ?? 0);
      findings.push(finding(
        "jwt-secret-" + file.path + "-" + line,
        "High",
        "JWT signing secret is hardcoded in source",
        "A JWT signing key name is assigned concatenated string literals in source. This static heuristic does not prove runtime use; move real signing material to protected server-side key management and rotate any key that may have been exposed. The literal is intentionally excluded from this finding.",
        file.path, line, "hardcoded_jwt_secret" as Finding["check"],
      ));
    }
    const encodedJwtAssignments = /\b(?:const|let|var)\s+(JWT_SECRET|JWT_SIGNING_KEY|jwtSecret)\s*(?::\s*[^=;\r\n]+)?=\s*(?:Buffer\.from|atob)\s*\(\s*(["'])([A-Za-z0-9+/_=-]{24,512})\2/g;
    for (const match of file.content.matchAll(encodedJwtAssignments)) {
      const identifier = match[1];
      const valueOffset = match[0].indexOf(match[2]);
      const activeDeclaration = executable.slice(match.index ?? 0, (match.index ?? 0) + valueOffset);
      const decoded = Buffer.from(match[3], 'base64').toString('utf8').trim();
      if (!activeDeclaration.includes(identifier) || decoded.length < 16
        || /^(?:example|placeholder|changeme|replace|your_|dummy|fake|not_a_secret|test_only)/i.test(decoded)) continue;
      const line = lineAt(file.content, match.index ?? 0);
      findings.push(finding(
        "jwt-secret-" + file.path + "-" + line,
        "High",
        "JWT signing secret is encoded in source",
        "A JWT signing key is initialized from an encoded source literal. Encoding does not protect a committed signing secret; use protected server-side key management and rotate any key that may have been exposed. The literal is intentionally excluded from this finding.",
        file.path, line, "hardcoded_jwt_secret" as Finding["check"],
      ));
    }
  }

  // Detect provider credentials and sensitive assignments in JavaScript,
  // TypeScript and Python. These bounded heuristics deliberately emit only
  // file/line/check metadata; credential values are never returned.
  for (const file of files.filter(f => /\.(?:[cm]?[jt]sx?|py)$/i.test(f.path))) {
    const python = /\.py$/i.test(file.path);
    const source = maskSourceComments(file.content, python);
    // Only flag a direct default middleware call from the cors package.
    // Preserve offsets and ignore examples in comments and strings.
    if (!python && source.includes("cors")) {
      const executable = maskJsNonExecutable(source);
      const imports = /(?:\bimport\s+cors\s+from\s*|\b(?:const|let|var)\s+cors\s*=\s*require\s*\(\s*)["']cors["']/g;
      const bound = Array.from(source.matchAll(imports)).some(m => executable.startsWith("cors", m.index + m[0].indexOf("cors")));
      if (bound) {
        for (const m of executable.matchAll(/\b(?:app|router|server)\s*\.\s*use\s*\(\s*cors\s*\(/g)) {
          const start = m.index + m[0].length;
          if (!/^\s*\)/.test(source.slice(start, start + 256))) continue;
          const line = lineAt(file.content, m.index + m[0].indexOf("cors"));
          findings.push(finding("cors-default-" + file.path + "-" + line, "Medium",
            "Review default CORS middleware", "The default cors policy allows any origin. Confirm the routes are intended for public cross-origin reads.",
            file.path, line, "cors_wildcard"));
        }
      }
    }
    const reportedLines = new Set<number>();
    const reportSecret = (offset: number) => {
      const line = lineAt(file.content, offset);
      if (reportedLines.has(line)) return;
      reportedLines.add(line);
      findings.push(finding(
        "static-auth-" + file.path + "-" + line,
        "High",
        "Provider or authentication credential is hardcoded in source",
        "A provider credential or sensitive key/password assignment was detected in source. Review whether it is active, remove it from source and rotate it without exposing its value in findings.",
        file.path, line, "hardcoded_secret",
      ));
    };
    const providerPatterns = [
      /\bsk_live_[A-Za-z0-9]{10,}\b/g,
      /\bsk-proj-[A-Za-z0-9_-]{16,}\b/g,
      /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
      /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
      /\bxox[baprs]-[A-Za-z0-9-]{15,}\b/g,
      /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g,
      /\bAC[0-9a-f]{32}\b/gi,
    ];
    for (const pattern of providerPatterns) {
      for (const match of source.matchAll(pattern)) reportSecret(match.index ?? 0);
    }
    // An AWS access key ID identifies a credential pair. It cannot sign a request alone.
    for (const match of source.matchAll(/\b(?:AWS_ACCESS_KEY_ID|aws_access_key_id|awsAccessKeyId|accessKeyId|awsKey|aws_key|AWS_KEY)\s*[:=]\s*(["'])(?:AKIA|ASIA)[A-Z0-9]{16}\1/g)) {
      const line = lineAt(file.content, match.index ?? 0);
      if (reportedLines.has(line)) continue;
      findings.push(finding(
        "static-aws-id-" + file.path + "-" + line, "Medium",
        "AWS access key identifier is hardcoded in source",
        "Review how the corresponding secret is provisioned. Use the runtime credential provider and investigate any exposure of the paired secret.",
        file.path, line, "hardcoded_secret",
      ));
      reportedLines.add(line);
    }
    // Covers declarations (API_KEY/SECRET), lower-case names (stripeKey),
    // object properties (apiKey) and Python attributes (stripe.api_key).
    const sensitiveAssignment = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:=|:)\s*(['"])([^'"\r\n]{4,512})\2/gi;
    for (const match of source.matchAll(sensitiveAssignment)) {
      const identifier = match[1];
      // JWT signing keys have a dedicated detector and narrow independent
      // verifier. Avoid emitting a duplicate generic-secret finding for them.
      if (/^jwt[_-]?(?:secret|signing[_-]?key)$/i.test(identifier)) continue;
      const normalizedIdentifier = identifier
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .toLowerCase().replace(/[^a-z0-9]+/g, "_");
      // Match complete sensitive identifier components, not incidental
      // substrings (e.g. compassLabels, secretaryEmail, bypassToken).
      if (!/(?:^|_)(?:api_?key|api_?token|secret|password|pass|access_?token|auth_?token|private_?key|stripe_?key|openai_?key)(?:_|$)/i.test(normalizedIdentifier)) continue;
      const literal = match[3].trim();
      if (/^(?:example|placeholder|changeme|replace|your_|dummy|fake|not_a_secret|test_only|test_secret)/i.test(literal)) continue;
      const providerLike = /^(?:sk_live_|sk-proj-|gh[pousr]_|github_pat_|xox[baprs]-|SG\.|AC[0-9a-f]{32})/i.test(literal);
      const escapedIdentifier = identifier.replaceAll("$", "\\$");
      const compared = new RegExp(
        "(?:===|!==|==|!=)\\s*" + escapedIdentifier + "\\b|\\b"
          + escapedIdentifier + "\\s*(?:===|!==|==|!=)",
      ).test(source.slice((match.index ?? 0) + match[0].length));
      // Preserve the earlier short-password rule: short literals are reported
      // when application code explicitly compares them with request/input data.
      if (literal.length < 16 && !providerLike && !compared) continue;
      reportSecret(match.index ?? 0);
    }
  }

  for (const file of files.filter((f) => /(^|\/)\.env(?:\.(?!(?:example|sample|template)$)[\w-]+)?$/i.test(f.path))) {
    findings.push(finding(`env-${file.path}`, "Critical", "A .env file is committed to the repository", "Environment files can expose API keys, database passwords, and service credentials.", file.path, 1, "committed_env_file"));
  }

  for (const file of files.filter((f) => /(^|\/)\.env\.(?:example|sample|template)$/i.test(f.path))) {
    const patterns = [/eyJ[A-Za-z0-9_-]{20,}/g, /sk_live_[A-Za-z0-9]{10,}/g, /AKIA[0-9A-Z]{16}/g, /ghp_[A-Za-z0-9]{30,}/g];
    for (const pattern of patterns) {
      for (const match of file.content.matchAll(pattern)) {
        const line = lineAt(file.content, match.index ?? 0);
        findings.push(finding(`fake-env-${file.path}-${line}`, "High", "Real credentials in .env.example", "A credential-like value was found in a template environment file. Templates should contain placeholders only.", file.path, line, "fake_env_example"));
      }
    }
  }

  for (const file of files.filter((f) => /next\.config\.[cm]?[jt]sx?$/i.test(f.path))) {
    for (const match of file.content.matchAll(/["']Access-Control-Allow-Origin["']\s*:\s*["']\*["']/gi)) {
      const line = lineAt(file.content, match.index ?? 0);
      findings.push(finding(`cors-${file.path}-${line}`, "Medium", "CORS wildcard allows any origin", "Access-Control-Allow-Origin is configured as a wildcard.", file.path, line, "cors_wildcard"));
    }
  }

  return findings;
}

export async function scanRepositoryViaApi(repoUrl: string, githubToken?: string): Promise<ScanReport & { coverage: RepositoryReadCoverage }> {
  const { owner, repo, files, coverage } = await readRepositoryFilesWithStats(repoUrl, githubToken);
  const findings = scanApiFiles(files);
  return { repo: owner + "/" + repo, repoUrl, findings, filesScanned: files.length,
    scannedAt: new Date().toISOString(), coverage };
}
