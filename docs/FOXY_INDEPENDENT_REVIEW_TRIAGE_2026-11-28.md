# Foxy independent security review triage — 28 November 2026

## Decision

**Do not publish publicly. Keep the candidate unpublished and in controlled review only.**

The external review by Claude is a useful partial audit, not a complete security assessment. The reviewer inspected the installer, connector, selected MCP authorization and queue code, package builder and one workflow. The reviewer explicitly did not inspect the scanner rules, full MCP server, complete tests, or real Windows/macOS behavior. The reported 472/472 qualification could not be independently fetched during that review.

The 472/472 automated qualification applies only to exact source commit `ca9de05d00672d9a3148deec13ee2e280f1996eb`. Any follow-up change invalidates that exact-source qualification until a new source-matched run passes. Do not carry the old package hash or pass count forward to a changed build.

## Finding-by-finding disposition

| ID | Severity | Finding | Current disposition |
|---|---|---|---|
| F-01 | High | Repository-local Git clean/process filters can execute during Git status inspection. | **Mitigation implemented; validation pending.** New safe-Git preflight inspects pinned snapshots of repository Git config, linked-worktree common config and worktree config. It rejects executable-capable filter, diff, include, alias, fsmonitor, credential-helper and custom-driver settings before MCP/CLI/gate/installer worktree inspection. Regression tests cover clean filter refusal, related config families and linked worktrees. |
| F-02 | High | A same-user coding agent with shell access can change the local controller config, disable the gate or select advisory mode. | **Threat-model limitation, not a local authentication fix.** The local completion gate is cooperative and can be bypassed by a process with the same OS-user permissions. Product/docs must not describe it as tamper-proof or as an authoritative security boundary. Use required CI checks, protected branches, repository rules and human review for authoritative delivery controls. |
| F-03 | Medium | Connector backups and lock artifacts can be written next to project configuration, where a broad `git add .` may capture them or unrelated MCP credentials. | **Initial mitigation implemented; validation pending.** Persistent backups and lock files now live under a per-user Foxy state directory with owner-only directory/file modes on POSIX. Atomic replacement still uses short-lived same-directory temp files to preserve rename atomicity; corresponding patterns are stored in `.git/info/exclude`. Cross-platform permission, crash and repository-status tests must pass before closure. |
| F-04 | Medium | Absolute Node and package paths plus workspace allowlists in project MCP configuration are machine-specific. | **Initial mitigation implemented; validation pending.** The connector refuses to overwrite a tracked workspace MCP config, and adds untracked host config paths to the repository's local `.git/info/exclude` so machine-specific settings are not accidentally committed. The server path is still absolute within a local install; two-user portability and npx cache refresh behavior need host acceptance. |
| F-05 | Low/Medium | Codex TOML conflict detection used a narrow regular expression. | **Conservative parser implemented; validation pending.** It parses bare, quoted/basic/literal and dotted key segments, table and array-of-table headers, root dotted assignments, and inline-table assignments. It refuses ambiguous relevant syntax instead of rewriting it. New fixtures cover quoted/dotted/array-table collisions and safe unrelated entries. |

### F-01 implementation notes

The preflight is in `artifacts/api-server/scripts/agentshield-safe-git.mjs`. It is called before worktree scans in the MCP server, final gate and CLI, and before the connector writes host configuration. The package builder explicitly includes the module, and the package smoke test asserts that the installed archive contains it.

This is a mitigation for executable-capable settings in the repository's local Git configuration. It does **not** justify a claim that arbitrary hostile operating-system environments, hostile global Git configuration, compromised Git binaries or same-user shell access are contained. Qualification and adversarial retesting are still required.

## Additional public-release blockers

1. **npm namespace ownership:** the reviewer reports that `@vibesane` returned 404 and that ownership was not verified. Treat the scope as unowned/unverified until the package owner checks it from the intended npm account. Do not publish or run the registry-based npx command before that check.
2. **Provenance and release automation:** the qualification workflow is not a package-publishing workflow. Add a separate owner-controlled release workflow with npm trusted publishing/OIDC provenance, protected release conditions, source/version verification, package-content manifest verification and a no-implicit-publish default. Never add secrets to frontend variables.
3. **Action pinning:** the inspected `.github/workflows/agentshield-cross-platform.yml` already pins checkout, pnpm/action-setup and setup-node to full commit SHAs. This does not prove every repository workflow is pinned; audit all workflows before release rather than repeating a blanket claim from this one file.
4. **License:** the generated package manifest still says `UNLICENSED`. The owner must select and verify a license before public distribution; do not choose one on the owner's behalf.
5. **Runtime compatibility:** the package requires Node.js `>=24.15.0` because it uses built-in `node:sqlite`. Decide whether that is an acceptable beta support policy or whether a lower runtime is required, then test the exact supported matrix. Do not lower the engine declaration without validating queue behavior.
6. **Benchmark validity:** the accuracy corpus is synthetic and self-labeled. It is useful for deterministic regression tests, not evidence of real-world false-positive/false-negative rates. Collect consented, privacy-safe real repository evaluations before making accuracy claims.
7. **Audit completeness:** finish review of scanner rules, the full MCP server, all test paths, queue race/failure cases, installer rollback, and actual Windows/macOS hosts. No unresolved High/Critical finding may be waived by a green synthetic test suite.

## Current repository state

- PR #70 remains draft/open/unmerged; do not merge it.
- PR #71 (optional Clerk sign-in) remains draft/open/unmerged and is independent of the Foxy security blockers.
- No production deployment, production configuration change, Clerk provider configuration, npm publication or package release is authorized by this review.
- The current PR #70 head includes unqualified follow-up changes. Run the complete source-matched Foxy qualification on that exact head before treating the patch as validated.
- The npm package remains unpublished. The displayed `npx @vibesane/foxy@beta install` command is a future intended command, not a currently verified public install path.

## Next engineering order

1. Run syntax/build and focused F-01 tests on the current PR head; then run full Windows/macOS/Linux qualification and inspect each OS result.
2. Resolve F-03 so secrets/config backups and lock artifacts cannot be committed with the repository.
3. Resolve F-04 and F-05 with cross-host and cross-platform fixtures.
4. Keep F-02 explicitly cooperative; make CI/branch protection the authoritative control rather than adding a misleading local "human confirmation" check.
5. Audit registry ownership, license, runtime support, all GitHub workflows and provenance before any public-release decision.
6. Complete the remaining independent audit scope and real-host acceptance before changing the PR from draft or considering publication.

No item in this document authorizes merge, deployment, production changes or npm publication.


## 28 November 2026 — installer isolation and Codex TOML follow-up

Current remediation source head: \`14ff463148c005c3b2606b96c078baaf00d52045\`.

Implemented on the draft PR #70 branch (not yet qualified):

- Persistent connector backups are written to the platform-specific per-user Foxy state directory under \`backups/\`, with private directory/file permissions on POSIX.
- Host-config lock files use hashed destination names under the per-user Foxy state directory's \`locks/\`; lock cleanup verifies token and file identity before removal.
- The connector refuses to alter tracked workspace MCP config paths. For untracked project-scoped configs, it adds narrowly allowlisted paths to the repository-local \`.git/info/exclude\`, preserving unrelated excludes. It also ignores short-lived atomic-write temp patterns.
- The Codex config conflict check now parses quoted/basic/literal and dotted TOML key segments plus standard and array-of-table headers; relevant ambiguous syntax fails closed.
- Regression tests were added for private backup/lock placement, local excludes, tracked-config refusal, quoted and dotted table names, array-of-table collisions, inline assignments, comments and unrelated server entries.
- The state-directory helper validates the final directory and returns its canonical path to tolerate normal macOS system symlink ancestors.

Validation state:
- The workflow currently running for this candidate is [Foxy qualification run #46153186892](https://github.com/Darkhero766/Vibeguard/actions/runs/46153186892), source SHA \`14ff463148c005c3b2606b96c078baaf00d52045\`.
- Do not close F-03/F-04/F-05 based on source changes alone. Require the exact-head Windows, macOS and Linux connector tests and full qualification, inspect every job, then repeat independent review of the changed code.
- The earlier 472/472 qualification is still historical evidence for \`ca9de05d00672d9a3148deec13ee2e280f1996eb\` only.
- PR #70 remains draft/open/unmerged and still has an unresolved stacked base. No publication, merge or deployment is authorized.


The preceding run for \`14ff463148c005c3b2606b96c078baaf00d52045\` stopped on macOS/Linux in the website SEO-copy regression because its assertion expected the older phrase \`No repository writes\`. The page copy had already been improved to \`Repository files are never modified\`; the test was corrected to assert the more precise claim. Windows was still running when the two jobs failed. Run #46153329425 is the new full-matrix run after this regression fix; its results are pending.


## 28 November 2026 — installer, update and workspace uninstall candidate

Current source revision: \`28286eb5e1fb2a40c8aaa452a6e1205ff1be75ef\`.
Exact-source workflow: [#46156668487](https://github.com/Darkhero766/Vibeguard/actions/runs/46156668487).

Implemented on the draft PR #70 branch:
- POSIX and PowerShell registry-guarded bootstrap assets; global npm install with lifecycle scripts disabled; consent-first project installer; explicit supported-host selection.
- Website OS + host selection with both script source links. The copy/install control remains disabled until owner-approved package publication and website deployment.
- Unified \`foxy uninstall\` removes exact MCP entries and matching Claude/Codex integrations while preserving unrelated config, modified Codex skills, local scan/baseline/queue state, backups and the global CLI.
- \`foxy update\` is restricted to a verified npm-global installation, checks the official beta dist-tag and refuses checkout/transient-cache updates.
- Added runtime bootstrap fail-closed tests, installer syntax tests, updater location-refusal tests, full uninstall integration tests and modified-Codex-skill preservation tests.
- Package metadata now records the source repository; package file count remains 31; broad “read-only MCP” wording was replaced by the precise repository-file/local-state boundary.

Source-matched qualification evidence from run #46156668487:
- Ubuntu: \`validation_passed_review_required\`; 474/474 tests, MCP STDIO smoke, curated/holdout/adversarial benchmarks and offline package install/CLI/MCP smoke all passed. Package hash \`2353e4e66ef89f09c1ca7d02ffd4d360a83b978177d87284abfba151d7ac0103\`; 31 files.
- macOS: same 474/474 count, same passing gates, same 31-file package hash.
- Windows: completed successfully on the same exact source; 474/474 tests, all smoke/benchmark/package checks passed, 31 files and the same package hash. The complete three-OS workflow concluded success.

The release validator's \`validation_passed_review_required\` result is not a security certification or release approval. The prior F-01/F-03/F-05 fixes and new lifecycle code still need the independent reviewer to inspect the exact final source. F-04 also needs host acceptance on two machines/users and a package/cache refresh test.

Remaining release blockers are unchanged: npm scope/package ownership has not been verified, the generated package still declares \`UNLICENSED\`, trusted-publisher settings have not been configured, public package publication has not been approved, live host acceptance is incomplete, the completion gate is cooperative, benchmarks remain controlled/synthetic, and PR #70 still has stacked-base ancestry to resolve.

No merge, publication, deployment, production configuration or production database change was performed.


Final matrix completion: all jobs in run #46156668487 completed successfully on source SHA \`28286eb5e1fb2a40c8aaa452a6e1205ff1be75ef\`.
- Windows: 474/474, package hash \`2353e4e66ef89f09c1ca7d02ffd4d360a83b978177d87284abfba151d7ac0103\`, 31 files, no failed qualification steps.
- macOS: 474/474, same hash, 31 files, no failed qualification steps.
- Ubuntu: 474/474, same hash, 31 files, no failed qualification steps.
- Workflow conclusion: success. Release validator decision remains \`candidate_for_independent_human_review\`, not publish/merge approval.

PR #70 head subsequently advanced to \`3e7072aa9269a47592358975e3843cc243e4b9fc\` for this documentation-only qualification record. The Foxy source files and packaged content are unchanged from the qualified source SHA above.


## Licensing and contribution-policy implementation — 28 November 2026

The draft Foxy package branch now includes a scoped Apache License 2.0 implementation:
- Source license text: `artifacts/api-server/FOXY-LICENSE-APACHE-2.0.txt`.
- Package notice: `artifacts/api-server/FOXY-NOTICE.txt`, identifying Copyright 2026 Md Faizal for Foxy-authored material.
- The npm package builder copies these to archive-root `LICENSE` and `NOTICE`, sets the package SPDX field to `Apache-2.0`, and explicitly allowlists both files.
- Package normalization now accepts extensionless `LICENSE` and `NOTICE` files.
- The package smoke test verifies license metadata and full license/notice contents both in the tarball and after offline installation.
- Release tests assert that the license scope is Foxy-only, the monorepo is not blanket-licensed, and the DCO contribution policy is present.
- `docs/FOXY_LICENSE_AND_OWNERSHIP.md` records the Foxy distribution boundary, copyright/assignment checks, third-party treatment, trademarks, DCO/CLA choice and manual owner actions. `docs/FOXY_CONTRIBUTING.md` describes the sign-off process.

This resolves the generated `UNLICENSED` metadata blocker at source level only. It does not independently prove that Md Faizal owns every included contribution, complete the third-party rights audit, verify the npm organization/scope, configure npm Trusted Publishing, or authorize publication. The package remains unpublished and PR #70 remains draft/open/unmerged. The generated archive must pass a new exact-source Windows/macOS/Linux qualification before these changes are considered validated.


Final license-validation candidate update:
- Current PR #70 head at this note: `bcbe7c1019bcdc0c12ee5ea38d1d498fa70b3076`.
- Exact-source qualification: [workflow #46159923973](https://github.com/Darkhero766/Vibeguard/actions/runs/46159923973), queued/pending when checked; GitHub returned no matrix jobs yet. Do not claim the license/package-builder changes passed until this run has Windows, macOS and Ubuntu jobs completed successfully, and the artifact content hashes match.
- The final package normalizer accepts only known text extensions plus the two exact extensionless filenames `LICENSE` and `NOTICE`; arbitrary extensionless files remain rejected.
- The private-beta release checklist now includes scoped-license, legal assignment, third-party inventory, npm namespace ownership, Trusted Publishing and DCO checks.


## 28 November 2026 — final-day release engineering follow-up

This section supersedes older workflow/package status statements above. It does not close the independent-review findings or grant release approval.

### Licensing regression diagnosis and correction

The first license-candidate matrix run (#46159923973) failed in the same regression suite on Windows, macOS and Ubuntu: 472 passed and 3 failed. A diagnostic field was added to the release validator so the failing TAP test names are included in the JSON summary. The three failures were stale assumptions introduced by the license update, not scanner/MCP runtime failures:

1. The notice test rejected a repository documentation path inside the archive NOTICE. The package notice was corrected to be self-contained and no longer points to a file outside the archive.
2. The week-four package test still expected 31 archive files. It now expects 33 and explicitly includes package-root `LICENSE` and `NOTICE`.
3. The week-five metadata test still required `UNLICENSED`. It now checks the intended `Apache-2.0` SPDX field and the included license/notice inputs.

These are code/test corrections, not passing qualification evidence. A fresh exact-head matrix run is still required.

### Owner-gated npm publication workflow

Draft PR #70 now contains `.github/workflows/foxy-publish.yml` and structural regression coverage. The workflow:
- is `workflow_dispatch` only; there is no push or release trigger;
- defaults `confirm_publication` to `false`, so the default action is qualification-only;
- rejects anything other than a `foxy-v<package-version>` tag whose exact commit is already reachable from `main`;
- checks out the immutable workflow event SHA in every job to avoid re-resolving a mutable tag between validation and publish;
- requires the Windows/macOS/Ubuntu qualification matrix to pass before the optional publish job can run;
- uses GitHub Environment `npm-release`, `id-token: write`, npm CLI 11.5.1+, Node 24.15, no package-manager cache in the publish job, and npm provenance;
- validates the `@vibesane/foxy` name, exact tag/version, Apache-2.0 metadata, required license/notice files, canonical per-file manifest and archive SHA-256 before invoking npm;
- refuses long-lived npm token environment variables and uses `npm publish --ignore-scripts`.

The workflow is only on draft PR #70 and is not available for dispatch until it is integrated into the default branch. No npm Trusted Publisher or GitHub Environment protection has been configured, and no publish workflow has published a package. Owner-only protections (required reviewers, tag ruleset, trusted-publisher settings and legal rights attestation) remain mandatory.

The offline package regression now also rejects npm lifecycle scripts and any runtime npm dependencies in the generated package. The self-contained package is expected to have no runtime npm dependencies.

### Current exact-source status

- Current candidate branch: `feat/agentshield-cross-platform-autoconnect`.
- Latest recorded branch head at this update: `fb9b9c56005538f7fab9ebb7937224e1fc15c122`. Additional release checklist documentation may move the head again; always check the live PR head before citing any test result.
- A three-OS matrix run on a prior licensing candidate exposed the three stale assertions listed above. All three have been corrected in follow-up commits.
- The latest qualification workflow was queued when this note was written. Do not claim any pass count or release qualification until all three jobs complete successfully for the live PR head and their package manifests/checksums match.
- PR #70 remains draft/open/unmerged. GitHub currently reports `mergeable_state=dirty`; its base branch has advanced beyond the commit on which the feature branch was based (23 commits behind in the observed comparison). Resolve the stack/merge conflicts deliberately after qualification; do not force-push or change the base silently.
- F-02 remains an accepted product limitation: a same-OS-user process can bypass a cooperative local gate. Do not market Foxy as tamper-proof or as a certification.

### Owner-only tasks before the launch decision

1. Confirm legal ownership/assignment and the right to license all Foxy-authored files attributed to Md Faizal; approve third-party dependency notices.
2. Verify npm organization and package ownership for `@vibesane/foxy` using the intended npm owner account; enable 2FA and restrict publish membership.
3. Create GitHub Environment `npm-release` with required reviewer approval and restrict deployment branches/tags; protect `foxy-v*` tags with a ruleset.
4. Configure npm Trusted Publishing for GitHub owner `Darkhero766`, repository `Vibeguard`, workflow filename `foxy-publish.yml`, and environment `npm-release`.
5. Complete an independent review of scanner rules, full MCP server, installer rollback, queue race/error recovery, package contents, and real Claude/Codex/Cursor acceptance on the supported OSes.
6. Inspect exact-head, all-OS qualification artifacts and run the manual preflight with `confirm_publication=false`. Publish only after all gates and explicit owner approval.

No merge, production deployment, website install-button enablement, production configuration change, SQL migration, npm publication or automatic beta invitation is authorized by this engineering work.


### CI package-smoke follow-up and GitGuardian alert triage

- Exact source SHA `6a5ff00268a9b289aa50c6a18804f31fb270c3b3` passed source syntax (56 files), scanner build, the regression suite (477/477), MCP STDIO smoke and all three synthetic benchmark suites on Ubuntu. Its offline package-install/CLI/MCP smoke failed because a newly added assertion called `assert.equal` on the file's local function-based assertion helper. The check was rewritten to use that helper correctly.
- The correction is on the current draft branch in `artifacts/api-server/scripts/test-agentshield-package.mjs`; the new exact-source qualification run is pending. Do not treat the older run as qualified and do not copy the 477/477 number as a complete pass until package smoke also passes on all three OSes.
- GitGuardian incident `35188914` flagged a JSON Web Token at `.replit:65`, commit `5f94f9a823f4d3932973ac5a0fd71fc7079316c0`. Triage verified the JWT payload's Supabase issuer and `role=anon`; it is the client-facing `VITE_SUPABASE_ANON_KEY`, not a `service_role` token. The `.replit` blob SHA is identical on `main`, PR #69's base and PR #70's branch, so this finding predates the Foxy branch and was not introduced by the recent PR #70 work. The token value is intentionally not copied into this record. Treat this specific GitGuardian detector event as a public anon-key false positive, not as evidence of a leaked privileged credential. Do not revoke/rotate it blindly; the owner should confirm the same role in Supabase project settings and resolve/allowlist the GitGuardian incident as a public client key. Continue to protect service-role and secret keys, which must never use a `VITE_` prefix or appear in repository config.

 
## Final exact-source evidence — 28 November 2026

The latest code and workflow candidate is **`e6ab2fcfd373f3473bc6d282eabebfcc105db2c6`**, qualified by [Actions run #46167652859](https://github.com/Darkhero766/Vibeguard/actions/runs/46167652859). All three platform jobs completed successfully:

- Windows x64, Node.js 24.15.0: 477/477 regression tests; all qualification stages passed; offline install/CLI/MCP smoke passed.
- macOS arm64, Node.js 24.15.0: 477/477 regression tests; all qualification stages passed; offline install/CLI/MCP smoke passed.
- Ubuntu/Linux x64, Node.js 24.15.0: 477/477 regression tests; all qualification stages passed; offline install/CLI/MCP smoke passed.

All reports bind to the exact same source SHA, report `validation_passed_review_required` and `candidate_for_independent_human_review`, report no failed or skipped qualification steps, and state `productionTouched=false`. The package is `@vibesane/foxy@0.7.0-beta.6`, 33 files, and the canonical package-content SHA-256 is identical across all three operating systems: `39bb5a4893f49c2a035454bb9ac063eb09e41b5a05a826621558bd2280818b98`. All individual file digests also match. The outer npm `.tgz` wrapper hash/size can vary on Windows due to archive representation; do not claim that the archive wrapper is byte-identical. The extracted 33 package file bytes and digests are identical.

The workflow-level publication gate is now stricter than the individual matrix: `.github/workflows/foxy-publish.yml` downloads all three exact-SHA artifacts and compares the full package file manifest, version and content digest; each report must prove every required step passed, with no failures or skips, before the optional publish job can be eligible. This workflow is manual-only, defaults to `confirm_publication=false`, requires exact versioned `foxy-v*` tag ancestry to `main`, uses immutable SHA checkouts, npm OIDC/provenance, and the protected `npm-release` environment. Structural regression tests cover those controls. The manual publisher has not been dispatched because the PR remains draft and no npm Trusted Publisher/environment has been configured.

The repository workflow audit found 14 workflow YAML files and 28 external action references; all 28 are pinned to immutable 40-character commits. A regression test now checks this invariant repository-wide.

This evidence supersedes the earlier `f97f95a48ffbdd3ef61a3d7da8ef57caf36a4ad3` qualification reference above for code/workflow status. Later branch commits after `e6ab...` update documentation only; the package source and workflow/test candidate qualified by #46167652859 is SHA `e6ab...`.

### Remaining release blockers — unchanged

1. Independent product-security review has **not** been completed. The existing review brief must be updated to this exact source SHA and the reviewer must inspect the actual source, not rely on this triage.
2. Actual live-host acceptance in Claude Code, Codex CLI and Cursor on supported OSes remains incomplete. Synthetic CI MCP smoke is not host acceptance.
3. Owner must attest legal rights/ownership and approve the third-party notices; attribution to Md Faizal is not proof of ownership.
4. Owner must complete npm organization/package ownership, GitHub `npm-release` environment protections, `foxy-v*` tag protection and exact npm Trusted Publishing configuration.
5. PR #70 remains draft/open/unmerged and currently reports `mergeable=false` against its stacked base. The parent PR stack must be reviewed and consolidated deliberately; do not force-push or bypass reviews.
6. No package is published and the npm publisher has not been configured.

**Release disposition:** automated qualification is complete for SHA `e6ab...`; Foxy remains a candidate for independent human review only. It is not yet cleared for a public launch or external beta distribution. No merge, production deployment, website release, npm publication, or tag push has been performed.


## Latest successful Beta.6 license/package qualification — 28 November 2026

The earlier run #46159923973 on source `bcbe7c1019bcdc0c12ee5ea38d1d498fa70b3076` failed the regression stage on all three OSes (472/475). The three failures were stale assertions introduced by the license/package update: a NOTICE test expected a repository path, a week-four test expected 31 files instead of 33, and a week-five test expected `UNLICENSED` instead of `Apache-2.0`. Follow-up commits corrected those tests.

The subsequent exact-source run [#46169706820](https://github.com/Darkhero766/Vibeguard/actions/runs/46169706820) passed on Windows, macOS and Ubuntu/Linux for package source `a0651317c1cb16170d563867adcf5ddff08d5927`:

- Regression suite: **479/479 on each OS**, zero failed/cancelled/skipped.
- TypeScript workspace/frontend/API checks, frontend and standalone preview builds, and connector regression tests passed.
- MCP STDIO integration smoke, curated/holdout/additional-adversarial synthetic benchmarks, and offline package/CLI/MCP smoke passed.
- Package: `@vibesane/foxy@0.7.0-beta.6`, 33 files, canonical package-content SHA-256 `2a0405717fd3a8873e74eded393de73a286c70fd71a2626c24cab841cc7a95fa` identical across all OSes.
- Each report states `validation_passed_review_required`, `candidate_for_independent_human_review`, `qualificationFailures=[]`, and `failedSteps=[]`.

The current PR #70 head at the audit was `68f06d84865fdd17c2677d64a4821263efee5cce`, four commits beyond the qualified package source. Comparing those four commits shows changes only to `FoxyPage.tsx`, static SEO generation, and the corresponding page/preview tests. No packaged Foxy runtime or release workflow file changed in that delta. The current website/SEO delta is not yet verified by an exact-head Actions rerun, so the package result must not be advertised as exact-head qualification for all 85 PR files.

The Apache-2.0 package implementation and 33-file manifest are present, but the legal attribution to Md Faizal remains conditional on the author's rights/assignment verification; npm `@vibesane` organization/package ownership and Trusted Publisher configuration remain unverified. The owner-gated `foxy-publish.yml` exists only on draft PR #70 and is not dispatchable from `main` until safely integrated. Do not set publication confirmation or publish the package.

F-01/F-03/F-04/F-05 have been exercised by the passing automated regression/connector suite on the qualified package source, but this does not replace independent review of the implementation or live-host testing. F-02 remains a cooperative-gate limitation: a same-user process can bypass local controls; authoritative enforcement belongs in required CI, protected branches and human review. Independent security review and actual host acceptance remain open.

GitGuardian incident 35188914 was triaged in the PR discussion as a pre-existing public Supabase anon-key event at `.replit:65` (`role=anon`, identical blob on `main` and the PR base). Verify the role in Supabase project settings and resolve/allowlist only that exact event; do not suppress unrelated service-role or secret-key findings. The earlier VibeSane Security critical signal is separate and needs its own source-level disposition.

**Disposition remains:** candidate for independent human review only; not cleared for merge, public launch, external beta, npm publication or production deployment.


## F-01R submodule clean-filter bypass — remediation implementation

Claude's partial review reported that `git status` in the superproject could descend into a submodule and execute a clean filter defined only in `.git/modules/<path>/config`. My local disposable fixture did not reproduce marker execution from the superproject `git status` call on the current runner. It did confirm that the configured submodule clean filter is executable through Git's path-aware content-cleaning operation (`git hash-object --path=...`), and the guarded superproject status does not descend into submodule worktrees. The original status-specific bypass therefore remains supported by Claude's reproduction report and must be rechecked independently; this patch does not claim to have independently reproduced that exact status path.

The focused remediation prepared on the current PR #70 branch:
- Adds a bounded traversal of the Git common directory's `.git/modules` metadata, including slash-separated module namespaces and nested submodule module directories. Discovered `config` and `config.worktree` files are inspected through the existing no-follow, size-bounded snapshot parser. Unsafe symlinks, unexpected metadata, excessive nesting/entries/files/bytes fail closed.
- Extends the executable-setting denylist to cover pager commands, GPG program overrides, alternate-ref commands, editor/askpass settings, diff/merge tool commands and remote VCS helper overrides. This is additional denylist coverage, not a claim of exhaustive Git-config safety.
- Exports a shared `gitStatusArgs()` helper that adds `--ignore-submodules=all`; the MCP server, CLI and completion gate status collectors use it.
- Adds a synthetic submodule regression with a clean-filter execution positive control using Git's path-aware content-cleaning operation, an assertion that preflight rejects the submodule filter setting, a guarded-status no-marker assertion and checks that the three production status collectors use the helper. Adds five more executable-config key cases.
- Includes `test-agentshield-safe-git.mjs` in the official release-qualification test list.
- Corrects the website, static SEO preview and package README wording: scanning does not edit application source files, while explicit-consent setup can write Foxy-managed project MCP configuration and `.git/info/exclude` metadata.

**Verification status at this update:** GitHub Actions run `46215285642` on commit `801620ce680def76633707ebfc8d6d37645f6ea1` failed the regression stage (483/485 passed). Two failures were identified and corrected in the follow-up commit: the positive-control assumption in the submodule fixture, and a Week 4 package README assertion still expecting the now-corrected absolute read-only claim. A fresh Windows/macOS/Ubuntu matrix has been triggered for exact commit `0c227168be1c874becd064eb2c0bb919a1e02e1b`; its result is pending. F-01R remains an open release blocker until this new exact-source run passes and Claude independently rechecks the fix. The PR-level VibeSane Security check reports the same 2 critical findings (64/100) on the original reviewed head `901ac0e` and the current branch head, so those findings predate this hotfix and remain a separate unresolved PR release blocker. GitGuardian passed with no secrets detected on the current head. Do not reuse historic Beta.6 qualification results for this changed source. No npm publication, tag, merge, deployment or production operation is authorized by this remediation.


## Queue review — Q-01 / Q-02 remediation prepared (29 November 2026)

The independent queue review on the current source identified two defects. The implementation below is being prepared on PR #70's feature branch; do not mark it verified until the new exact-source qualification succeeds.

### Q-01 — malformed queued payload availability failure

- Adds a queued-row-only recovery path. A row whose persisted JSON cannot be decoded is rebuilt from its indexed SQLite columns as a minimal `interrupted` record with an UNKNOWN diagnostic and no result.
- Recovery is performed inside the existing immediate SQLite transaction, updates the row only while it is still `queued`, and verifies the indexed-column/payload agreement before returning.
- `claimNext` quarantines corrupt queued rows and continues to the next valid job. `listJobs`, `getJob`, `requestCancel`, progress and idempotency lookups use the same defensive path.
- Corrupt running and terminal rows are not silently rewritten by the queued recovery helper. Existing stale-worker/shutdown recovery remains responsible for running jobs; other integrity failures remain fail-closed.
- Added a regression with multiple corrupt queued rows plus a healthy job behind them. It checks cancellation, listing, recovery, healthy claiming/completion and that a recoverable queued row does not poison the shared storage health flag.

### Q-02 — stale terminal idempotency result

- Idempotency keys are now operation retry tokens for queued/running work, not a durable cache for completed/failed/cancelled/interrupted scan results. Reusing a key after a terminal state returns an explicit error requiring a new key.
- The MCP submission path computes a content-aware workspace fingerprint before queue submission. Changed-scope scans use the existing bounded `workspaceSnapshot` (Git status, changed path set, base commit and changed-file byte observations). Full-scope scans use the equivalent bounded full-workspace snapshot (HEAD, path inventory and source bytes).
- The queue fingerprint now includes canonical workspace, base scope, scan scope and the snapshot SHA-256. Same-content active requests can coalesce; changed content does not coalesce to a scan of older content. Scan-time before/after snapshot validation remains in place.
- Added regression coverage for identical-content active deduplication, different-content non-deduplication, terminal idempotency-key refusal, fresh-key rescan and invalid snapshot digest rejection. Added a static release regression that checks the MCP SDK wires both snapshot paths into queue submission.

### Scanner and benchmark review

The source-derived scanner/benchmark scope and caveats are recorded in `docs/FOXY_SCANNER_AND_BENCHMARK_REVIEW_2026-11-29.md`. It confirms that Python is a limited pattern heuristic, the SQL policy layer is regex-based and database-disconnected, the AST extensions are selected JS/TS checks (including one-hop selected relative imports and Next.js route syntax checks), and unsupported/ignored/partial inputs must not be represented as clean.

Benchmark reports now explicitly mark their precision/recall as `target_rule_only_per_case`; the additional adversarial benchmark reports off-target findings separately. The curated and holdout thresholds remain synthetic regression gates and are not real-world accuracy claims. Corpus labels and scanner verdict logic were not changed to improve scores.

**Previous verification status — superseded by the exact-source results below.** At the time this paragraph was written, queue changes were pending qualification. Do not use earlier `485/485` F-01R results as evidence for queue changes. The subsequent exact-source qualification is recorded in the final section below.


## Final queue / scanner / benchmark qualification — 29 November 2026

### Exact qualified source

- Candidate source SHA: `67ca0fdc8c6d926dd738d2f6d01aefb0d475cec0`
- PR: [#70](https://github.com/Darkhero766/Vibeguard/pull/70), still draft/open/unmerged.
- GitHub Actions: [run 46255586470](https://github.com/Darkhero766/Vibeguard/actions/runs/46255586470)
- Windows, macOS and Ubuntu qualification jobs all completed successfully on this exact source SHA.
- Each OS reports `validation_passed_review_required`, `candidate_for_independent_human_review`, source revision valid, no qualification failures, no failed steps, and no failed/cancelled/skipped qualification tests.
- Unit/integration/regression: **488/488 on Windows, macOS and Ubuntu**.
- Scanner syntax/build, MCP STDIO integration smoke, curated benchmark, holdout benchmark, additional adversarial benchmark, and offline package install/CLI/MCP smoke all passed on all three OSes.
- Package manifest: 33 files. Identical package-content SHA-256 across Windows/macOS/Ubuntu: `62681d0b87e56d4fb328873b8ec526dd47d33b9758104e4f83c0c196770e3a70`.

The first Windows attempt on the immediately preceding source revision exposed a timing race in the *package smoke test*: the active scan could finish between asserting the second job was queued and issuing its cancellation call. The smoke fixture was made more substantial while remaining inside the 8 MB scan bound, and the test now waits for the durable `cancelled` terminal state when the cancellation request races with claim. The final Windows run passed the revised queued/in-flight cancellation smoke. This was a test determinism correction; no production package code change was required for that issue.

### Q-01 — malformed queued payloads

- Malformed queued payloads are quarantined inside the existing immediate SQLite transaction as minimal `interrupted`/UNKNOWN records, with `result: null`.
- Recovery is row-scoped and conditional on the SQL row still being `queued`. The rebuilt payload is checked against indexed SQLite metadata before commit.
- The queue can continue claiming healthy jobs behind malformed queued rows. Listing, retrieval, cancellation and progress paths use defensive decoding; non-queued corruption remains fail-closed.
- Regressions independently exercise cancellation, listing, claim continuation, healthy job completion, and preservation of queue health.
- The exact-source cross-platform 488-test suites passed.

### Q-02 — stale idempotency

- Idempotency keys now retry/coalesce **active queued/running work only**. Terminal jobs are not returned as cached results; reusing a terminal key returns an explicit error requiring a fresh key.
- The MCP submission path computes the existing bounded content snapshot before asynchronous submission. Changed scans include Git status, changed paths, base commit and changed-file bytes; full scans include HEAD, path inventory and source bytes.
- The queue fingerprint now includes canonical workspace, base ref, scope and the content snapshot SHA-256. Changed source bytes no longer coalesce into a job built for earlier content.
- Regressions exercise 12 simultaneous same-key submissions, cross-process idempotency-key reuse, identical-content active coalescing, changed-content non-coalescing, terminal key rejection and a fresh-key rescan.
- The exact-source cross-platform 488-test suites passed. This is regression evidence, not a stress qualification of arbitrary multi-process contention, disk-full conditions or SQLite/network-filesystem behavior.

### Scanner and benchmark interpretation

The detailed source-derived coverage review is in `docs/FOXY_SCANNER_AND_BENCHMARK_REVIEW_2026-11-29.md`. The scanner is bounded static analysis with heuristics and selected JS/TS AST checks; it is not whole-program analysis, a database permission evaluator, an exploit runner or a certification.

Benchmark reports now identify `metricScope: target_rule_only_per_case`. The additional adversarial benchmark also reports off-target findings separately. The curated (120 cases), holdout (24 cases) and additional adversarial (30 cases) corpora are synthetic challenge/regression corpora. Their thresholds are not real-world precision/recall estimates or evidence that an arbitrary repository is secure. Labels and scanner verdict logic were not changed to improve reported results.

### Remaining release blockers

1. **F-01R independent review:** Claude must replay the original submodule clean-filter reproduction against the exact qualified source SHA and confirm the remediation closes it. The local regression and automated matrix do not substitute for the independent re-review.
2. **F-02 Git-config model:** executable-setting denylist coverage was expanded, but it is not a comprehensive allowlist or a proof that all Git command/config execution paths are safe.
3. **VibeSane Security gate:** current PR check remains failed at **64/100 with two critical findings** across 87 changed files. These must be inspected and explicitly remediated or dispositioned; no suppression/waiver has been made. GitGuardian passed with no secrets detected.
4. **Host acceptance:** live acceptance in Claude Code, Codex CLI, Cursor and other claimed hosts/OS combinations remains separate from CI synthetic MCP smoke.
5. **Ownership and release controls:** legal ownership/third-party rights confirmation, npm package/scope ownership and trusted-publisher/release-environment protections remain owner gates.
6. **PR integration:** PR #70 still targets its stacked base and reports not mergeable. Its draft state must remain unchanged until deliberate stack reconciliation and review.

**Disposition:** automated three-OS qualification is complete for SHA `67ca0fdc8c6d926dd738d2f6d01aefb0d475cec0`. Foxy is a candidate for independent human review only. It is **not cleared for public release, external beta distribution, npm publication, merge or production deployment**. No production resources were modified; no tag was pushed and no package was published.


---

## F-06 / F-02 / N-01 remediation and exact-source qualification — 29 November 2026

### Findings addressed in candidate source `a9f4d704821ea20abec2612600b9324f0d84d2b8`

Claude's independent review reported that a repository-controlled `.git/hooks/post-index-change` could execute during Foxy's `git status` index refresh (F-06), that a denylist did not cover all Git config keys (F-02), and that CLI/gate paths did not consistently establish and preflight the expected repository root before asking Git to resolve it (N-01).

The candidate now applies the following controls:

- **Status hook suppression:** shared `gitStatusArgs()` places `--no-optional-locks` and `-c core.hooksPath=<null device>` before `status`. The null-device spelling is Git-platform-specific: `/dev/null` on POSIX and `NUL` on Windows. The Git subprocess environment also sets `GIT_OPTIONAL_LOCKS=0`.
- **Global/system config isolation:** CLI and gate use a shared sanitized Git environment; MCP uses a fixed allowlisted environment. System and user-global Git config are disabled, injected `GIT_CONFIG_*` variables and repository-redirection variables are removed, and system attributes are disabled. This prevents a caller's global filter definition or inherited Git config environment from silently reintroducing execution behavior.
- **Repository config allowlist:** the preflight still rejects known executable-capable keys first, then rejects every local/worktree/submodule config key not in an explicit allowlist. The allowlist is intentionally narrow and may reject custom Git settings that a developer normally relies on. It is not a claim that every conceivable Git feature is safe.
- **Root preflight ordering:** CLI discovers the nearest `.git` marker using filesystem operations rather than invoking Git, inspects config before its first Git root query, and checks Git's reported root against the preflighted root. MCP now preflights before `rev-parse`; the final gate checks its supplied root before Git queries and verifies the reported root matches. `core.worktree` is explicitly rejected as unapproved.

### Regression evidence

New tests include a positive-control `post-index-change` marker hook (ordinary status runs it; hardened Foxy status must not), a positive-control global clean-filter mapping (ordinary status runs it; sanitized Foxy status must not), rejection of `core.worktree`, `trailer.*.command`, `uploadpack.packObjectsHook` and `gpg.ssh.defaultKeyCommand`, allowlisted ordinary remote/branch config, shared environment sanitization, repository-root discovery, and final-gate preflight.

The exact source SHA above was qualified by [Actions run 46259380914](https://github.com/Darkhero766/Vibeguard/actions/runs/46259380914). Windows, macOS and Ubuntu all completed successfully on that same SHA:

- Unit/integration/regression: **494/494 on each OS**, zero failures.
- Scanner source syntax and build passed.
- MCP STDIO integration smoke passed.
- Curated, holdout and additional adversarial synthetic benchmarks passed.
- Offline package install, CLI and MCP smoke passed.
- The same 33-file package-content SHA-256 was reported on all three OSes: `fd0924f92a910b10ad663b962303951f040510566845fdbaeb9e07e581df6438`.
- Every platform report states `validation_passed_review_required`, `candidate_for_independent_human_review`, `qualificationFailures=[]`, and `failedSteps=[]`.

### Remaining independent and release gates

1. **Independent replay remains required.** Claude should replay F-01R, F-06 (including the hook marker), the hostile global-filter fixture, the config allowlist cases and N-01 against this exact SHA, including the packaged CLI/MCP entry points. The automated cross-platform pass is supporting evidence, not an independent reviewer sign-off.
2. **VibeSane Security remains unresolved.** The latest PR check on documentation head `b519344dfbd1f9adc1adcf944aa6499a7b85d2ae` reports 82/100, one new Critical, 88 changed files checked and 50 configured checks. GitHub exposes no finding annotations or source metadata in that Check Run output, so the exact file/rule is not available from the check summary. An earlier check on code head `a9f4d704821ea20abec2612600b9324f0d84d2b8` transiently reported 0 changed files/0 checks; the subsequent check has the expected 88/50 counts. Do not assume the Critical is a false positive or call the check healthy; inspect the underlying finding before distribution.
3. Live-host acceptance in Claude Code, Codex CLI and Cursor remains separate from CI STDIO smoke.
4. Owner confirmation of legal ownership/third-party rights, npm package ownership and Trusted Publishing/environment protections remains outstanding.
5. PR #70 remains draft/open/unmerged on its stacked base and reports not mergeable; stack reconciliation and formal review remain outstanding.

**Disposition:** exact-source automated qualification is complete for `a9f4d704821ea20abec2612600b9324f0d84d2b8`. F-06/F-02/N-01 have implementation and regression coverage, but remain subject to independent replay and product-security disposition. Foxy is a candidate for independent human review only—not cleared for external beta distribution, public launch, merge, npm publication or production deployment. No production resources, releases, tags or npm packages were changed by this work.
