# Foxy engineering handoff

## 15 December 2026 · Staging operations and Foxy rollouts

**Current release on 15 December.** [PR #99](https://github.com/Darkhero766/Vibeguard/pull/99) merged at d69df9a0824c480bc4ff45de4b8e07b3fbe57858. Head c60cb769a5de3ddf3e579449e233960f0276a049 passed all six jobs in run 49364059838. Local Linux passed 114 tests and the installed archive harness with simulated approval. [Publisher run](https://github.com/Darkhero766/Vibeguard/actions/runs/49443491708) published beta.13 with archive SHA-256 1678e8063441da6ab5b9898d4157e5642ccf24277dc580a924c467f81b98986e. GitHub reported immutable=false. Preserve the published bytes.

[PR #100](https://github.com/Darkhero766/Vibeguard/pull/100) passed [all six jobs](https://github.com/Darkhero766/Vibeguard/actions/runs/49444812955) and merged at 9f634ec9028f64fb2cb070154b4196c4eb868728. Render web and API went live on that commit. Production readiness returned database ok. On 15 December, node artifacts/vibeguard/scripts/verify-foxy-public-installer.mjs matched the public 14,211-byte script exactly. In a clean Linux home with Node 24.24.0, curl -fsSL https://vibesane.app/install.sh | bash installed beta.13. The installed STDIO harness discovered 10 tools and 3 synthetic findings. Sync and queued rechecks returned rescan_clean and cancellation passed. [Public health run](https://github.com/Darkhero766/Vibeguard/actions/runs/49446349647) was manually triggered as BestOne69 after deploy and passed. A deployment event was not observed. The scheduled run immediately before promotion checked the old commit.

**Upgrades.** In a disposable repository on Codex CLI 0.172.0-alpha.2, upgrading from beta.12 replaced the launcher but preserved the older version-specific Codex user registration. Check codex mcp get vibesane_agentshield locally. Do not share output containing environment values. Only for an obsolete installer-created user entry, confirm its scope and save any custom settings. Remove just that entry with codex mcp remove vibesane_agentshield. Rerun the public installer from the intended Git root and choose c, then restart Codex. This was tested with a disposable user configuration. Project-scoped or customized configurations require separate review. A fresh local app-server discovered all ten tools. The nested sandbox blocked thread creation before tool calls. Managed Cloud remains experimental.

**Login.** Run foxy login and enter the code only at https://vibesane.app/settings#foxy-account. Approval replaces the previous account key. A live pairing code was issued with no approval or account change. Installed CLI, browser approval, restart and logout passed using simulated identity with Express and disposable PostgreSQL. The production assets passed 360 px and 1280 px Chromium checks for all four command selections and clipboard contents. Older release instructions below are historical.

PR #98 extends c145277933abfd506665dff254da6b68de751ffc. Migrations 202612140001_operations and 202612140002_request_tracking are on VibeSane-staging only. Checked RLS enabled and no direct anon or authenticated table grants on the five new operations tables. Rolled back isolated SQL fixtures after checking request uniqueness, owner scoping and cancellation flags. Never apply these migrations to production without approval. Roll back the application and retain audit records and receipts.

Run TEST_PG_PORT=<port> node scripts/test-operations.mjs from artifacts/api-server against an empty disposable local PostgreSQL cluster with a postgres role. It creates cluster roles and drops the temporary test database. The test uses actual HTTP routes and PostgreSQL with simulated Supabase authentication and Dodo responses. A 12-way race at 49/50 admitted one request. Replay got 409. A separate mixed 12-way race for a free scan admitted one request. Job cancellation and upstream failure released the reservation. Verified privacy withdrawal, mandatory admin AAL2, operator audit and protection of active paid plans. Separate tests pass via node --test scripts/test-{foxy-pairing,pr-scan-coverage,sue-applicability}.mjs. SUE applicability covered 19 synthetic scenarios.

Built the web app using a dummy Supabase URL. Chromium with simulated endpoints exercised TOTP enrollment, verification, other-session signout, export/withdrawal, deletion request and intake pause. Checked horizontal overflow on 360 px settings and admin and 1320 px admin. This is UI evidence only. Actual staging login, second-factor recovery, token refresh, real two-user isolation, provider sandbox checkout, failed renewals, refunds and legacy plan reconciliation still need verification. The corresponding services must be on this branch before staging acceptance. No live charges.

Operational limits are per process (two scans, two protection jobs, four audits). Intake pause is shared in PostgreSQL. Cancellation is cooperative. Stale running jobs after crashes and failed finalization need manual reconciliation. A successful scan uses a unit. A failed reservation refund requires the same usage period. Privacy requests track manual work, never execute deletion or export directly. Confirm identity and process the request separately before marking fulfillment. Set up an authenticator and verify admin recovery before deploying. Browser enrollment is not a universal second-factor requirement for all customer actions.

Connected use counts each admitted request. Server receipts cover duplicate UUIDs per owner and UTC month, including requests from different workers. Older clients without a UUID get a new server ID per attempt. Review retention before scaling. Staging migration success alone is insufficient to activate this API on production.

## 14 December — PR #99, beta.13 remains a candidate

The public beta.12 CLI can reject login with a generic error. The first beta.13 archive omitted the required account module. PR #99 fixes the package inventory, tests login through the installed entry point, and supports Windows DPAPI. Its second revision checks active retry keys in SQLite before charging and joins simultaneous attempts within a worker. PR #98 provides durable server receipts for separate processes. Do not claim exactly-once usage across machines until those are deployed. Never replace a published asset.

From artifacts/api-server, use Node 24.23.0, run node scripts/build-agentshield.mjs and node scripts/package-agentshield-beta.mjs, then (cd dist && sha256sum -c ../../../docs/releases/foxy-preview.sha256). Run node --test --test-concurrency=1 scripts/test-agentshield-{jobs,mcp,week4,release}.mjs and node scripts/test-agentshield-package.mjs. The login harness uses a fake approval service. Real browser approval, Windows interactive sign-in, Termux and managed Cloud remain separate acceptance items.

After all checks and review, merge #99. Dispatch Publish Foxy owner preview on main as BestOne69. Verify archive bytes and clean-home startup before switching the branded bootstrap and website version together. The previous public bootstrap and immutable beta.12 tag are the rollback path.

## 12 December — beta.13 candidate, public installer still beta.12

Run foxy login on Linux/macOS. Sign in at https://vibesane.app/settings#foxy-account and enter the 12-character code from your own terminal within five minutes. Approval replaces the previous key. Restart MCP after terminal confirmation. Use foxy login --key for manual entry. Pairing codes are held in memory on a single API instance. Restarting the API invalidates pending codes. Multiple replicas require shared expiry and atomic redemption. The key is stored unencrypted under ~/.foxy/access-token (0600) inside a private directory. All new Foxy MCP processes under this OS user can use the key. Run foxy logout and restart MCP to remove local access. Revoke in Settings to invalidate the key remotely. Windows and unattended hosts use FOXY_ACCESS_TOKEN.

The user reported 3/5 synthetic cases detected in Codespaces. The untracked Python fixture was unavailable. A reconstructed two-file smoke check found two issues with three alerts before and two after, with TLS attribution corrected from line 2 to 3. The verified TLS control produced zero alerts in both. One cold CLI run each took 144 and 155 ms. No general accuracy or speed claim. Login used a mock status service in a pseudo-terminal. Live keyed usage, hosted browser acceptance, SQL coverage, broader severity calibration and unprompted invocation remain open. Agent instructions request checks before completion. No continuous monitor.

Run node scripts/build-agentshield.mjs, node --test scripts/test-agentshield-{python,mcp,jobs}.mjs, node scripts/test-agentshield-package.mjs and node scripts/test-agentshield-mcp-smoke.mjs from artifacts/api-server.

## 12 December 2026 — Codex user registration

Beta.12 publication 48968089721 and installer promotion #94 passed. This follow-up changes the Bash bootstrap only. Keep the package content pin and published archive unchanged.

Run the normal curl command in an eligible Git checkout and choose c. Codex CLI records the absolute Node executable and versioned entry in the user configuration. Only that checkout is authorized. Any local session with access to the user registration may request scans of that checkout. No account, source upload, hook or automatic trust change. Restart Codex to load it. Existing project config retains the project installer. For a different registration, review the old entry and explicitly remove it with `codex mcp remove vibesane_agentshield` before re-registering. Reverting the installer does not delete user settings.

Linux acceptance with Codex CLI and network access: `bash artifacts/api-server/scripts/test-codex-user-install.sh`. CLI discovery and separate app-server discovery are distinct from managed session acceptance. A read-only host state directory, blocked sandbox subprocesses or a managed tool list require host support. Do not widen permissions or claim managed Cloud support.


## Latest resumed checkpoint — 28 November 2026

- **PR #70 current head at audit:** `68f06d84865fdd17c2677d64a4821263efee5cce`; open, draft, unmerged and GitHub reports `mergeable=false`.
- **Latest qualified package source:** `a0651317c1cb16170d563867adcf5ddff08d5927`; [Actions run #46169706820](https://github.com/Darkhero766/Vibeguard/actions/runs/46169706820) passed Windows, macOS and Ubuntu/Linux with 479/479 regression tests per OS, zero failed/cancelled/skipped tests and all stages green.
- **Package:** `@vibesane/foxy@0.7.0-beta.6`, 33 files, identical package-content SHA-256 `2a0405717fd3a8873e74eded393de73a286c70fd71a2626c24cab841cc7a95fa`; still unpublished.
- The four commits after the tested package SHA change only the Foxy website page, SEO generation and related page/preview assertions. They do not change the packaged runtime or publishing workflow, but the current PR-head web changes have not had an exact-head Actions build/preview rerun.
- The earlier license qualification run #46159923973 (472/475) failed three stale tests; those assertions were corrected and the later 479/479 run supersedes that failed attempt.
- **Still open:** independent security review, actual live-host acceptance, npm namespace ownership, legal rights/assignment verification, Trusted Publishing and protected environment setup, and PR #69/#70 stack reconciliation.
- GitGuardian incident 35188914 was triaged in the PR discussion as a pre-existing `.replit:65` public Supabase anon-key finding (JWT role `anon`, same blob on `main` and the PR base); verify the role in Supabase settings and disposition only that exact event. Never suppress service-role or other secret findings. The earlier VibeSane Security critical score is a separate signal and has not been reverified by the Foxy qualification.
- No merge, publish, production deployment, production secret/config change, SQL/migration or production service operation is authorized. Keep PR #70/#71 draft and package unpublished.

> **Latest Beta.6 package qualification (28 November 2026):** package source `a0651317c1cb16170d563867adcf5ddff08d5927` passed [three-OS Actions run #46169706820](https://github.com/Darkhero766/Vibeguard/actions/runs/46169706820) on Windows, macOS and Ubuntu/Linux: **479/479 regression tests per OS**, zero failed/cancelled/skipped tests, all qualification steps passed, and identical 33-file package-content SHA-256 `2a0405717fd3a8873e74eded393de73a286c70fd71a2626c24cab841cc7a95fa`. Reports say `validation_passed_review_required` / `candidate_for_independent_human_review`; this is automated synthetic-fixture evidence, not independent security review, real-host acceptance or launch approval. Current PR #70 head at the last audit was `68f06d84865fdd17c2677d64a4821263efee5cce`, four commits beyond the qualified package source; those commits change only the Foxy website page, SEO generation and associated assertions, not the packaged Foxy runtime. The four newer website/SEO files have not been requalified at the latest PR head.

**As of:** 28 November 2026  
**Current qualified code:** `e6ab2fcfd373f3473bc6d282eabebfcc105db2c6`  
**Package:** `@vibesane/foxy 0.7.0-beta.6` (local-only; unpublished)  
**PR:** [#70 — draft, open, unmerged](https://github.com/Darkhero766/Vibeguard/pull/70)  
**Exact-source qualification:** [Actions run #46167652859](https://github.com/Darkhero766/Vibeguard/actions/runs/46167652859) — Windows, macOS and Ubuntu/Linux passed  
**Decision:** `candidate_for_independent_human_review` — **not approved for public distribution**

The detailed Day 1 narrative below retains historical beta.5 implementation/qualification context. The current beta.6 installer, package and exact-source evidence in the later sections supersede any older candidate SHA or package hash.

## Executive status

The engineering-side Day 1 hardening and automated qualification are complete for this candidate. Day 2 preparation is complete: the Claude review packet and Codespaces Codex pilot instructions are prepared and linked below.

The two real-world actions that cannot be honestly marked complete by CI or by maintainer-side inspection are still open:

1. An independent reviewer must inspect the exact candidate and return a written verdict. No external security-review sign-off is recorded.
2. The owner must install and exercise the candidate from the Codespaces Codex terminal, including actual MCP discovery and lifecycle-hook trust. CI is not a live Codex session.

## Day 1 — engineering hardening and exact-source proof

### Completed implementation work

The current candidate includes these focused hardening changes:

- Runtime provenance covers the scanner artifact and the packaged MCP runtime entrypoint; persisted baselines with missing or mismatched provenance fail closed.
- Queue persistence validates persisted job payloads against authoritative SQLite index fields and returns UNKNOWN on mismatch/corruption.
- Retry sequence and persisted payload/index updates are written transactionally.
- SQLite WAL startup retries only transient BUSY/LOCKED initialization contention; it does not fall back to a weaker journal mode.
- Host connector mutations use per-config exclusive lock sidecars, ownership tokens and identity checks; ambiguous/stale locks are not automatically removed. Backups are checked against the exact source bytes, and a changed config is not overwritten.
- Controller state locks include host/PID/token ownership. Malformed, legacy, foreign-host or permission-ambiguous owner records are not evidence that a lock is abandoned.
- Explicit-session verification reads the current state under lock so a concurrent hook update is not replaced by an earlier snapshot.
- Present-but-invalid or incompatible persisted state is UNKNOWN; it is not silently reset to a clean state that could erase retry limits.
- All controller-owned event-history appends remain bounded to 16 entries.
- Hook input is capped at 128,000 UTF-8 bytes and stops being consumed after the limit is crossed.

### Historical beta.5 exact-source qualification — superseded

The following two-platform beta.5 result is retained as historical context only. It is not the current beta.6 evidence. Both artifacts reported source revision `f8d2bafbeaac4811f740cc1bbf089385f6e8d0e5`, package version `0.7.0-beta.5`, Node.js `v24.15.0`, and status `validation_passed_review_required`.

| Evidence | macOS arm64 | Windows x64 |
|---|---:|---:|
| Regression tests | 462/462 | 462/462 |
| Failed / cancelled / skipped | 0 / 0 / 0 | 0 / 0 / 0 |
| Release qualification stages | 8/8 | 8/8 |
| Source checks | 53/53 | 53/53 |
| Packaged files | 29 | 29 |
| MCP STDIO tools discovered | 10 | 10 |

The eight passed stages were source syntax, scanner build, unit/integration regression, MCP STDIO integration smoke, curated benchmark, holdout benchmark, additional adversarial benchmark and offline package-install/CLI/MCP smoke.

**Canonical package-content SHA-256 (same 29-file content manifest on both OSes):**

`b4ab8da681923e558184b3f156c05a29d6057cc03125d7d91803323ec5793cdd`

The outer tarball SHA differs by platform archive representation; do not compare the outer tarball hashes as though they were the package-content manifest. The exact 29-file content digests match.

The MCP smoke exercised 10 tools, a synthetic 12-file scan returning one finding, and cancellation. Synthetic benchmarks reported:

- Curated: 120 target-rule cases / 12 categories; TP 60, TN 59, FP 1, FN 0.
- Holdout: 24 target-rule cases / 6 categories; TP 12, TN 11, FP 1, FN 0.
- Additional adversarial: 30 target-rule cases / 9 categories; TP 16, TN 14, FP 0, FN 0.

These labels measure synthetic rule expectations. They do not establish real-world exploit detection, production precision/recall, application-wide security or certification. Both reports record `productionTouched: false` and `syntheticFixturesOnly: true`.

## Day 2 — review and pilot preparation

### Completed preparation

- [Independent review packet](AGENTSHIELD_INDEPENDENT_REVIEW_PACKET.md) refreshed with the current SHA, platform evidence, current hardening delta and review limits.
- [Claude independent review brief](FOXY_CLAUDE_INDEPENDENT_REVIEW_BRIEF.md) created with a strict review scope, required reproduction/evidence format and no-change instruction.
- [Codex Codespaces pilot guide](FOXY_CODEX_CODESPACES_PILOT.md) created for an isolated Git worktree and disposable synthetic repository. It uses the source checkout and the project-scoped `vibesane connect --agent codex` path; it does not publish or globally install a package.
- [Real-host acceptance runbook](FOXY_REAL_HOST_ACCEPTANCE_RUNBOOK.md) refreshed to point at the exact current candidate and mark every host/OS row as pending until a human runs it.

### Owner-run tasks still open

- Run the Claude review against this exact SHA and send back the full written findings, including evidence and any unverified areas.
- Run the Codex Codespaces procedure against a disposable repository. Capture `codex mcp list`, the `/mcp` tool catalog, `status`, a changed-file scan, remediation verification and `/hooks` trust status. Keep the gate in advisory mode for this first session.
- If Claude identifies a real issue, preserve the report first. Do not silently patch around the finding before the reviewer has recorded it.

## Universal installer and package bootstrap — qualification status

The consent-first `vibesane install` engine resolves the canonical Git root, detects supported agents, previews exact project-scoped targets, requires explicit consent, delegates writes to the hardened connector, reopens every managed entry for exact verification, and performs conservative rollback. It does not install hooks/skills, grant host trust, execute repository code or enable completion enforcement.

### Beta.6 exact-source automated qualification — passed on three platforms

Commit `e6ab2fcfd373f3473bc6d282eabebfcc105db2c6` passed [Foxy qualification workflow #46167652859](https://github.com/Darkhero766/Vibeguard/actions/runs/46167652859) on Windows, macOS and Ubuntu/Linux. All three platform jobs completed all 17 steps successfully with zero failed steps.

| Evidence | Windows | macOS | Ubuntu/Linux |
|---|---:|---:|---:|
| Regression tests | 477/477 | 477/477 | 477/477 |
| Cross-platform connector regression workflow step | Passed | Passed | Passed |
| TypeScript workspace + frontend/API typechecks | Passed | Passed | Passed |
| VibeSane frontend + standalone Foxy preview build | Passed | Passed | Passed |
| MCP STDIO integration smoke | Passed | Passed | Passed |
| Curated / holdout / adversarial benchmarks | Passed | Passed | Passed |
| Offline package install, CLI, MCP and launcher smoke | Passed | Passed | Passed |
| Qualification failures | 0 | 0 | 0 |

All three reports record `validation_passed_review_required` and `candidate_for_independent_human_review`. These are automated, synthetic-fixture qualification results, not third-party review or production security certification.

### Exact beta.6 package manifest

- Package: `@vibesane/foxy@0.7.0-beta.6`
- Executables: `foxy` and `vibesane`, both mapped to the same consent-first CLI.
- Runtime: Node.js `>=24.15.0`.
- Packaged files: 30.
- Canonical package-content SHA-256, identical across all three OSes: `39bb5a4893f49c2a035454bb9ac063eb09e41b5a05a826621558bd2280818b98`.
- The offline package smoke invokes the installed `foxy` executable (and verifies the Windows shim), checks `--help`, exercises `foxy install --dry-run`, and asserts no host configuration is created. It also covers consent denial, explicit-consent install/verification, idempotency, disconnect and MCP STDIO smoke.
- The generated package README now states the Beta.6 identity, Windows/macOS/Ubuntu matrix, Node.js requirement and live-host/independent-review caveats; package smoke has regression assertions against stale release claims.
- Cross-process SQLite first-open now checks application identity, schema objects and integrity inside `BEGIN IMMEDIATE`, preventing a second process from combining a stale zero application ID with schema created by the first process.
- The VibeSane `/foxy` page now has an Install MCP panel with the beta command, but its copy action remains disabled until `VITE_FOXY_BETA_INSTALL_ENABLED=true` is explicitly set after owner-approved package publication/provenance checks. The static SEO and no-JavaScript staging page display the same evidence and the disabled state.
- Package generation and tests report `published: false`; the package is not published. The `@vibesane` npm scope/name ownership and availability have not been verified.

Because the package is configured with the `beta` dist-tag, the intended command after an owner-approved beta publication would be `npx @vibesane/foxy@beta install`. The untagged `npx @vibesane/foxy install` resolves the `latest` dist-tag and is intended for a future stable release. Neither registry command is usable against this unpublished candidate.

### Outstanding gates

- Independent security review of the exact source SHA has not been recorded.
- Actual live-host acceptance remains owner-run. Codex is the first pilot; Claude Code, Cursor, Gemini CLI, Roo and Copilot each need separate host/OS validation before those combinations are represented as fully accepted.
- Linux automated qualification now passes, but live Linux host acceptance is still separate.
- Registry namespace ownership, package provenance/signing and publication approval remain open.
- Stack reconciliation remains open; PR #70 is draft/open/unmerged and not mergeable. Do not retarget, rebase, force-push or merge without an explicit plan.
- The prior VibeSane Security check was observed at 82/100 with one critical finding; it has not been re-run as part of Foxy qualification and remains a separate security-review signal requiring source-level disposition. GitGuardian incident 35188914 was triaged as a pre-existing public Supabase anon-key event (role `anon`) on the same `.replit` blob as `main`; verify that role and close only that exact event. Do not globally suppress secret findings or treat Foxy qualification as a clean VibeSane SaaS security scan.
- No package publication, production deployment, production configuration change, production secret update, production SQL/migration, or production service operation has been performed.

The [Universal Installer Codespaces pilot](FOXY_UNIVERSAL_INSTALLER_PILOT.md) now points at the exact beta.6 package and the current three-platform evidence. Use only a disposable synthetic repository for the first live-host run.

## Known release blockers and boundaries

### Independent review is not complete

The PR has no review submissions or inline review threads at the current candidate check. The author/maintainer's own source inspection and green CI are not independent review.

### The referenced “11 findings” evidence set was not recovered

The current repository tree, current PR discussion and issue search did not expose the separate 11-item evidence set mentioned in older notes. PR #67 has a five-point **maintainer-authored** review comment (stale scan cache, process-level stdio coverage, JSON-RPC validation, workspace mutation/races, and missing test execution). That comment is useful historical context, but it is not evidence that an independent reviewer authored or closed 11 findings. The Claude reviewer should assess the current code independently and explicitly flag the missing historical evidence as unavailable.

### PR stack is intentionally unresolved

PR #70 remains stacked on PR #69, open, draft and unmerged; GitHub reports `mergeable=false`. The existing base branch has advanced and the stack relationship must be reconciled deliberately. Do not rebase, retarget, force-push or merge until there is an explicit dependency/ancestry plan.

### Host acceptance remains a human test

The current run validates build, source, unit/integration regression, protocol smoke and offline package installation. It does not prove that a real Codex session in Codespaces trusts/loads project MCP configuration or executes the Codex Stop hook. Claude Code, Cursor, Gemini, Roo and Copilot still need their own actual host/OS acceptance before those combinations can be advertised as validated.

### Release safety boundary

PR #70 remains draft/open/unmerged. The package is unpublished. No production deployment, production configuration or secret change, production SQL/migration, or production service operation has been performed or authorized. Do not enable completion enforcement or connect production repositories during the first Codespaces pilot.

## 28 November follow-up — permission-copy and evidence consistency

- Corrected the website, standalone SEO page and regression assertions: repository files are never modified, while scan/baseline/queue operations may update Foxy-managed local state. The MCP protocol annotations were already correct; query tools remain `readOnlyHint: true`, state-mutating tools remain `false`.
- Updated the real-host runbook and universal-installer pilot to point to the final Beta.6 exact-source evidence: commit `e6ab2fcfd373f3473bc6d282eabebfcc105db2c6`, workflow #46167652859, package manifest SHA-256 `39bb5a4893f49c2a035454bb9ac063eb09e41b5a05a826621558bd2280818b98`.
- This follow-up changes UI copy, SEO copy, regression assertions and documentation only; it does not change scanner, installer, host adapters, package payload or production configuration.
- Wired `test-foxy-page.mjs` into the VibeSane frontend `build` script immediately after SEO generation, making the page/evidence/permission-claim regression a normal build gate. The standalone staging preview test remains a separate staging-artifact check. This build change has not yet been executed on the current follow-up head. The new UI assertions/build have not been rerun locally or in Actions in this session, so those specific checks remain pending. The 477/477 Beta.6 qualification remains evidence for its recorded exact source SHA, not a claim that this follow-up commit was requalified.
- PR #70 remains draft/open/unmerged; PR #71 remains draft/open/unmerged. No npm publication, production deploy, production auth/provider change, or database mutation was performed.

## Go / no-go

**Go:** give the exact-source packet to Claude for independent review and run the disposable Codespaces Codex pilot.

**No-go:** public release, npm publication, marking the PR ready, merging, deploying, or enabling a production completion gate.

The candidate has cleared automated cross-platform qualification. It has not cleared independent security review, real installed-host acceptance, stack reconciliation or owner release approval.

## 2026-12-06 verification

The public beta.8 bootstrap matched the repository's installer. The beta.9 local package smoke reproduced its pinned 33-file digest using workspace-local dependencies. Keep the public bootstrap pointed at a published archive during rollout.

The production website bundle contains the Sentry browser project endpoint. Receipt of a sanitized browser event still needs confirmation. The Supabase staging project has an enabled custom:clerk OIDC provider, and Clerk lists its exact staging callback. The Supabase authorize endpoint returned a redirect to the Clerk development issuer. A completed staging login, returning-user account continuity, production Clerk configuration and a competitive accuracy benchmark remain unverified.

The beta.9 release candidate uses artifacts/api-server/scripts/install-candidate.sh during package and release qualification. After the release asset is published and verified, promote the qualified script to artifacts/vibeguard/public/install.sh and update the published version and product-page label together. The public installer currently targets beta.8.

## Owner-signed beta.9 preview
The solo-maintainer preview uses owner sign-off. The exact release statement is in docs/releases/foxy-beta.9-preview.txt. Sign its original bytes with the owner's established signing key. Verify the detached signature against the owner's trusted fingerprint and verify the locally rebuilt archive hash before uploading the archive, release statement and signature to a GitHub draft prerelease targeting the specified commit. Verify draft assets before publishing. Test the candidate installer from the immutable source commit in a fresh home against the public release before promoting it. The statement alone is unsigned. No third-party accuracy certification is claimed.

Release run 47789517207 published beta.9 and verified its archive during installation. The subsequent unsupported --version command exited 2. Use --help to smoke-test the installed CLI. New MCP evidence fields require a subsequent package version.

Public beta.9 was installed from vibesane.app/install.sh into an empty home. The installed MCP launcher passed discovery, changed-file scanning, cosmetic-edit rejection and corrected-edit recheck. Set FOXY_REMEDIATION_RETRY_LIMIT (1–20, default 3) for the new baseline-chain budget in development. Starting a fresh scan starts a fresh chain. Pilot protocol: docs/FOXY_TEAM_PILOT.md.

Beta.10 is a locally packaged candidate. See docs/releases/foxy-preview.sha256. From artifacts/api-server run node scripts/test-agentshield-package.mjs, node scripts/test-agentshield-mcp.mjs, node scripts/test-pr-scan-coverage.mjs, node scripts/test-agentshield-supabase-policy.mjs and node scripts/test-agentshield-mcp-smoke.mjs. Owner dispatch on main runs a three-OS matrix before publishing. Keep the branded installer on beta.9 until beta.10 passes published-asset checks. The duplicate-occurrence fix preserves exact lines before shifted matches. Ambiguous cross-file identity and runtime tenant isolation remain open.

Owner run 47892992075 passed macOS and Linux. Windows computed the expected package-content digest but Git Bash tar interpreted the drive letter in its absolute archive argument as a remote host. The package smoke now inspects archive members by basename in their parent directory. The test and UI changes do not modify the beta.10 package. Dispatch the corrected workflow from main; re-running the historical run uses the old code. Production stays on the beta.9 digest pending verified beta.10 publication. The shared occurrence key covers PR and repository scan deduplication within a revision; cross-revision tracking and MCP synchronization remain separate work.

Beta.10 archive digest matched docs/releases/foxy-preview.sha256. Website promotion copies the tagged candidate bootstrap; beta.9 remains available via its immutable tag.

## December 12 — beta.11 qualification
Run 48587758199 failed in the installed Windows package discovery probe. The same protocol passed Windows Node 26 and Linux. The SDK maps a discovery timeout to a generic missing-offer error. The test previously gave the cold child 3 seconds inside a 15-second connect budget, including runtime hashing, SQLite startup and baseline restore. The historical log cannot prove which stage consumed that budget. Probe once within the connection budget, retain the exact protocol pin and capture elapsed time and stderr byte count. Local installed discovery took 307 and 195 ms. The Linux archive matches docs/releases/foxy-preview.sha256. Codespaces metadata handling is covered by repository fixtures. Real Codespaces acceptance and independent sign-off are outstanding.

Both Supabase projects reported 9 of 9 public tables with RLS enabled on December 12. This is a catalog observation only. Render web and API reported live revision 46ed3ddd. Preserve the public beta.10 channel until published beta.11 bytes pass the archive audit. Reproduce with node artifacts/vibeguard/scripts/check-preview-archive.mjs after publication.

See [beta.11 qualification](FOXY_BETA11_QUALIFICATION.md) for paired measurements, security gaps and the updated mixed-finding evidence rule. Use the current manifest for release bytes.

## Beta.12 Cloud investigation — 2026-12-12

Public beta.11 is live via #92. Hold beta.12 pending managed-host acceptance. The candidate manifest describes unpublished bytes. The public script and published version remain separate.

The beta.11 parser accepted process exits 1 and 2 as report-bearing even with empty stdout. An injected early exit 1 with 0 stdout bytes and 19 stderr bytes reproduced the exact malformed JSON message. The original Cloud trigger is unknown. A deleted launch directory produced a structured error on Node 24.24.0. Use a stable scanner directory for child startup and pass the authorized repository explicitly. Keep the restricted environment, 1,500,000 byte limit, strict decoding, report checks and provenance checks. Never print child stderr or repository contents.

Run node scripts/build-agentshield.mjs then node scripts/test-agentshield-mcp-smoke.mjs from artifacts/api-server. Set FOXY_SMOKE_LAUNCHER to the absolute installed vibesane-mcp path to exercise packaged code. The temporary fixture uses a non-repository launch directory, explicit private queue, changed-file baseline and queued restart. Exercise both paths on the affected host. Record exit and byte counts if it fails.

A detached bootstrap installs binaries only. Register from the disposable Git root after consent. Set VIBESANE_JOB_STORE_DIR to an absolute private writable state base outside the checkout. On Windows keep it under the user profile. Codex app-server state permissions are separate. Require a direct managed agent tool call and successful recheck before promotion.

## Beta.12 account and completion work

The account feature defaults off. Before hosted activation, approve the database migration, test API role privileges and concurrent quota consumption on staging, confirm plan allocations, and verify Supabase session sign-in. Apply supabase/migrations/202612120001_foxy_access.sql only under the database approval. The API needs FOXY_ACCOUNT_ENABLED=true and positive integer FOXY_FREE_MONTHLY_LIMIT and FOXY_PRO_MONTHLY_LIMIT. Enable VITE_FOXY_ACCOUNT_ENABLED=true for the Settings page only after that. One 30-day key per account, rotation retains usage. Keys are stored hashed and revocation clears the hash. Use a host secret store for FOXY_ACCESS_TOKEN and set FOXY_ACCOUNT_REQUIRED=1 to refuse missing credentials. Never put the key in repository config or chat.

In connected mode, status checks the account. Each authorized scan_changed or scan_start admission consumes one request, including repeated submissions, coalesced jobs and subsequent scanner failures. Verification, result retrieval and cancellation stay available. Each request sends only the credential to the fixed VibeSane API endpoint. UTC calendar months, one shared account counter. Local offline mode stays available. This meters connected service requests only. A user controls their local runtime. Avoid selling an enforceable offline scan cap.

Before finishing, use scan_changed with compact=true. Use explain_finding for precautions and list_findings for full records. After editing, pass verifyAfterEdit to verify_remediation. Host Stop hooks require explicit setup. Existing retry limits and partial coverage rules apply.

On Linux Node 24.24.0, the packaged smoke fixture produced 2862 vs 1468 JSON bytes, 630 vs 360 tokens in one o200k_base measurement using js-tiktoken 1.0.21 on content[0].text. IDs vary per run. This measures the response body only. Reproduce with node scripts/test-agentshield-mcp-smoke.mjs from artifacts/api-server and encode direct and compactResponse using the same tokenizer. HTTP tests used disposable PGlite, mocked session identity and rate middleware. Managed Codex Cloud tool loading and restricted child execution still require acceptance on the affected host.

Dashboard integration uses GET /api/foxy/account with the current session and an owner-scoped usage query. The card shows setup instructions when account mode is disabled. Key active means a valid key exists. The server has no indication of whether the agent is online. The final static review summary reports occurrence counts. Confirm behavior separately with project tests.

## 15 December 2026 · Beta.13 release and installer promotion

BestOne69 dispatched run 49443491708 on d69df9a0824c480bc4ff45de4b8e07b3fbe57858. GitHub published foxy-v0.7.0-beta.13. First attempt passed all three OS checks and verified the asset. Its final anonymous GitHub API request returned 403 after upload. The installer's generic unpublished message is inconclusive on a metadata failure. Recheck the tag before retrying. The second attempt succeeded, including a clean-home install. The publication job compared the existing asset without replacing it. GitHub reported immutable=false on this preview. Preserve the published bytes and both pins.

Downloaded the 1,460,190-byte archive and checked SHA-256 1678e8063441da6ab5b9898d4157e5642ccf24277dc580a924c467f81b98986e against docs/releases/foxy-preview.sha256 and cmp against the locally rebuilt tarball. The canonical 34-file digest is e7853a0ac11eceacf6e4bcb651ad20ada6a4130984ae612d3eec05d9d2201dd6. Fresh Linux installation using the candidate bootstrap returned 0.7.0-beta.13 and local mode. The installed STDIO server exposed 10 tools. Synchronous and queued remediation reported rescan_clean on synthetic fixtures. A separate interactive terminal simulation received a valid code and the settings link from the live API. No real key was replaced. No independent security or managed Cloud acceptance is implied.

After deployment run node artifacts/vibeguard/scripts/verify-foxy-public-installer.mjs, then use a clean HOME and run curl -fsSL https://vibesane.app/install.sh | bash. Verify ~/.local/bin/foxy --version, then FOXY_SMOKE_LAUNCHER="$HOME/.local/bin/vibesane-mcp" node artifacts/api-server/scripts/test-agentshield-mcp-smoke.mjs with the workspace dependencies installed. Check the copy button in the deployed bundle. The production static site uses VITE_FOXY_BETA_INSTALL_ENABLED=true only after release verification. Keep staging disabled. For rollback restore the installer, version, page and matching site checks together from d69df9a. Rebuild with the copy gate disabled if needed. The previous beta.12 lacks browser pairing.
