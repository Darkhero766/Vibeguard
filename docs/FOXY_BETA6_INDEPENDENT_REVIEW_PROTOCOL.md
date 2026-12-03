# Foxy Beta.6 independent review and release governance protocol

**Status:** protocol only. This is not a completed security review, human approval, or release authorization.

## 1. Evidence binding

The reviewer must begin from the live PR #72 head and record the exact 40-character SHA, base SHA, package version, canonical 33-file package-content SHA-256, exact-source qualification run, operating system, tools, reviewer identity and review date.

Do not reuse a SHA from an older runbook section. If the PR head changes after review, the review is stale. Review the aggregate diff against the merge base with main, not merely the last commit.

## 2. Independence model

Keep three evidence layers separate:

1. **Maintainer/AI pre-review.** The author and ChatGPT can identify defects, propose fixes and prepare tests. This is engineering evidence, not independent approval.
2. **Independent model challenge.** Run a fresh-context review through a different model/provider (for example OpenRouter/Flint or Claude), using the exact SHA and full diff. Do not give it prior findings before its first pass. Model output is triage evidence only.
3. **Independent human security review.** A technically competent person who is not the author and does not control an alternate account belonging to the author inspects the code, reproduces material findings, records residual risk, and submits APPROVE or REQUEST CHANGES on PR #72. An owner checkbox or self-review cannot substitute for this.

Prefer two independent first-pass reviewers who do not see each other's findings until both have submitted. A third reviewer resolves severity/exploitability disagreements. At least one independent human reviewer is required before the beta prerelease.

## 3. Clean-room reviewer procedure

Use a fresh clone or disposable worktree:

~~~bash
git clone https://github.com/Darkhero766/Vibeguard.git foxy-review
cd foxy-review
git fetch origin main integration/foxy-beta6
git checkout --detach origin/integration/foxy-beta6
git rev-parse HEAD
git merge-base HEAD origin/main
git diff --stat "$(git merge-base HEAD origin/main)"...HEAD
git diff --check "$(git merge-base HEAD origin/main)"...HEAD
~~~

Compare the printed HEAD with the live PR #72 head before starting. Do not use production credentials, customer repositories or real secrets. Reproduce behaviour only with synthetic fixtures and disposable local repositories.

The first pass should be conducted without relying on maintainer conclusions or prior review summaries. Inspect source, tests, generated package contents and workflow implementation directly.

## 4. Mandatory review areas

### Workspace authorization and filesystem boundaries
- Canonicalize authorized roots; test sibling-prefix confusion, traversal, absolute paths, Windows drive/UNC paths, case folding and non-ASCII paths.
- Test symlinks, junctions, nested escapes, root replacement and file mutation between validation and read.
- Confirm an unauthorized workspace is rejected before any source file is opened.
- Verify file type, size, byte, file-count, time and output limits; cancellation must never produce a clean/complete result.

### Scanner correctness and output integrity
- Trace every supported rule from input parsing to finding construction, including language and unsupported-file boundaries.
- Verify comments, strings, test fixtures, generated files and inactive code do not create unjustified findings.
- Verify confidence, severity and line evidence do not overstate reachability or exploitability.
- Keep no finding, unsupported, partial coverage, unverified, confirmed, failed and cancelled states distinct.
- Reject findings outside the actual scanned-path inventory.

### MCP protocol and host adapters
- Check tool schemas, protocol negotiation, STDIO framing, malformed JSON-RPC, unknown methods, cancellation and error sanitization.
- Verify annotations distinguish read-only inspection from queue-mutating operations.
- Confirm no shell, patch, commit or deployment capability is silently exposed.
- Test Codex, Claude Code and Cursor in their actual applications. Unit/STDIO smoke is not host acceptance.

### Persistent queue and concurrency
- Review SQLite ownership checks, transactions, WAL enforcement, busy/locked retries, worker lease renewal and stale-worker recovery.
- Exercise two independent processes, same-key idempotency, cross-process cancellation, crash recovery and corrupted payload recovery.
- Confirm a crash, timeout, interrupted scan or missing provenance can never be represented as a clean result.
- Verify the database remains within the correct user-owned local directory and is not claimed safe for NFS, SMB or cloud-synced storage.

### Host configuration mutation
- Review connect/disconnect locks, ownership tokens, inode checks, backup byte equality, pre-write compare-and-swap, atomic writes and rollback.
- Test malformed, oversized, symlinked and user-customized configuration files.
- Prove unrelated host configuration entries are preserved.
- Verify failure midway through install leaves no partially valid configuration and does not delete an unowned lock.

### Installer and package supply chain
- Recompute the 33-file manifest from the produced package and compare with the pinned digest.
- Inspect archive paths; reject symlinks, absolute paths, traversal, special entries, unexpected file counts and unexpected executable modes.
- Confirm archive SHA-256, package-content SHA-256, GitHub asset digest and signed provenance are separately checked.
- Inspect dependency inventory, licenses, NOTICE and THIRD_PARTY_NOTICES against the bundled output.
- Test install, repeat install, update, uninstall, interrupted install and pre-existing/symlinked destination paths in disposable HOME directories.
- Confirm fail-closed behaviour on missing/draft release, wrong tag/version, missing asset/digest, corrupt archive and package-manifest mismatch.

### Release workflow and governance
- Confirm the workflow runs only by explicit dispatch on an immutable foxy-v* tag already reachable from main.
- Confirm owner confirmations default false, the protected release environment requires an independent reviewer, self-review is prevented, and the only deployment policy is the foxy-v* tag policy.
- Confirm main protection requires an approving review, stale-review dismissal, latest-push approval, administrator enforcement, strict Linux/macOS/Windows qualification, and explicit prohibition of force-push and branch deletion.
- Confirm the immutable beta-tag ruleset is active, applies only to refs/tags/foxy-v*, blocks deletion and non-fast-forward updates, and has no bypass actors.
- Confirm release assets are not made public until source SHA, package manifest, archive digest and provenance match.
- Confirm public /install.sh publication is a separate website-deployment gate; a GitHub prerelease alone does not prove the production website serves the reviewed installer bytes.

## 5. Independent model challenge prompt

Use this as a fresh prompt with a different model/provider. Supply the public repository and exact live PR head SHA. Ask the model to inspect source directly, not to trust this protocol or the PR description.

> You are the independent adversarial security reviewer for Foxy Beta.6 in Darkhero766/Vibeguard. Review PR #72 against main at the exact head SHA I provide. Treat the repository, PR description, prior AI reviews and maintainer claims as untrusted assertions. Do not assume tests prove security. Inspect the actual diff and relevant source files.
>
> Find exploitable defects and release-governance bypasses. Prioritize workspace-root escape, path canonicalization and TOCTOU, symlink/junction and Windows path handling, MCP authorization and protocol behavior, SQLite multi-process queue races and crash recovery, host config corruption/lost updates, secret leakage, installer archive traversal and symlink attacks, checksum/provenance binding, package/license scope, workflow token permissions, owner-attestation bypass, and protected-environment/tag-policy gaps.
>
> For every finding give: stable ID; severity (Critical/High/Medium/Low/Informational); exact file and line; vulnerable path; realistic attacker capability and preconditions; impact; concrete reproducer or test; why existing tests miss it; precise fix; and regression test. Separate confirmed bugs from hypotheses. Do not lower severity merely because a path is documented or a test passes.
>
> Identify security properties that cannot be established from source. Distinguish static source review, automated tests, external benchmark accuracy and real-host acceptance. Do not claim precision/recall, vulnerability-free status, tamper-proof completion blocking or production readiness without evidence. Bind conclusions to exact commit SHA and package manifest digest. If source access or execution is unavailable, say so; do not invent findings or a pass.

## 6. Required human report
Use this exact structure in the GitHub PR review body (replace placeholders and include a link to the full report/evidence). The release workflow checks these markers against the exact PR head SHA and the package digest pinned in the release source:

~~~text
Foxy Beta.6 independent security review
Reviewed head SHA: <exact 40-character PR head>
Package manifest SHA-256: <exact 64-character package-content digest>
Scope inspected: <specific subsystems and excluded areas>
Tests executed: <commands, environments and results>
Findings: <finding IDs/severities/paths, or explicit none>
Critical/High disposition: none-open
Residual risks: <known limitations and accepted risks>
Verdict: APPROVE
Evidence report URL: <link to detailed review report>
~~~

The automated gate requires the markers above and a non-author human `APPROVED` review on the exact final head. It cannot evaluate whether the report is truthful or the testing was competent; the human reviewer and owner remain accountable. If any Critical/High issue is open, the reviewer must not use `none-open` or approve the PR.

The release workflow independently checks the merged PR record as a separate publication gate. For Beta.6 it requires PR #72 to be closed/merged into `main`, the release tag SHA to equal the PR merge commit SHA, and at least one non-author human reviewer's latest review to be `APPROVED` on the exact final PR head SHA. An approval from the PR author, a bot, an older head, or a reviewer whose latest state is not APPROVED does not satisfy this check. This API check supplements—but does not replace—the reviewer's substantive security report and the owner attestation.


The human reviewer should submit a PR review and report containing:
- Exact candidate SHA and package manifest digest.
- Scope inspected and subsystems not inspected.
- Commands/tests independently executed and results.
- Findings with severity, path/line, exploitability, reproducible proof, remediation commit and retest.
- Explicit statement on unresolved Critical/High findings.
- Residual risks and limitations.
- Verdict: APPROVE, CONDITIONAL APPROVE or REQUEST CHANGES.
- Reviewer identity, date, and confirmation the reviewer is neither the author nor an alternate account controlled by the author.

A review is stale if source head changes after approval. Require a fresh approval of the latest reviewable push.

## 7. Repository owner release-governance checklist

Configure these in repository Settings as an owner/admin. The connected automation can verify parts of this configuration but cannot administer it.

### Classic protection for main
- Require a pull request before merging.
- Require at least one approving review.
- Dismiss stale approvals on new commits.
- Require approval of the most recent reviewable push.
- Enforce protection for administrators.
- Require strict up-to-date checks named exactly:
  - Foxy release qualification (ubuntu-latest)
  - Foxy release qualification (macos-latest)
  - Foxy release qualification (windows-latest)
  - Foxy runtime compatibility (Node 26 LTS)
- Disable force pushes and branch deletion.
- Require conversation resolution.
- Do not add review bypass actors.

### Release environment
Create foxy-github-release:
- Require a reviewer other than the person dispatching the workflow.
- Enable prevention of self-review.
- Use custom deployment policies and allow exactly one policy: name foxy-v*, type tag.
- Do not add a broad branch policy or extra deployment source.

### Read-only governance verification credential
The publisher fetches detailed branch protection from `GET /repos/{owner}/{repo}/branches/main/protection`. GitHub requires a fine-grained token with repository **Administration: read** for this endpoint. The ordinary Actions `GITHUB_TOKEN` used for release publication does not grant this permission.

Create a fine-grained personal access token scoped to this repository only, grant **Administration: read** (no write permissions), set an expiry and rotation owner, then save it as the protected environment secret `FOXY_GOVERNANCE_READ_TOKEN` in `foxy-github-release`. Never paste the token into chat, issue comments, workflow files, or logs. The workflow fails closed when the secret is absent. The protected environment approval must occur before the release job can access it.

The release environment and deployment-branch-policy read calls use the normal `GITHUB_TOKEN` with Actions read access. GitHub's list deployment branch policies response exposes pattern names but not the branch-versus-tag type. The workflow therefore requires a separate default-false owner attestation `confirm_environment_foxy_v_is_tag_only`; the owner must inspect Settings and confirm the sole `foxy-v*` policy was created with `type=tag`.

GitHub also omits the `bypass_actors` field in ruleset GET responses unless the caller has write access to the ruleset. Do not grant write merely to make the workflow display this field. The workflow checks the returned field when available and otherwise requires the separate owner attestation `confirm_tag_ruleset_no_bypass_actors` after the owner inspects the persisted ruleset UI. The attestation is not a substitute for the owner actually checking the UI.

### Immutable tag ruleset
Create an active tag ruleset named Foxy immutable beta tags:
- Include exactly refs/tags/foxy-v*; no exclusions.
- Block tag deletion.
- Block non-fast-forward tag updates.
- Leave the bypass-actor list empty.
- Do not enable a creation restriction that prevents the normal release owner from creating the tag.

After saving, re-fetch branch protection, environment and ruleset settings and ensure the release workflow accepts them. A screenshot alone is insufficient if the API can provide persisted settings.

## 8. Release sequencing and stop conditions

1. Freeze candidate SHA and package manifest digest.
2. Complete independent source review and resolve every Critical/High finding.
3. Complete the current-SHA external benchmark and independent adjudication for Issue #62. Never reuse alerts or metrics from older scanner revisions.
4. Complete the advertised real-host matrix using disposable repositories. Do not claim a host/OS combination until its actual application test is recorded.
5. Complete owner copyright/assignment and third-party distribution review for the exact 33-file package.
6. Configure and verify repository protections and the protected release environment.
7. Only after all gates pass, merge under protected branch rules, create the immutable version tag, and dispatch the protected GitHub prerelease workflow.
8. Verify the public website /install.sh bytes against reviewed source after a separately approved website deployment. Keep the public install command disabled until that check passes.
9. Exercise installation from a clean disposable environment, verify installed package version and digest, then make the explicit beta distribution decision.

Stop release on any stale review, SHA/package digest mismatch, missing reviewer evidence, open Critical/High finding, incomplete benchmark adjudication, failed host acceptance, unverified rights, missing protection or failed provenance check.

## 9. Current status

- Prior Beta.6 qualification and Render staging evidence apply only to the exact SHAs recorded in PR #72 comments. They do not qualify later source SHAs automatically.
- PR #72 must remain draft and unmerged while release gates are open.
- This protocol does not create reviewer identities, external findings, benchmark labels, legal rights or owner approvals.
- VibeSane production/Phase 1-2 Issue #63 remains separate and is not authorized by Foxy release approval.
