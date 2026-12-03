# Current release state — 3 December 2026

This status is current as of the latest candidate commit below. Results from an older candidate are retained as historical evidence and must not be reused to qualify a later scanner/package revision.

## Repository and production state

- PR [#72](https://github.com/Darkhero766/Vibeguard/pull/72) was squash-merged into `main` as `29f243cd571c00f3d0187afe4b9d66e6f131f202`.
- PR [#73](https://github.com/Darkhero766/Vibeguard/pull/73) was squash-merged as `0492eef0013a4363cf10d457adb4f2dfdc80174a`. The production Render static website deploy reported `live`; its build generated 12 static pages and passed the Foxy route contract.
- Current `main`: `0492eef0013a4363cf10d457adb4f2dfdc80174a`.
- PR [#74](https://github.com/Darkhero766/Vibeguard/pull/74) remains draft/unmerged. Its current candidate head is `52db0ca4cde6af88ad78084934d64073d0edc174`. It fixes PostgreSQL quoted-identifier RLS-state collisions, permissive UPDATE-policy composition, and the additional false-negative where authenticated users receive a column-only UPDATE grant on `profiles.role`. New tests cover quoted relation/column names, unrelated columns, and grant/revoke behavior.
- The intermediate candidate `cde43d2dceaab9febcebd75e3ae73dacf3c32ba4` failed compilation because of a malformed parser insertion. The corrected `6069a9c` build then exposed a stale installer package pin (`ed6ca...` expected versus `f2e6ac...` produced). The installer pin was updated on the current head to `f2e6ac270d566387c9e3e987b965aaa5cae501c47de4b6d18f18a26292d047fa`; both intermediate failures are retained rather than represented as passes.
- On the current head, Node 26 LTS compatibility passed on Ubuntu, macOS and Windows. SUE Live Benchmark [47098720805](https://github.com/Darkhero766/Vibeguard/actions/runs/47098720805) passed: the five-site live core smoke passed 5/5; the 21-site policy discovery sample had 19 reachable / 2 unreachable sites, 89 PASS / 114 REVIEW / 107 MISSING / 317 N/A check statuses, and only 2 of 12 manually listed gold policy documents found and verified (6 routes fetched but policy unverified, 2 not discovered, 2 site-unreachable). The report explicitly says it is exploratory, static HTML cannot execute client-side JavaScript, and phrase matches are evidence for review, not legal conclusions. This is not a compliance-accuracy result. Exact-head external benchmark [47098709969](https://github.com/Darkhero766/Vibeguard/actions/runs/47098709969) passed and emitted report SHA-256 `0a3d7440d99cab495b55394e443d9063aa1e412fb825175432db2d8475eb193d`; it remains alert-discovery only (30 projects, 3 complete, 27 partial, 502 candidate alerts, `accuracyMetrics: null`). Foxy qualification [47098720837](https://github.com/Darkhero766/Vibeguard/actions/runs/47098720837): Node 26 checks passed on all three OS; Ubuntu and Windows full qualification passed, and macOS full qualification remains queued. Do not assume final matrix success until the workflow completes.
- PR [#75](https://github.com/Darkhero766/Vibeguard/pull/75) remains draft/unmerged and contains this release-state record plus the incident/rollback playbook.

## Latest completed predecessor evidence — not the current candidate

The immediately preceding PR #74 head, `a77c71a2d0e66aa0630ef9f570876998ae9ddab7`, completed:
- Foxy qualification run [47095537580](https://github.com/Darkhero766/Vibeguard/actions/runs/47095537580): Ubuntu, macOS and Windows all passed. Each platform artifact reports 446/446 unit/integration regression tests, all eight qualification stages passed, no skipped/failed steps, and matching 33-file package-content digest `ed6ca183303eccafc0380aab865061b88e5cf2fefc1aa943cbcf62b380a2ea2f`.
- Node 26 LTS compatibility passed on Ubuntu, macOS and Windows in that workflow. The per-platform qualification evidence itself reports Node v24.23.0; these are separate checks.
- SUE Live Benchmark run [47095537581](https://github.com/Darkhero766/Vibeguard/actions/runs/47095537581) passed.
- External alert-discovery run [47095530096](https://github.com/Darkhero766/Vibeguard/actions/runs/47095530096) passed and emitted report SHA-256 `618a0434671661904e1913d95de9860ec6a7be0bbe3330d46bebda9979d8b4f1`, dataset manifest SHA-256 `d17164d3c1c0d183a8794342cdd805d4953c7a00a8dfc6e22803667cb78105da`, and scanner binary SHA-256 `b569174dee41f00dfced8a57f7970d075a9e095e712edb62cd2bfca4442d8697`.

That benchmark is **alert discovery, not adjudicated accuracy**: 30 pinned projects, 3 complete and 27 partial, 0 failed; 5,194/62,350 supported candidate files (8.33%), 33,759,801/416,490,408 bytes (8.11%), 502 unadjudicated alerts, and `accuracyMetrics: null`. Its reviewer trust store contains no verified reviewers and its adjudication file is a template. These values do not establish precision, recall, false-positive rate, or false-negative rate. The current scanner head must produce a fresh report, and the final report still requires independent adjudication.

## Release state

- The `foxy-v0.7.0-beta.6` tag and GitHub Release do not exist. No archive has been published.
- The production Foxy page is present, but the installer control remains fail-closed. No public installer enablement, npm publication, or GitHub release has occurred.
- The current candidate 33-file package-content SHA-256 is `f2e6ac270d566387c9e3e987b965aaa5cae501c47de4b6d18f18a26292d047fa`; the candidate bootstrap installer is pinned to this exact digest. Exact-head multi-platform qualification is still running, so this is a build-time digest, not a release archive digest.
- No Supabase migration, production SQL grant, Auth setting, billing, customer-data, API secret, or production service-configuration change was made by PRs #73–#75.

## Gates still open

- [Issue #62](https://github.com/Darkhero766/Vibeguard/issues/62): independent TP/FP/FN adjudication, trusted reviewer keys/signatures, positive/negative ground truth, precision and recall remain absent. The current PR #74 head needs its own report; a successful source-only sample does not close this gate.
- [Issue #63](https://github.com/Darkhero766/Vibeguard/issues/63): live migration/catalog reconciliation, independent SQL review, restorable-backup and rollback rehearsal, credentialed staging OAuth/billing/Auth E2E, Auth security-advisor review, and separate explicit production authorization remain open. Do not run proposed SQL against production from this runbook.
- Actual Codex CLI, Claude Code, and Cursor app-level acceptance remains separate from CI. Do not advertise an adapter/OS combination until its real-host result is recorded.
- Repository governance remains incomplete: `main.protected=false` was previously observed, no tag ruleset was returned, detailed branch-protection access is not available to the current connection, and the `foxy-github-release` environment's reviewer/policy settings remain unverified.
- Independent human security approval, legal ownership/assignment confirmation, incident-owner assignment, private security-contact verification, and rollback rehearsals have not been recorded. AI-assisted review and CI are not substitutes.

**Disposition: not release-ready.** Keep PRs #74 and #75 draft/unmerged pending exact-head checks and independent human review. Keep the installer disabled; create no tag/release, publish no archive or npm package, and do not change production DB/Auth/billing/secrets. The operations playbook documents the required response process but does not attest that operational readiness, owners, or rehearsals are complete.

---


## Historical release-state notice — 2 December 2026 (superseded)

PR #72's live head is the only authoritative candidate revision. The dated candidate snapshots later in this file are historical evidence and must not be reused to qualify a newer head. Always bind qualification, package digest, independent review, external benchmark and host acceptance to the exact live PR head.

The release publisher's governance checks were hardened on this branch to fail closed unless main has at least one approving review, stale reviews are dismissed, the latest push is approved by someone else, administrator enforcement is active, force-push and deletion are disabled, and the strict Windows/macOS/Linux qualification checks plus the Node 26 LTS compatibility check are required. It also requires the release environment to have exactly one foxy-v* tag policy. These source checks still require passing CI and owner/admin configuration in GitHub Settings.

New reviewer handoff: [FOXY_BETA6_INDEPENDENT_REVIEW_PROTOCOL.md](FOXY_BETA6_INDEPENDENT_REVIEW_PROTOCOL.md). It defines a clean-room review, a separate model-challenge pass, an independent human review, mandatory security scope, reviewer report format and exact repository governance settings.

**Do not treat model review as independent human approval.** Do not publish, merge or deploy production until the human review, Issue #62 adjudication, real-host acceptance, rights verification and governance settings are all complete.

### Protected workflow governance credential

The release job reads detailed `main` branch protection using the GitHub REST `GET /branches/main/protection` endpoint. It requires a fine-grained PAT with repository-scoped **Administration: read**. Create it for this repository only, grant no write permissions, set an expiry, and store it as the protected environment secret `FOXY_GOVERNANCE_READ_TOKEN` under `foxy-github-release`. Never send the token in chat or commit it. The release job fails closed when the secret is missing or cannot read the branch-protection response. The protected publisher also recomputes Issue #62's signed scorer output from `artifacts/api-server/release-evidence/foxy-beta6/` and checks that the scanner-binary SHA-256 equals `package/dist/agentshield.mjs` inside the exact archive. See the [external accuracy evidence instructions](../artifacts/api-server/release-evidence/foxy-beta6/README.md). A closed issue or owner checkbox without the raw report, signed adjudication and trusted public-key file will fail release validation. The other deployment controls use `GITHUB_TOKEN` with Actions read access. During workflow dispatch, `confirm_environment_foxy_v_is_tag_only` is required because GitHub's policy-list read response omits type; `confirm_tag_ruleset_no_bypass_actors` is required because read-only ruleset responses may omit bypass actors. Inspect these values in repository Settings before attesting.


The environment-policy list endpoint returns pattern names but not the policy's branch/tag type. The owner must inspect the single `foxy-v*` deployment policy in Settings and confirm it is `type=tag`, then select the default-false `confirm_environment_foxy_v_is_tag_only` input during a release dispatch. Likewise, read-only ruleset responses may omit `bypass_actors`; the owner must inspect the persisted ruleset and attest there are zero bypass actors with `confirm_tag_ruleset_no_bypass_actors`. These are explicit owner attestations for fields the read API does not disclose, not automated API verification.


---

# Foxy installer and release runbook

Status: implementation and release-operational guidance for the unpublished beta candidate. No package publication or deployment is performed by this document.

## Latest completed qualification snapshot — 1 December 2026

This section records the most recent completed exact-source qualification
snapshot available when it was written. It is tied only to the SHA and run
listed below. The branch can advance after this checkpoint: always use PR #72's
live head SHA and require a successful qualification run for that exact SHA
before merging or releasing. Do not use run #478 to validate later commits.

- PR: [#72](https://github.com/Darkhero766/Vibeguard/pull/72), open, draft,
  unmerged; base `main` at `cf3ed4b206be3496e0ee334aa54869661748b057`.
- Exact candidate SHA at this checkpoint:
  `9a92d04669762e3a127612c33bfe6df5756b543e`.
- Exact-source CI: [Foxy qualification #478](https://github.com/Darkhero766/Vibeguard/actions/runs/46492447812)
  completed successfully on this SHA. Ubuntu, macOS and Windows each passed
  `pnpm run foxy:qualify` and 431/431 regression tests, with no qualification
  failures or failed steps.
- The canonical 33-file package manifest digest was identical on all three
  platforms:
  `29f1a8d04131cdb06693bd65dee520d682976077fc7151946145a3eeb8c47648`.
- Staging qualification verified the exact source SHA and
  `installEnabled=false` on every platform.
- The SARIF and public capability-registry versions now use the canonical
  `AGENTSHIELD_VERSION`. The website post-build guard checks the built
  `/install.sh` against the reviewed source and validates its version/hash.
  `.gitattributes` enforces LF for shell files. The bootstrap uses
  `TMPDIR` where valid and a private `$HOME/.cache` fallback.
- Added the post-deployment verifier:
  `pnpm --filter @workspace/vibeguard run verify:foxy:installer`. It checks
  HTTPS and official-host redirects, HTTP 200, non-HTML response and exact
  byte equality with the checked-in Bash installer. It has **not** passed
  against production because this candidate has not been deployed.
- No GitHub Release, tag, package publication, website deployment or production
  DB/Auth/billing/configuration change has been made.
- A read-only GitHub branch lookup on 1 December reported `main.protected=false`,
  `protection.enabled=false`, and required-status-check enforcement off. The
  repository ruleset query returned an empty list and the Releases endpoint
  returned an empty list. Therefore main protection, the tag ruleset and the
  release environment must be configured/verified in repository Settings;
  source code cannot substitute for those account-level settings.
- The connected read path could not inspect the `foxy-github-release`
  environment's protection rules. Treat its independent reviewer, self-review
  prevention and deployment policy as unverified until checked in GitHub.
- The release publisher now has eight default-false inputs. It checks that
  `main` is protected and has strict required checks named
  `Foxy release qualification (ubuntu-latest)`,
  `Foxy release qualification (macos-latest)` and
  `Foxy release qualification (windows-latest)` and
  `Foxy runtime compatibility (Node 26 LTS)`; it also refuses publication
  while issue #62 is open. The separate owner attestation covers at least one
  approving PR review, stale-review dismissal, and no force-push/deletion.

### Remaining gates (not satisfied by CI)

1. Configure and verify the `foxy-github-release` environment with an
   independent required reviewer, self-review prevention and an exact
   `foxy-v*` deployment policy. The repository ruleset query returned no
   rulesets, so the immutable `Foxy immutable beta tags` ruleset is not
   configured/verified.
2. Protect `main` with required PR review and exact-head qualification checks,
   and disable direct/force pushes and branch deletion. Verify the saved
   settings before merging.
3. Obtain an independent human security review tied to the final exact SHA.
4. Run actual install, discovery, read-only tool-policy and completion-gate
   acceptance in Codex CLI, Claude Code and Cursor on every advertised host/OS.
   Keep enforcement advisory during the first pilot.
5. Close [scanner-accuracy issue #62](https://github.com/Darkhero766/Vibeguard/issues/62):
   30 pinned public/licensed or intentionally vulnerable fixtures, independent
   TP/FP/FN adjudication, per-rule/per-severity precision/recall, coverage,
   performance and human signoff. Synthetic benchmarks do not satisfy it.
6. Close [production-security issue #63](https://github.com/Darkhero766/Vibeguard/issues/63):
   live migration/catalog reconciliation, independent SQL review, verified
   restorable backup and rollback rehearsal, staging-only credentialed OAuth,
   billing/quota and Auth E2E, and separate explicit production authorization.
7. Obtain explicit ownership/assignment, contributor-rights and third-party
   distribution clearance for the exact 33-file package.

Do not merge, tag, publish or deploy until these gates have been independently
evidenced and the final source revision has been requalified.

---


## User install experience

One Bash bootstrap is used for macOS, Linux and Windows 10/11 through Git Bash. After the owner publishes the exact, reviewed GitHub prerelease archive and the website deployment includes the bootstrap script, users run this same command from the project root:

```bash
curl -fsSL https://vibesane.app/install.sh | bash
```

Choose one host explicitly:

```bash
curl -fsSL https://vibesane.app/install.sh | bash -s -- --agent codex
```

On Windows, install Git for Windows, open Git Bash (not native PowerShell or Command Prompt), navigate to the project root, and run the same command. Git Bash supplies the Bash runtime used by the installer; Node.js, Git, curl and tar must be available there. Native PowerShell is not a supported shell for this `curl | bash` command.

The bootstrap is pinned to Foxy `0.7.0-beta.6` and its matching GitHub prerelease tag. It requires Node.js 24.22.3+ (24.x LTS) or 26.13.1+ (26.x LTS), Git, curl and tar. It checks the GitHub release API for a published, non-draft prerelease, verifies the exact release asset name and GitHub SHA-256 digest, rejects unsafe archive paths and links, validates the package identity/runtime/license metadata, and installs a user-local copy under `~/.local/share/foxy` with `~/.local/bin` launchers for `foxy`, `vibesane`, `vibesane-mcp` and `vibesane-cursor-stop`. It does not use npm, modify a global npm installation, run package lifecycle scripts, or execute repository code. The only project configuration changes occur later through `foxy install`, which previews the exact workspace MCP entries and requires interactive consent unless the user explicitly supplies `--yes`. In a non-interactive bootstrap, the verified CLI is installed but the consent prompt is not started; the user runs `foxy install` from an interactive project terminal.

The archive contains the Foxy-scoped Apache-2.0 `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.txt`. That makes the package self-describing; it does not by itself establish that every contribution is legally owned or cleared for public distribution. Complete the ownership and attribution review below before publishing a public release.

The public URL is not live until an owner-approved website deployment includes the latest script. The GitHub Release asset is also not published yet, so this candidate bootstrap safely stops before installation today.

### GitHub prerelease publishing for the curl-first channel

Draft PR #72 (`integration/foxy-beta6`) contains `.github/workflows/foxy-github-release.yml` on a clean branch based directly on `main`. The PR remains draft and unmerged. This is a separate distribution path from npm and is the workflow that creates the GitHub Release asset expected by `install.sh`.

- The workflow is `workflow_dispatch` only. It has no automatic push, tag, or release trigger; all eight release/owner confirmation inputs default to `false`.
- The selected ref must be `foxy-v<package-version>`, and the exact tag commit must already be reachable from `main`. The workflow checks out the immutable event SHA in each job.
- Windows, macOS and Ubuntu/Linux each run the complete source-matched qualification. The aggregate job rejects failed/skipped stages, mismatched SHAs, incorrect package evidence, or any difference in the 33-file canonical package manifest.
- One archive is built from that exact tag. Its package manifest, license, archive filename, size and SHA-256 are checked before it is uploaded.
- The archive receives a signed SLSA v1 build-provenance attestation using the pinned `actions/attest@v4.2.2` action. The publish job verifies the signature, repository identity, exact signing workflow, source commit and tag ref, and rejects self-hosted-runner provenance before creating a release. The job requires GitHub CLI 2.102.1 or newer because earlier CLI builds had an overly broad exact-workflow identity check; the pinned release workflow fails closed on an older CLI.
- A source-matched `foxy-release-evidence.json` sidecar is uploaded with the archive. It records the source SHA, package version, package content hash, archive SHA-256, file count and license. The workflow reads the draft release back and verifies both the archive and evidence sidecar are present before publishing.
- The publisher first creates a draft prerelease, uploads the archive and evidence sidecar, reads the release back, and verifies the asset names, sizes, URLs, uploaded state and GitHub `digest` field against the locally computed SHA-256 values. It publishes the draft only after those comparisons succeed. The installer independently requires a non-draft prerelease and validates the archive digest before extraction. GitHub documents the release asset `digest` response field in its [REST API release-assets reference](https://docs.github.com/en/rest/releases/assets).
- The publisher requires eight default-false attestations: publication approval; independent security review of the exact SHA; real-host acceptance for every advertised host/OS combination; no-bypass tag-ruleset verification; main-branch protection; closure of scanner-accuracy issue #62 with independently adjudicated external TP/FP/FN; distribution-rights clearance for the exact package manifest; and operational rollback/incident ownership. The workflow checks that `main` is protected and that the strict Ubuntu/macOS/Windows Foxy checks and the Node 26 LTS compatibility check are required, and it refuses publication while issue #62 is open. The owner separately attests that `main` requires at least one approving PR review, dismisses stale approvals, and blocks force-push/deletion; the branch-summary API does not expose those detailed settings to this workflow. A closed issue alone is not proof of benchmark quality. The `foxy-github-release` environment must require an independent reviewer and prevent self-review.

**Required owner setup before any release:** add a protected GitHub Environment named `foxy-github-release`; require at least one reviewer other than the initiator; restrict deployment refs to `foxy-v*`; and create a tag ruleset for `foxy-v*` that prevents updates and deletion after creation. Limit tag creation to release maintainers. Protect `main` with at least one approving PR review, strict required checks for Ubuntu/macOS/Windows Foxy qualification and Node 26 LTS compatibility, and no force-push or deletion. The release workflow reads the branch object and refuses publication if this protection contract is absent. Preserve the written independent-review report and live-host acceptance matrix for the exact release SHA.

Before it uploads the release asset, the workflow reads the `foxy-github-release` environment and its deployment branch policies. It fails closed unless the environment has a required-reviewers protection rule with at least one reviewer, `prevent_self_review=true`, custom deployment branch policies enabled, and an exact `foxy-v*` policy. GitHub's environment and branch-policy API exposes these settings and patterns; see the [environment API](https://docs.github.com/en/rest/deployments/environments) and [deployment branch policy API](https://docs.github.com/en/rest/deployments/branch-policies).

The workflow also runs as part of the cross-platform qualification trigger when its own file changes, so changes to the release controls cannot silently bypass the qualification path.

The publisher additionally requires a repository ruleset named **Foxy immutable beta tags**. It must target tags, be active, include only `refs/tags/foxy-v*`, have no exclusions or bypass actors, and enable both the `deletion` and `non_fast_forward` rules. This prevents an already-used release tag from being removed or moved after distribution. The workflow reads the ruleset back and refuses publication if any part of this contract is absent. When the GitHub workflow token cannot read the `bypass_actors` field, the fourth default-false dispatch input `confirm_tag_ruleset_no_bypass_actors` requires the release owner to explicitly attest that the configured ruleset has no bypass actors; if the API does expose the list, it must be present and empty.

The workflow currently exists only on draft PR #72; it is not present on the default branch and cannot be dispatched there yet. PR #72 is technically mergeable as a Git diff but remains draft and unmerged pending independent review and owner acceptance. A read-only repository check found no configured repository rulesets and no `foxy-v0.7.0-beta.6` tag or release. The publisher therefore cannot pass its immutable-tag gate yet. Do not create the release tag, publish the asset, or enable the website install control until the required ruleset and protected environment are configured and all owner gates are satisfied.

The common Bash bootstrap supports macOS/Linux and Windows 10/11 through Git Bash. It does not run in native PowerShell or Command Prompt. The separate npm-based PowerShell script is not part of this release channel and must not be advertised. The npm Trusted Publishing workflow is independent and remains disabled.

### Verifying a downloaded release independently

Install GitHub CLI 2.102.1 or newer, download the `vibesane-foxy-0.7.0-beta.6.tgz` asset and the attached `foxy-release-evidence.json`, then verify the signed SLSA provenance. Replace the tag and source SHA with the exact values in the release evidence file:

```bash
gh attestation verify vibesane-foxy-0.7.0-beta.6.tgz \
  --repo Darkhero766/Vibeguard \
  --signer-workflow Darkhero766/Vibeguard/.github/workflows/foxy-github-release.yml \
  --source-digest <SOURCE_COMMIT_SHA> \
  --source-ref refs/tags/foxy-v0.7.0-beta.6 \
  --cert-oidc-issuer https://token.actions.githubusercontent.com \
  --deny-self-hosted-runners \
  --predicate-type https://slsa.dev/provenance/v1
```

The GitHub installer also checks the release asset SHA-256 returned by the GitHub Releases API before extraction. The attestation command adds a separate cryptographic check that the archive was built by the expected GitHub Actions workflow from the stated source revision. Provenance establishes origin and build traceability; it does not prove the source is vulnerability-free or replace independent review. GitHub's built-in artifact attestation provides SLSA v1.0 Build Level 2; this workflow does not claim Build Level 3. Level 3 would require a separately hardened reusable build workflow that isolates the build instructions from the caller. See [GitHub's SLSA level guidance](https://docs.github.com/en/actions/concepts/security/artifact-attestations#slsa-levels-for-artifact-attestations).

## One-command local qualification

From the repository root, with Node.js 24.22.3+ (24.x LTS) or 26.13.1+ (26.x LTS), enable pnpm 10.34.9 and install the frozen workspace dependencies once:

```bash
corepack enable
corepack prepare pnpm@10.34.9 --activate
pnpm install --frozen-lockfile
pnpm run foxy:qualify
```

This is a tests/build-only command. It runs workspace TypeScript project references, VibeSane and API typechecks, SUE regression tests, the Foxy website source contract, the VibeSane website build, the staging installer-disabled guard, the static `/foxy` preview build and contract, connector/installer tests, and the full Foxy release qualification. It stops on the first failure and prints a JSON summary. It does not create a release tag, publish a package, deploy a website, run database migrations, or change production. It does not replace real-host acceptance in Codex CLI, Claude Code and Cursor.

The VibeSane website exposes the Foxy product page at `/foxy` in desktop/mobile navigation and the footer. The page is deliberately pre-release by default. `VITE_FOXY_BETA_INSTALL_ENABLED` must be explicitly set to the exact string `true` before the installer command is rendered; staging builds reject that setting. Do not enable it until the exact release SHA has passed independent review, live host acceptance, owner approval, and the protected release workflow.

## Foxy lifecycle commands

```text
foxy install --agent auto     Detect hosts and preview exact project MCP edits
foxy doctor                   Check local runtime and host configuration
foxy status                   Report local scan/gate status
foxy update                   Future updater; not available for the curl preview yet
foxy scan --changed           Scan supported changed files
foxy verify --changed         Verify the changed-file remediation state
foxy disconnect --agent all   Remove exact managed MCP entries from supported hosts
foxy uninstall                Remove exact workspace MCP entries plus matching
                              Claude Code and Codex hooks/skill
rm -f ~/.local/bin/foxy
rm -rf ~/.local/share/foxy/releases/<version>
                              Remove the curl-installed user-local CLI package
```

`foxy uninstall` intentionally preserves Foxy local scan data, baselines, SQLite queue state and per-user backups. It refuses to remove customized MCP entries or a modified Codex skill. Manually copied Cursor hooks are not silently removed by this command. The curl bootstrap does not yet provide an automatic CLI self-update or full user-local package removal command.

## Supported hosts

| Host | Workspace MCP config | Additional integration |
|---|---|---|
| Claude Code | `.mcp.json` | Optional project hooks, separately approved |
| Codex CLI | `.codex/config.toml` | Optional Stop hook and bundled skill |
| Cursor | `.cursor/mcp.json` | No implicit lifecycle hook installation |
| Gemini CLI | `.gemini/settings.json` | MCP registration |
| Roo Code | `.roo/mcp.json` | MCP registration |
| GitHub Copilot / VS Code | Workspace `.mcp.json` | VS Code may require `chat.mcp.workspaceRootConfig.enabled` |

The website offers host selection, but local detection is still authoritative. A website cannot modify the user's machine or grant host trust. After install, users restart the selected agent and approve the project server using that host's trust controls.

## Release gates before enabling the website install button

1. Review the focused PR #72 integration from `main`; keep the PR draft until independent security and host-acceptance reviews are recorded.
2. Run current exact-source qualification on Windows, macOS and Ubuntu/Linux. Require all syntax/build, regression, STDIO MCP smoke, curated/holdout/adversarial benchmark, and offline package-archive installation and CLI/MCP smoke checks to pass.
3. Verify the release artifact's source SHA, package content hash, file list and package manifest match on all OSes.
4. Obtain another independent security review of the changed installer, Git config preflight, completion gate, queue, lifecycle and package contents.
5. Obtain live host acceptance for each advertised adapter on supported OSes, including MCP discovery, host trust, scan, status, disconnect, repeat install and uninstall.
6. For the curl-first channel, verify GitHub repository/release ownership, protected release permissions and the exact archive SHA-256. npm scope ownership is a separate requirement only when the later npm channel is enabled.
7. Verify the implemented Apache-2.0 scope, Md Faizal attribution, rights/assignment position and bundled third-party notices against the exact archive. The package license is scoped to Foxy only; it does not license the rest of the monorepo or hosted VibeSane platform.
8. npm Trusted Publishing is deferred with the npm channel. When enabling it later, configure the exact GitHub owner/repository/workflow and protected environment; do not create a long-lived npm token for CI.
9. Add required GitHub environment approval, version/tag policy, provenance verification, rollback and incident ownership.
10. Only then enable the website's `VITE_FOXY_BETA_INSTALL_ENABLED` flag in an owner-approved deployment.

## Licensing and contribution intake

The generated Foxy distribution archive declares `Apache-2.0` and contains `LICENSE`, `NOTICE` and generated `THIRD_PARTY_NOTICES.txt`. The license is deliberately scoped to the distributable package; the repository root has no blanket Apache license. Read `docs/FOXY_LICENSE_AND_OWNERSHIP.md` before adding files to the package allowlist. Foxy contributions use DCO sign-off (`git commit -s`); no CLA is required for the current single-license model. DCO enforcement still requires maintainer review and is not enabled as a GitHub branch rule by this change.

Before release, Md Faizal must confirm that the copyright attribution is supportable for every Foxy-authored package component and that no employer, client, contractor, co-founder or prior contributor owns or controls any included rights. A copyright notice or GitHub account name is not proof of legal ownership. Review each bundled dependency against the exact package output.

## Deferred npm registry channel

PR #72 deliberately ships only the GitHub Release plus curl-first Bash
bootstrap. It does **not** include an npm publication workflow, an npm Trusted
Publisher configuration, or a native PowerShell bootstrap. The reference
`foxy-publish.yml` is not implemented in this branch.

Do not configure npm Trusted Publishing, create a long-lived npm token, or
publish `@vibesane/foxy` from this PR. A separate, independently reviewed
change is required before an npm channel is implemented. That later work must
verify npm organization ownership, legal rights to every packaged component,
the exact package manifest, OIDC identity and protected environment, and
version-bound cross-platform release evidence. npm publication is not required
for the first curl-first GitHub Release channel.

## VibeSane Cloud boundary

Foxy remains local-first and account-independent. Clerk is an optional VibeSane web identity provider through the current Supabase Auth session flow; Supabase remains the application UUID/session authority. A cloud feature must be independently authenticated, server-authorized and opt-in. Do not upload source, diffs, credentials, environment values, prompts or local database contents by default. Cloud scan reports require explicit consent, minimization, retention, deletion and tenant-isolation controls.

## Known non-release claims

- The completion gate is cooperative, not tamper-proof against the same OS user. Use required CI, protected branches and human review as authoritative external enforcement.
- Benchmark fixtures are controlled and synthetic; passing benchmarks do not establish real-world false-positive/false-negative rates.
- Automated CI does not replace live validation in each advertised AI host.
- This runbook does not configure Clerk/Supabase/Render production services, publish npm, deploy the website or merge PR #72.

 
## Final qualification evidence — 30 November 2026

The Foxy code candidate `c472bc8cb63ba1f64518c7d7697e545f2be724b2`
passed [Foxy PR qualification run #46377475437](https://github.com/Darkhero766/Vibeguard/actions/runs/46377475437)
on Windows x64, macOS and Ubuntu/Linux with Node.js 24.23.0. Every platform
reported 431/431 release regression tests passed and zero failures. Source
syntax, workspace project-reference build, standalone scanner build,
connector/installer regressions, MCP STDIO integration smoke,
curated/holdout/additional-adversarial benchmarks, and offline package
install/CLI/MCP smoke all passed. The cross-process cancellation test captures
the worker exit event before awaiting the cancel client, while still requiring
a normal exit and a persisted `cancelled` state.

All three platform reports carry that same source revision, the same 33-file
package manifest and canonical extracted-package SHA-256:
`836e64bb8ae6c3a095182363c768d6dffc2420e0f2540925b917c77392c11914`.
The validator returns `candidate_for_independent_human_review`; this is not
publication approval or a security certification.

The repository SUE workflow also passed on that source revision in
[SUE Live Benchmark run #46377475433](https://github.com/Darkhero766/Vibeguard/actions/runs/46377475433).
Its five-site live core smoke reported 5 reachable and 5 passed. The policy
crawl remains an informational/manual-review artifact: gold comparison is
pending manual review and one linked-page fetch failed. No policy
precision/recall or legal-compliance claim is made.

The publisher workflow is manual-only and has eight default-false owner
confirmations. It has not been dispatched. The repository currently has no
rulesets, and the `foxy-v0.7.0-beta.6` tag/release does not exist. The public
install endpoint and release asset have not been verified as live. Configure
and independently verify the protected release environment, zero-bypass
immutable tag ruleset, distribution rights, incident rollback, real-host
acceptance and public installer delivery before any tag or publication.

The npm registry channel is deferred. No npm publication workflow or Trusted
Publisher is part of PR #72. Production has not been modified by this integration.


## Exact-head qualification evidence binding

A green check on an older commit is not evidence for the current candidate. For every release decision, record the immutable PR head SHA from the live PR metadata and bind all three platform jobs, their source-identity logs, package manifest digests and artifacts to that SHA.

- For a `pull_request` run, treat the PR event's `pull_request.head.sha` and the workflow's `FOXY_EXPECTED_SHA` as the candidate source identity. GitHub's top-level run SHA may represent a synthetic merge ref; it is not a substitute for the candidate head.
- For a `push` run, the event SHA identifies the pushed commit at trigger time. Compare it with the live branch ref before accepting it as the current candidate; a later branch update makes the earlier run historical evidence only.
- Require every platform to emit the successful `verify-foxy-source.mjs` identity check for the same 40-character source SHA. Do not infer source identity from a run title, branch label, PR association, or artifact filename alone.
- Require Linux, macOS and Windows to complete successfully, all release-qualification stages to pass, and the canonical package-content digest to match across all three platforms. Any missing, skipped, cancelled, stale or mismatched platform result is a release stop.
- Keep the PR draft and unmerged while these checks, independent security review, scanner-accuracy adjudication, real-host acceptance and owner-level repository protections remain incomplete.

The workflow must be re-run on every material candidate update. A successful result for a prior source SHA remains useful historical evidence, but it must never be described as qualification of a newer head.
