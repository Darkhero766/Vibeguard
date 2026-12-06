# Foxy release operator handoff

## Beta.9 candidate

Public distribution is beta.8 at commit 654c6ccd457c43bbfb86e79384aeb028c8b922be. Beta.9 adds the scoped AWS identifier rule. Linux qualification and the 30-case synthetic adversarial corpus passed. The hosted PR and homepage changes require staging and an authenticated GitHub App delivery before deployment. Live public scan requests returned HTTP 502 during this checkpoint. Verify the provider logs before attributing a cause.

## Historical beta.7 preview checkpoint

Beta.7 was published from f6133a4b222bf22d83221fd865ba9597881f2eaa as an experimental prerelease with unsigned build metadata. The live installer passed on Linux and Codex discovered ten MCP tools. Beta.7 can report a false clean after a finding-bearing file leaves the diff. Use the same fixed pre-change base commit for scanning and verification. The post-release correction requires a new version and package pin before distribution.

## Historical beta.7 candidate, 6 December 2026

Base main is 2c7aa134d53eab9a46352b84cb7d278d4da1fd7a. Beta.6 stays at c5cd54c59e3caa8f965dcacb8b9984209be6eef8. GitHub listed zero public releases and main was unprotected when this candidate was prepared. Keep the public installer disabled pending publication and live host verification.

The candidate installer pins the 33-file manifest digest a3dbea7e933883f851a6a02d3481cff0e5a0dd85305c6d1e47649453d99fa07c. Reproduce the digest from the exact PR head on all supported runners. The reviewer must use the existing substantive review protocol with the heading **Foxy independent security review** and the final head and digest. Merge only when the reviewed head and merge commit have identical trees.

Collect the independently signed report, adjudication and reviewer keyring after freezing the candidate. Store those three JSON files in a separate commit in this repository under artifacts/api-server/release-evidence/foxy-v0.7.0-beta.7/ using the filenames expected by the workflow. Keep that commit reachable and configure its full SHA in the protected release environment variable FOXY_EVIDENCE_COMMIT. The workflow reads only those fixed blobs, verifies the separately anchored keyring and recomputes the score against the shipped scanner, reviewed head and dataset. Never check out or execute evidence-commit code.

Before tagging, complete independent review, benchmark adjudication (#62), real-host acceptance, main and tag protections, protected environment setup, rights and rollback checks. Tag the verified merge as foxy-v0.7.0-beta.7 and dispatch the workflow on that tag. Verify the published archive, provenance and live bootstrap with a clean host before enabling public installation. Keep hosted work (#61/#63) separate.

---

## Archived beta.6 runbook (4 December snapshot)

# Foxy Beta.6 release runbook and current candidate state

**Last consolidated:** 4 December 2026  
**Repository:** `Darkhero766/Vibeguard`  
**Authoritative candidate PR:** [#74](https://github.com/Darkhero766/Vibeguard/pull/74) — draft, unmerged  
**Candidate branch:** `fix/foxy-sql-rls-policy-false-negatives`  
**Production main:** `main` (current; website deployment verified separately)  
**Package:** `@vibesane/foxy@0.7.0-beta.6` — unpublished local candidate  
**Candidate package-content SHA-256:** `e12bc407fa6279a0460b595acfa8b8fe921955d3fbc0433332f99feea96180cd` (verify against the live PR head before review)

This was the beta.6 runbook. Earlier dated candidate snapshots in archived docs are historical and must not be reused to qualify the current head.

## 1. Current release state

- PR #72 (Beta.6 base integration) and PR #73 (static /foxy route) are merged. PR #74 is the single open Beta.6 candidate. Current `main` is `bbd00ef71b5eb313adb33e8983c046f31e50c9cb` (website-only Foxy page; hosted scanner runtime and production database/Auth/billing remain untouched).
- PR #74 consolidates the Foxy scanner SQL/RLS hardening, ALTER POLICY handling, bootstrap integrity pin and owner-gated release workflow binding. It remains DRAFT/OPEN.
- PR #75 is closed as superseded after its operations/rollback playbook and runbook content were copied into PR #74.
- PR #61 is separate VibeSane hosted-platform Phase 1/2 security work. It remains DRAFT/OPEN and is not part of the local Foxy runtime/package. Do not merge or deploy it as part of Foxy.
- There is no `foxy-v0.7.0-beta.6` tag, GitHub Release asset or npm publication.
- The website `/foxy` route was deployed on main, but `VITE_FOXY_BETA_INSTALL_ENABLED` remains false/unset. Public install remains disabled.
- Main branch protection is currently false; no repository rulesets were returned. The protected release environment's reviewers and deployment policy are unverified.

## Exact-head verification — 4 December 2026

**Reviewed candidate head:** `472a654e1c4755ddf0a44d5f5ad69344bb766181`  
**Base:** `main` at `bbd00ef71b5eb313adb33e8983c046f31e50c9cb`.

- Node 24.23.0 release qualification: Linux and Windows passed, with source-matched reports and no failed qualification steps. macOS was cancelled; its attempted rerun ended in GitHub `startup_failure`, so macOS Node 24 qualification is still outstanding.
- Node 26.14.0 runtime compatibility: Ubuntu, macOS and Windows passed on this exact head.
- Exact-head SUE Live Benchmark `47319214306`: passed.
- The corrected package build on Node 26 Ubuntu reports the 33-file package-content SHA-256: `e12bc407fa6279a0460b595acfa8b8fe921955d3fbc0433332f99feea96180cd`. This digest is not yet cross-platform confirmed; exact-head qualification must reproduce it on all three operating systems before review or release.
- No exact-head 30-project external benchmark run was visible at this checkpoint. It must run on this exact scanner revision; its current source-only output is discovery/coverage evidence and does not supply accuracy metrics.
- Issue #62 is open. Its independent alert adjudication, known-positive/negative labels and two trusted Ed25519 reviewer attestations are not present. No independent non-author human security approval is recorded on PR #74.
- No main branch protection, immutable `foxy-v*` tag ruleset or verified protected release environment has been established. There is no `foxy-v0.7.0-beta.6` tag or GitHub prerelease asset.
- Consequently the public bootstrap intentionally exits before installing anything. This command is the intended post-publication command, **not a working public installer until the verified prerelease exists**:

```bash
curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent auto
```

- Supported bootstrap platforms are macOS/Linux and Windows through Git Bash. Android/Termux is not in the supported installer contract. Actual Codex, Claude Code and Cursor host acceptance remains separate from CI.
- The website install flag remains disabled. The live `/install.sh` response could not be independently fetched from this environment, so its deployed bytes/content type still need an external-network verification.

- No production database, Supabase Auth, billing, secrets, Render service configuration or customer data was changed during this work.

## 2. Candidate code changes to review

PR #74 includes:
- PostgreSQL quoted identifier handling for unquoted lower-case and quoted case-sensitive names.
- Surviving permissive-policy composition, role scope defaults, CREATE/DROP tracking, grant/revoke state and column-level UPDATE grants.
- ALTER POLICY support with independent TO / USING / WITH CHECK changes, retention of omitted clauses, and policy rename handling.
- Eight direct regression tests for ALTER POLICY broadening, role-scope changes, default WITH CHECK preservation, DROP after ALTER, rename, and other-table isolation.
- Bootstrap package checksum pinned to the latest measured 33-file package digest.
- Release workflow and governance verifier changed to bind the independent review to PR #74 (not already-merged PR #72).

The SQL analyzer is a bounded static heuristic, not a live PostgreSQL migration engine. Role inheritance, search_path, function EXECUTE grants, dynamic SQL, default privileges, complex migration ordering and deployed catalog state still need independent database review.

## 3. Exact-head CI record

The current Foxy qualification, SUE benchmark and external 30-project source-only benchmark must all be read from the live PR #74 candidate SHA. This runbook does not pin historical run IDs: a successful or cancelled run on any earlier SHA is not evidence for the current candidate.

Before human review, the maintainer must record in the PR #74 description:
- the exact 40-character live PR head SHA;
- Foxy qualification workflow ID and successful Ubuntu, macOS, Windows and Node 26 LTS job results;
- exact-head SUE Live Benchmark workflow ID and result;
- exact-head external benchmark workflow ID, artifact ID and verifier result;
- external report SHA-256, scanner binary SHA-256, dataset manifest SHA-256 and interpreted coverage;
- current canonical 33-file package-content SHA-256 and confirmation that the bootstrap pin matches the generated package.

The candidate package-content SHA-256 reproduced on Node 26 Ubuntu and macOS at the 3 December 2026 19:08 UTC qualification attempt is `4ffe863f62ad2f52b7b79a96362c56cdbf237f0a90e008eb7ad7e5e7c595b56e`. Both platforms agreed on the 33-file manifest, but package smoke correctly failed because the installer still carried the previous `5a891...` pin. Main installer and the page-contract digest assertion were then synchronized to `4ffe...` and merged into the refreshed candidate. Re-run all exact-head platforms; do not treat the earlier package smoke as a pass. Any changed packaged file invalidates this digest. The qualification workflow must reject a stale pin or any cross-platform package manifest mismatch.

A successful historical check is useful regression history only. Never transfer its pass status to a newer candidate commit.

## 4. Scanner benchmark interpretation — Issue #62

The previously verified external benchmark on an earlier scanner head produced:
- 30 immutable public repositories; 3 complete, 27 partial, 0 failed.
- 5,194 / 62,350 candidate files scanned (8.33%).
- 33,759,801 / 416,490,408 candidate bytes scanned (8.11%).
- 502 candidate alerts.
- `accuracyMetrics: null`; `adjudicationStatus: template_only_unreviewed`; zero trusted benchmark reviewers.

This is alert-discovery and coverage evidence, not TP/FP/FN adjudication, precision, recall or proof of safety. Issue #62 requires:
- Source-grounded labels for every candidate alert (true positive, false positive, duplicate, uncertain or unsupported) with evidence.
- Independently verified positive vulnerability cases and negative controls.
- Two independently verified benchmark reviewers and two Ed25519 attestations. One source-code security reviewer cannot replace these two benchmark signers.
- Exact report, dataset manifest, scanner revision and scanner binary hashes; all bound to the final candidate binary.
- Recompute the score with `node artifacts/api-server/scripts/score-agentshield-external.mjs` using the report, adjudication and trusted-key files.
- Only close #62 when the signed scorer output is complete and the reviewers have approved it. The release workflow re-runs this scorer and fails closed otherwise.

## 5. Hosted VibeSane security — Issue #63 (separate from local Foxy)

Fresh read-only Supabase checks on 3 December confirmed both projects are healthy, but schema/grant histories differ:
- Staging `aojmjxxmsgnipbbrtvlz`: PostgreSQL 17.12, one bootstrap migration; RLS enabled on inspected public tables; no anon privileges returned on inspected tables; authenticated SELECT on `usage` and `audit_runs`, owner-scoped CRUD on `hackathon_redemptions`, service_role CRUD.
- Production `oxtwuylzxyleesfvsvtx`: PostgreSQL 17.6, six historical migrations. RLS enabled, but broad table grants to anon/authenticated remain on several tables. Owner-scoped RLS policies restrict rows, yet `usage` allows owners to update their own plan/quota fields and `github_tokens` has an owner-scoped all-commands policy. Other service-owned tables have deny-all policies. This still needs independent SQL/catalog review and careful migration reconciliation.
- Supabase security advisors on both projects still report leaked-password protection disabled.
- A public SECURITY DEFINER `handle_new_user()` function was observed with EXECUTE ACL shown only for postgres/service_role.

This is a metadata snapshot, not a complete migration review, backup verification, rollback rehearsal or credentialed staging E2E. No SQL/Auth changes were made. Keep Issue #63 open. Do not replay historical SQL, change production grants/Auth or deploy PR #61 as part of this Foxy release.

## 6. Human review — one coordinated review session

Use [FOXY_BETA6_INDEPENDENT_REVIEW_PROTOCOL.md](FOXY_BETA6_INDEPENDENT_REVIEW_PROTOCOL.md) and inspect the live aggregate PR #74 diff against main, including scanner, tests, package build, installer, publisher workflow, rollback docs and residual risks. The reviewer must check out the live PR #74 head and package-content digest at the time review begins.

The review must be a non-author human GitHub APPROVE review on the exact PR #74 head, with the required body markers. A model challenge is optional triage and is not human approval.

Separately, the Issue #62 accuracy scorer requires two independent benchmark adjudicators and signed Ed25519 attestations. That is a second, distinct evidence requirement; it cannot honestly be reduced to one person's source review.

The review must not:
- merge PR #74 or #61;
- publish the tag, GitHub Release, npm package or SLSA provenance;
- enable the website installer;
- change production SQL grants, Auth settings, billing, credentials or secrets;
- close #62 or #63 without their required evidence.

## 7. Release governance gates

Before a release dispatch:
1. Configure main protection with required PR review, stale-review dismissal, latest-push approval, admin enforcement, no force-push/deletion, required conversations, and strict Linux/macOS/Windows plus Node 26 checks.
2. Configure the immutable tag ruleset for `refs/tags/foxy-v*`, prevent deletion/non-fast-forward updates, with no bypass actors.
3. Configure `foxy-github-release` with an independent required reviewer, prevent self-review, and allow only the intended `foxy-v*` tag policy.
4. Configure the read-only governance token as documented, and verify owner-only deployment controls.
5. Obtain exact-head human security approval on PR #74, signed independent scanner accuracy evidence for #62, real-host acceptance for each advertised host/OS, distribution-rights confirmation, assigned incident owners and completed rollback rehearsals.
6. Merge PR #74 only after all preceding checks and independent approval; then run the owner-gated release workflow on the immutable tag and inspect archive/provenance output.
7. Deploy the website installer separately only after verifying exact script bytes, HTTPS, non-HTML response and page state from an independent network.

No release tag or install flag should be created while any gate is open.

## 8. User install and acceptance commands

Public intended command (not live/approved yet):
```bash
curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent auto
```

Safe syntax-only hosted script check (does not execute the downloaded installer):
```bash
curl -fsSL https://vibesane.app/install.sh | bash -n
```

Codespaces pilot from the exact reviewed checkout:
```bash
pnpm install --frozen-lockfile
pnpm --filter @workspace/api-server run build:agentshield
pnpm --filter @workspace/api-server run test:agentshield:phase12
node artifacts/api-server/scripts/package-agentshield-beta.mjs
```

Install the generated local archive into an isolated user prefix; do not use the public curl installer before release:
```bash
npm install --global --prefix "$HOME/.local" --ignore-scripts artifacts/api-server/dist/vibesane-foxy-0.7.0-beta.6.tgz
export PATH="$HOME/.local/bin:$PATH"
mkdir -p "$HOME/foxy-codex-fixture"
git -C "$HOME/foxy-codex-fixture" init -q
foxy install --agent codex --cwd "$HOME/foxy-codex-fixture" --dry-run
```

Review the dry-run configuration plan, then run setup in the disposable fixture, restart Codex, approve the MCP server through Codex's trust flow, and test `status`, `scan_start`, `scan_results`, `verify_remediation`, unauthorized sibling-path denial and disconnect/uninstall. Keep the completion gate advisory for the first pilot.

Current CI qualification targets are Windows, macOS and Linux (Ubuntu). Actual Codex, Claude Code and Cursor acceptance on the operating systems advertised to users is still pending and must be recorded separately. Android/Termux is not a supported installer target in the runtime allowlist. Termux may run the shell syntax check but must not be advertised for installation.

## 9. Incident and rollback

See [FOXY_BETA6_OPERATIONS_AND_ROLLBACK.md](FOXY_BETA6_OPERATIONS_AND_ROLLBACK.md). Current safe posture is no tag/release, installer disabled, local package unpublished and no remote kill switch. Incident roles, security contact and recovery/shutdown rehearsals are still unassigned/not run; do not attest rollback readiness until completed.

## 10. Disposition

**Foxy is an unpublished release candidate, not production-release-ready.** Keep PR #74 draft until exact-head checks and independent review complete. Keep PR #61 draft for the separate hosted SaaS security gate. Do not merge, tag, publish, enable install, or change production based solely on green CI.


## 11. Current engineering continuation — 4 December 2026

- Candidate branch was refreshed on current `main` using a two-parent merge; the PR remains draft and unmerged.
- Shared `scannerFindingContext.ts` is now used by both core and extended scanner engines. It labels non-secret Critical/High alerts found in test/spec/e2e/fixture paths and reduces them to Medium for triage. Credential/key checks retain original severity. Regression tests cover both behaviors.
- RLS auto-exposure inference is limited to standard Supabase API-exposed `public` and `storage` schemas. Internal `auth` and other internal schemas are not assumed to be public API tables. Custom exposed schemas require project configuration and remain an explicit coverage limitation.
- Exact-head SUE run `47180913302` passed on source `781270dec99ede10c8cf89f1fd0f62515c39cdf9`; this is prior to the final two-parent refresh and therefore historical for the current head.
- Node 26 Ubuntu and macOS on source `781270...` independently produced package-content digest `4ffe...`; package/MCP/SQLite tests (41/41) and release-contract tests (26/26) passed on both. Both package smoke jobs correctly failed only because the public bootstrap pin was stale at that time. The pin is now synchronized on current main and the candidate refresh.
- Latest 30-project benchmark run `47180901569` on source `781270...` was still running at the time of this consolidation; it is not evidence for the current merged head. A new push benchmark was queued on the refreshed head.
- Exact-head cross-platform qualification must complete again after the digest correction. Public install remains disabled until a valid immutable GitHub prerelease asset exists and owner-controlled release gates are satisfied.


## 12. Live continuation — 4 December 2026, candidate `a899f3b5f65c5392a7d036d4042fac0791fe2913`

- The candidate's Foxy page now follows the VibeSane homepage visual language and includes a dimensional stacked 3D hero graphic, matching typography/layout, terminal preview, agent strip and install panel. The earlier violet/orbital concept remains preserved in `docs/design/FOXY_VIOLET_ORBITAL_CONCEPT_ON_HOLD.md`; it is explicitly marked ON HOLD and was not deleted or shipped as the selected design.
- The first Node 24.23 full qualification on the prior candidate exposed three test defects (two invalid data-URL imports in newly added helper tests, plus a JWT fixture assertion that contradicted the credential-severity exemption). Those tests have been corrected: the helper is bundled to an OS temp file and imported via `pathToFileURL`; JWT test now asserts the credential retains High severity and receives no fixture demotion.
- Fresh qualification is running against the exact candidate above. Node 26 Ubuntu has passed; Windows is in progress and macOS queued at the last check. The workflow proceeds to Node 24.23 release qualification on all three OSes after the Node 26 matrix succeeds.
- Exact-head SUE run `47183568214` is successful, including frontend typecheck/build, API SUE tests, SUE benchmark, real-world policy benchmark and five-site live core-check benchmark.
- Exact-head external source-only benchmark run `47183556487` is in progress. The older run on `928b9fa...` is still in progress and is not evidence for this head. Issue #62 remains open until the final report is adjudicated and signed by two independent benchmark reviewers.
- PR #74 remains draft/open and mergeable. No merge, tag, GitHub Release, npm publication or public installer activation has occurred. Issue #63 remains open and separate from the local Foxy package.
- The main branch received two installer-only commits to synchronize the bootstrap digest and its page-contract assertion to the measured candidate package manifest. Render deployed commit `eb102662e497a0fe971f5c8e7de96540ef440a18` successfully. This did not enable the install button, publish the package, alter production database/Auth/billing/secrets, or deploy the candidate scanner runtime. Keep the public install flag disabled.
- Current one-command intended install remains `curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent auto`, but it will fail closed until the immutable Beta.6 prerelease asset and release gates exist. Safe remote syntax check: `curl -fsSL https://vibesane.app/install.sh | bash -n`.
