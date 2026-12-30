# Foxy Beta.6 clean integration branch

## Latest completed qualification snapshot — 1 December 2026

The details below record the most recent completed exact-source qualification
available when written; they refer only to the SHA and run shown. The branch
can advance after this snapshot. Use the live PR #72 head and require a
successful qualification run for that exact SHA before merging or releasing.


- PR #72: open, draft, unmerged; base `main` at
  `cf3ed4b206be3496e0ee334aa54869661748b057`.
- Candidate branch: `integration/foxy-beta6`.
- Exact candidate SHA: `9a92d04669762e3a127612c33bfe6df5756b543e`.
- [Foxy Actions run #478](https://github.com/Darkhero766/Vibeguard/actions/runs/46492447812):
  Ubuntu, macOS and Windows all passed the root one-command qualification,
  431/431 regression tests, with `qualificationFailures=[]` and
  `failedSteps=[]`.
- All platforms reported the same 33-file package SHA-256:
  `29f1a8d04131cdb06693bd65dee520d682976077fc7151946145a3eeb8c47648`.
- Staging installer was disabled and each report carried the exact candidate
  SHA. This is automated candidate evidence, not certification or approval.
- Later remediation aligns SARIF/capability versions with the canonical
  package version, verifies installer output in the site build, enforces LF
  shell-file line endings, and exercises a `TMPDIR`-aware bootstrap.
- The post-deployment live installer verifier is implemented but production
  has not been deployed or checked by this work.

A read-only GitHub lookup at this checkpoint reported `main.protected=false`,
required checks disabled, no repository rulesets and no Releases. The protected
release environment also remains unverified through the connected read path.
The hardened release workflow now requires main protection, the strict
three-platform required checks, closure of issue #62 and eight explicit
default-false attestations. The current PR description and
[installer/release runbook](FOXY_INSTALLER_AND_RELEASE_RUNBOOK.md) record the
remaining owner and human gates. Issues
[#62](https://github.com/Darkhero766/Vibeguard/issues/62) and
[#63](https://github.com/Darkhero766/Vibeguard/issues/63) remain open. No
release/tag/package publication, production deployment, database or service
change has been performed. Keep this PR draft and unmerged.

---

This branch is a selective integration candidate created from `main` commit
`cf3ed4b206be3496e0ee334aa54869661748b057`. It is not a merge of the stacked
PR history and it does not include the Phase 1–2 billing, OAuth, Supabase,
staging or production changes from PR #61.

## Source snapshot

- Foxy candidate source: PR #70 head `9b4a6d0e303a025888f4c193c1be684279d21296`
- Required runtime and completion-gate implementation: PR #69 source carried
  into the PR #70 snapshot.
- Integration target: current `main`, not any stacked topic branch.

## Scope

- AgentShield CLI, MCP STDIO server and SDK, authorized-root checks,
  commit-aware baselines, completion-gate adapters, bounded SQLite job store,
  safe Git metadata inspection, connector and consent-first installer.
- Scanner source modules required by the standalone CLI.
- Synthetic regression tests, source-syntax qualification, benchmark runners,
  package builder and offline package smoke.
- GitHub Release and cross-platform qualification workflows.
- Scoped Apache-2.0 package license and third-party notice.
- The curl-first Bash bootstrap and Foxy operator/release documentation.

The separate npm publication workflow and native PowerShell bootstrap are not
part of the first curl-first distribution channel. This branch does not import
the unrelated web-app, payments, GitHub OAuth, Supabase migration or staging
service changes from the stacked feature history.

## Git preflight correction

The connector and universal installer now discover the worktree from its
filesystem `.git` marker, inspect the pinned repository Git metadata, and only
then permit subsequent Git commands. This prevents `core.worktree` from
redirecting root discovery before the safety check. Connector Git metadata
queries also use the restricted Git environment. A regression test covers
both installer and connector entry points and verifies that rejection occurs
before MCP configuration or `.git/info/exclude` writes.

## Qualification status

**Exact-source qualification passed on 2026-11-30.**

- Foxy code candidate SHA:
  `c472bc8cb63ba1f64518c7d7697e545f2be724b2`
- GitHub Actions: [Foxy qualification #46377475437](https://github.com/Darkhero766/Vibeguard/actions/runs/46377475437)
- Linux, macOS and Windows all passed on the same SHA.
- Each OS passed 431/431 release regression tests with zero failures,
  source-syntax checks, workspace project-reference build, standalone scanner
  build, connector tests, MCP STDIO integration smoke,
  curated/holdout/additional-adversarial benchmarks and offline package
  install/CLI/MCP smoke.
- The 33-file package produced the same canonical SHA-256 on all three OSes:
  `836e64bb8ae6c3a095182363c768d6dffc2420e0f2540925b917c77392c11914`.
- The cross-process cancellation regression registers its worker exit listener
  immediately after spawn and still requires a normal exit and final
  `cancelled` state.
- The validator reports `candidate_for_independent_human_review`, not publish
  approval or a claim that Foxy is vulnerability-free.

The SUE workflow also passed on the same code SHA:
[SUE Live Benchmark #46377475433](https://github.com/Darkhero766/Vibeguard/actions/runs/46377475433).
The five-site live core smoke reported 5 reachable and 5 passed. The policy
benchmark remains a manual-review artifact: gold comparison is
`pending_manual_review`, and one linked-page fetch failed. No policy
precision/recall or legal-compliance claim is made.

## Remaining release gates

1. Independent security review of the exact package and threat model.
2. Real-host MCP install, discovery, read-only behavior and completion-gate
   acceptance for every advertised client/OS combination.
3. Owner-side verification of the final GitHub Release archive, 33-file
   manifest, SHA-256, signed SLSA provenance and release-evidence sidecar.
4. Configure and verify the protected GitHub Release Environment, external
   reviewer requirement, immutable beta-tag ruleset and zero-bypass policy.
5. Complete all eight default-false owner confirmations: release authorization,
   independent review, real-host acceptance, no tag-ruleset bypass actors,
   distribution rights and operational rollback.
6. Verify that the public `/install.sh` endpoint serves this exact reviewed
   bootstrap and that its pinned GitHub Release asset is available.

The first distribution path remains the curl-first Bash installer.
macOS/Linux and Windows Git Bash are the intended paths; native PowerShell and
npm publication are not part of this first release channel. Do not create a
tag, publish an asset, enable the website install control, merge to `main`, or
deploy production until the remaining gates are independently evidenced.
Production has not been modified by this integration work.
