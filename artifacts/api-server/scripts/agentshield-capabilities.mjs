#!/usr/bin/env node
// Accurate public capability registry. Reading a file is not equivalent to
// performing a language-aware security assessment. No network or source input.
import { AGENTSHIELD_VERSION } from './agentshield-version.mjs';
export const CAPABILITIES = Object.freeze({
  schemaVersion:1,
  packageVersion:AGENTSHIELD_VERSION,
  product:'VibeSane AgentShield',
  securityGuarantee:false,
  staticScanner:{
    status:'implemented',
    codeLanguages:[
      {name:'JavaScript',extensions:['.js','.jsx','.mjs','.cjs'],coverage:'supported_heuristics',
        checks:['secrets','API authentication heuristics','unsafe SQL interpolation','selected client-side privileged key usage']},
      {name:'TypeScript',extensions:['.ts','.tsx','.mts','.cts'],coverage:'supported_heuristics',
        checks:['secrets','API authentication heuristics','unsafe SQL interpolation','selected client-side privileged key usage']},
      {name:'Python',extensions:['.py','.pyi'],coverage:'limited_pattern_heuristics_not_ast',
        checks:['selected subprocess shell=True injection patterns','request-shaped pickle deserialization','unsafe yaml.load without SafeLoader','disabled TLS verification','race-prone tempfile.mktemp','request-shaped eval/exec']},
      {name:'SQL',extensions:['.sql'],coverage:'supported_heuristics',
        checks:['Supabase RLS patterns','some policy/grant patterns']},
    ],
    configurationFormats:[
      {name:'JSON',extensions:['.json'],coverage:'pattern_based_partial'},
      {name:'YAML',extensions:['.yaml','.yml'],coverage:'pattern_based_partial'},
      {name:'Environment files',extensions:['.env','.env.*'],coverage:'pattern_based_partial'},
    ],
    partialLanguageHeuristics:{
      Go:{extensions:['.go'],checks:['selected weak-hash, path-traversal and command-injection patterns']},
      Ruby:{extensions:['.rb'],checks:['selected weak-hash, path-traversal and command-injection patterns']},
      PHP:{extensions:['.php'],checks:['selected weak-hash, path-traversal and command-injection patterns']},
      Rust:{extensions:['.rs'],checks:['selected weak-hash patterns']},
      Java:{extensions:['.java'],checks:['selected weak-hash patterns']},
    },
    unsupportedDedicatedSast:['C#','C','C++','Kotlin','Swift'],
    note:'Python, Go, Ruby, PHP, Rust and Java coverage is partial and regex-based where listed. No language in this beta has a complete compiler-aware whole-program security model.',
  },
  experimentalAst:{
    status:'opt_in_beta_package_supported',
    languages:['JavaScript','TypeScript','JSX','TSX'],
    analyses:['intra-file constructed SQL string detection','selected request-input-to-SQL-sink taint','one-hop named relative imports among selected changed files','Next.js mutation route checked-auth heuristics','SQL RLS disablement and unrestricted mutation policy heuristics'],
    excludes:['arbitrary cross-file or interprocedural flow','complete sanitizer modeling','full authorization verification','proof of exploitability'],
    shippingNote:`Bundled in unpublished ${AGENTSHIELD_VERSION} candidate; opt-in only, not in default Claude Code Stop gate.`,
  },
  ai:{
    status:'opt_in_local_advisory_only',
    sendsToLocalModel:['sanitized rule ID','severity'],
    doesNotSend:['source code','file paths','credentials','transcripts'],
    cannot:['change static verdict','suppress a finding','verify a security fix','execute remediation'],
    testStatus:'mocked local API only; real model inference not validated',
  },
  caution:'No findings means no supported risks were detected in the scanned subset; it does not guarantee security.',
});
export function printCapabilities(format='json') {
  if(format==='json') return JSON.stringify(CAPABILITIES,null,2)+'\n';
  if(format==='text') return [
    'VibeSane AgentShield coverage — NOT a security certification',
    'Code: JavaScript, TypeScript, SQL; Python has a limited regex heuristic layer',
    'Partial language heuristics: Go, Ruby, PHP, Rust, Java (selected checks only)',
    'Configuration: JSON, YAML, .env (pattern-based partial checks)',
    'Experimental: JS/TS AST + selected request-to-SQL taint (unpublished hybrid beta, opt-in only)',
    'Local AI: opt-in advisory explanations only; no independent AI detection',
    'C#, C, C++, Kotlin, Swift: no dedicated SAST support',
    'Unsupported, incomplete and unverified results must not be labeled clean.',
    '',
  ].join('\n');
  throw Error('Supported formats: json or text');
}
if(process.argv[1]?.endsWith('agentshield-capabilities.mjs')) {
  const format=process.argv[1]?process.argv[2]||'json':'json';
  try {process.stdout.write(printCapabilities(format));}
  catch {process.stdout.write(JSON.stringify({status:'error'})+'\n');process.exitCode=2;}
}

// Shared CLI and MCP remediation guidance. Use exact rule IDs only.
const guidance = {
  hardcoded_secret: {
    mitigation: 'Remove the credential from source, rotate or revoke it if it may have been exposed, and load the replacement from an approved secret manager or server-side environment.',
    avoid: 'Do not commit a replacement secret, print credentials in logs, or assume deleting the line revokes the old credential.',
    verify: 'Re-scan the changed files, inspect the relevant build output for accidental exposure, and confirm rotation/revocation with the credential owner.',
    review: 'A human must confirm credential ownership, rotation impact and downstream consumers.',
  },
  github_token: {
    mitigation: 'Revoke the exposed token, issue a least-privilege replacement, and load it from a protected secret store.',
    avoid: 'Do not paste a replacement token into source, configuration committed to Git, or agent prompts.',
    verify: 'Re-scan source and relevant build artifacts, then confirm the old token is revoked and the new token has only required scopes.',
    review: 'A human must approve token rotation and access scope.',
  },
  hardcoded_jwt_secret: {
    mitigation: 'Move JWT signing material to protected server-side key management and rotate any key that may have been exposed.',
    avoid: 'Do not generate or commit an ad-hoc replacement key or silently invalidate active sessions.',
    verify: 'Re-scan, test signing and validation in an isolated environment, and confirm the key rotation and token invalidation plan.',
    review: 'A human must review key lifecycle, session impact and rollback.',
  },
  unsafe_sql_template: {
    mitigation: 'Use parameterized queries or a trusted query builder for values. Validate dynamic identifiers against a strict allowlist.',
    avoid: 'Do not concatenate untrusted input into SQL or confuse identifier allowlisting with value parameterization.',
    verify: 'Re-scan and run approved SQL injection regression cases against a disposable database using synthetic data.',
    review: 'A human must verify query semantics, database privileges and relevant edge cases.',
  },
  unauthenticated_write: {
    mitigation: 'Enforce authentication and server-side authorization/resource ownership checks before performing the write.',
    avoid: 'Do not trust client-supplied user or tenant IDs, and do not rely on hidden UI controls as authorization.',
    verify: 'Re-scan and test both denied and permitted requests with synthetic identities and cross-tenant cases.',
    review: 'A human must review the intended authorization policy and business rules.',
  },
  service_role_client: {
    mitigation: 'Remove service-role credentials from client code and public bundles. Keep privileged operations server-side behind least-privilege authorization.',
    avoid: 'Do not merely rename a public variable or move the same privileged key into another client-exposed configuration file.',
    verify: 'Re-scan client source and build output, rotate exposed keys, and test the feature using a least-privileged test identity.',
    review: 'A human must confirm key rotation and the minimum required privileges.',
  },
  rls: {
    mitigation: 'Enable Row-Level Security where appropriate and define narrowly scoped policies for the intended user, role and tenant boundaries.',
    avoid: 'Do not enable restrictive RLS blindly or disable RLS to make an application request succeed.',
    verify: 'Re-scan and test permitted and denied reads/writes with synthetic users in a disposable database.',
    review: 'A human must review the migration and policy semantics before production use.',
  },
  rls_policy_missing: {
    mitigation: 'Review the table access model and add a narrowly scoped Row-Level Security policy for the intended operations.',
    avoid: 'Do not create an unrestricted USING(true) or WITH CHECK(true) policy without a documented public-data requirement.',
    verify: 'Test tenant isolation and unauthorized access with synthetic accounts in a disposable database.',
    review: 'A human must approve schema and access-policy changes.',
  },
};

function register(ids, mitigation, verify, avoid, review) {
  const entry = { mitigation, verify, avoid, review };
  for (const id of ids.split(' ')) {
    if (Object.hasOwn(guidance, id)) throw Error('Duplicate guidance: ' + id);
    guidance[id] = entry;
  }
}
for (const id of [
  'committed_env_file', 'fake_env_example', 'google_api_key', 'private_key', 'database_url',
  'hardcoded_password', 'hardcoded_bearer', 'sendgrid_key', 'twilio_token', 'slack_token',
  'npm_token', 'vercel_token', 'netlify_token', 'npmrc_token',
]) guidance[id] = guidance.hardcoded_secret;
for (const id of ['tainted_sql_sink', 'unsafe_sql_dataflow']) guidance[id] = guidance.unsafe_sql_template;
guidance.nextjs_mutation_auth_unverified = guidance.unauthenticated_write;

register('sql_grant_public sql_grant_anon sql_execute_public',
  'Restrict grants to the required roles, objects and operations in a reviewed migration.',
  'Check effective privileges and test both allowed and denied operations for each role in staging.',
  'Do not revoke shared privileges blindly.', 'Review inherited roles and existing consumers with the database owner.');
register('unprotected_rpc security_definer_search_path',
  'Prefer invoker rights. If elevated rights are required, restrict execution, qualify objects and use a trusted search path.',
  'Test intended and unauthorized roles against a disposable database and check function ownership.',
  'Do not rely on a client-side role check.', 'Review elevated privileges with the database owner.');
register('storage_public storage_policy_broad',
  'Separate public and private objects and scope storage policies by owner and operation.',
  'Test read, list, write and deletion with two synthetic tenants and an anonymous client.',
  'Do not make the whole bucket public to fix a single download.', 'Confirm intended public assets with their owner.');
register('privileged_account_recovery',
  'Bind recovery to the verified account and require a short-lived, single-use recovery proof.',
  'Test successful recovery, wrong-account rejection, expiry and reuse with synthetic users.',
  'Do not trust a submitted account ID alone.', 'Review session invalidation and account recovery policy.');
register('privileged_entitlement_write',
  'Derive entitlements from verified billing events and enforce account ownership on the server.',
  'Test duplicate, stale and wrong-account events in a billing sandbox.',
  'Do not accept plan or quota fields from the browser.', 'Review cancellations and retry handling with the billing owner.');
register('role_self_promotion',
  'Allowlist editable profile fields and restrict role changes to authorized administrators.',
  'Confirm ordinary users can edit their profile but cannot change roles. Test the admin flow separately.',
  'Do not depend on hidden form fields.', 'Review role transitions and database permissions.');
register('plaintext_password_storage',
  'Use a maintained password hashing library with a modern password hash and per-password salts.',
  'Check signup, login, reset and migration with synthetic accounts. Confirm logs contain no passwords.',
  'Do not store reversible passwords.', 'Plan migration and any required resets with the identity owner.');
register('python_shell_injection child_process_exec command_injection',
  'Use a fixed executable with separate validated arguments and shell execution disabled.',
  'Use a mock process runner to check argument boundaries and rejection of unsupported options.',
  'Do not rely on escaping alone.', 'Review allowed operations and process privileges.');
register('eval_usage function_constructor python_dynamic_code_from_input',
  'Replace dynamic code execution with a fixed operation map or a constrained data parser.',
  'Test supported operations and confirm unknown operations are rejected without side effects.',
  'Do not evaluate parsed data as code.', 'Review compatibility with the intended expression language.');
register('python_unsafe_deserialization python_unsafe_yaml_load',
  'Use schema-validated JSON or yaml.safe_load for YAML. Enforce input size and type limits.',
  'Test valid, malformed and unexpected object types with synthetic fixtures.',
  'Do not allow arbitrary object construction.', 'Review legacy data migration and parser limits.');
register('python_tls_verification_disabled http_url',
  'Use HTTPS with certificate and hostname verification. Configure a trusted CA for private services.',
  'In a local test, accept the expected certificate and reject untrusted or mismatched certificates.',
  'Do not silence validation errors.', 'Review trust roots and local-only exceptions.');
register('python_insecure_tempfile',
  'Create temporary files atomically with NamedTemporaryFile or use TemporaryDirectory.',
  'Check concurrent runs, file permissions and cleanup after errors.',
  'Do not generate a name and open it later.', 'Review retention and access requirements.');
register('python_query_review',
  'Trace the statement to its definition and verify that values are bound separately. This is a manual review request.',
  'Inspect the statement and bound parameters separately in a mock driver test.',
  'Do not treat an unresolved statement as confirmed injection or as safe.', 'Have a reviewer confirm dynamic identifiers and query construction.');
register('python_scan_limit',
  'Review the skipped file in smaller units or use a dedicated Python analyzer.',
  'Confirm full file coverage and repeat the scan before reporting completion.',
  'Do not suppress the budget warning.', 'Document remaining coverage gaps.');
register('innerhtml_assignment dangerous_html document_write',
  'Render plain text through escaped templates or textContent. Sanitize required rich HTML with a maintained library.',
  'Test that markup in text stays literal and permitted rich formatting survives.',
  'Do not use a custom regex sanitizer.', 'Confirm the required rendering context and allowed markup.');
register('postmessage_wildcard',
  'Specify the exact recipient origin and validate message origin, source and schema on receipt.',
  'Test delivery to the intended window and rejection of unexpected origins and malformed messages.',
  'Do not send sensitive data to a wildcard target.', 'Confirm trusted origins for each environment.');
register('open_redirect',
  'Use named internal routes or validate parsed destinations against an explicit origin allowlist.',
  'Test permitted destinations and rejection of unknown origins and unsupported schemes.',
  'Do not rely on a string prefix check.', 'Review external sign-in and callback destinations.');
register('cors_wildcard cors_all_origins',
  'Limit allowed origins, methods and headers to the clients that need them.',
  'Test preflight and actual requests for allowed and disallowed origins with the intended credentials mode.',
  'Do not reflect arbitrary origins.', 'Confirm which endpoints are intentionally public.');
register('cookie_missing_httponly cookie_insecure cookie_samesite_none',
  'For session cookies use Secure, HttpOnly and a SameSite policy compatible with the sign-in flow.',
  'Inspect Set-Cookie in staging and test login, cross-site callbacks and logout.',
  'Do not weaken every cookie for one integration.', 'Review cross-site requirements and CSRF protections.');
register('debug_endpoint',
  'Disable debug routes in production or restrict them to authorized operators and redact diagnostics.',
  'Run a production-mode test and verify anonymous responses contain no diagnostics.',
  'Do not expose raw exceptions.', 'Confirm operational support needs.');
register('wildcard_dependency git_dependency',
  'Pin a reviewed dependency version or immutable revision and commit the refreshed lockfile.',
  'Run a frozen install and the project tests in a clean environment.',
  'Do not trust moving branches for reproducible builds.', 'Review provenance and the update schedule.');
register('docker_socket',
  'Remove unnecessary daemon socket mounts and isolate privileged build operations.',
  'Inspect the rendered deployment configuration and test the workload without daemon access.',
  'Do not assume a read-only mount restricts daemon commands.', 'Review the build runner trust boundary.');
register('weak_hash',
  'Identify the purpose. Use password hashing for passwords, a modern digest for integrity or a MAC for authenticity.',
  'Test known vectors and compatibility with existing stored values.',
  'Do not substitute a fast digest for password hashing.', 'Review migration and protocol requirements.');
register('weak_random',
  'Use a platform cryptographic random generator for security-sensitive values.',
  'Check the generator used by the security path and test expiry and uniqueness handling.',
  'Do not infer security from a statistical sample.', 'Confirm the required entropy and token lifetime.');
register('path_traversal',
  'Map authorized IDs to server-managed files and enforce containment within the intended directory.',
  'Test allowed files and rejected outside-directory and symlink cases in a temporary directory.',
  'Do not use string-prefix checks alone.', 'Review filesystem permissions and link handling.');

export function guidanceFor(ruleId) {
  const id = String(ruleId).toLowerCase();
  return Object.hasOwn(guidance, id) ? { ...guidance[id] } : null;
}
