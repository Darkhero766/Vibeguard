export type ScannerContextFinding = {
  severity: "Critical" | "High" | "Medium" | "Low";
  title: string;
  description: string;
  filePath: string;
  check: string;
};

const CREDENTIAL_CHECKS = new Set([
  "committed_env_file",
  "fake_env_example",
  "hardcoded_secret",
  "hardcoded_jwt_secret",
  "hardcoded_password",
  "hardcoded_bearer",
  "google_api_key",
  "github_token",
  "private_key",
  "database_url",
  "sendgrid_key",
  "twilio_token",
  "slack_token",
  "npm_token",
  "vercel_token",
  "netlify_token",
  "npmrc_token",
  "service_role_client",
]);

export function isTestFixturePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, "/");
  return /(^|\\/)(?:test|tests|__tests__|spec|specs|e2e|fixtures|mocks)(?:\\/|$)/i.test(normalized)
    || /\\.(?:test|spec)\\.[cm]?[jt]sx?$/i.test(normalized);
}

/**
 * File location is context, not proof that an alert is harmless. It may lower
 * non-secret Critical/High alerts from test fixtures to Medium for triage,
 * while credential/key checks always retain their original severity.
 */
export function contextualizeTestFixtureFinding<T extends ScannerContextFinding>(finding: T): T {
  if (!isTestFixturePath(finding.filePath)
    || CREDENTIAL_CHECKS.has(finding.check)
    || (finding.severity !== "Critical" && finding.severity !== "High")) {
    return finding;
  }
  return {
    ...finding,
    severity: "Medium",
    title: "[Test fixture] " + finding.title,
    description: finding.description
      + " Located in test/fixture code; this is not by itself evidence of production exposure.",
  };
}
