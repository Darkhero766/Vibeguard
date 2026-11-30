# Foxy installer and release runbook

Status: implementation and release-operational guidance for the unpublished beta candidate. No package publication or deployment is performed by this document.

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

The bootstrap is pinned to Foxy `0.7.0-beta.6` and its matching GitHub prerelease tag. It requires Node.js 24.15.0 or newer, Git, curl and tar. It checks the GitHub release API for a published, non-draft prerelease, verifies the exact release asset name and GitHub SHA-256 digest, rejects unsafe archive paths and links, validates the package identity/runtime/license metadata, and installs a user-local copy under `~/.local/share/foxy` with `~/.local/bin` launchers for `foxy`, `vibesane`, `vibesane-mcp` and `vibesane-cursor-stop`. It does not use npm, modify a global npm installation, run package lifecycle scripts, or execute repository code. The only project configuration changes occur later through `foxy install`, which previews the exact workspace MCP entries and requires interactive consent unless the user explicitly supplies `--yes`. In a non-interactive bootstrap, the verified CLI is installed but the consent prompt is not started; the user runs `foxy install` from an interactive project terminal.

The archive contains the Foxy-scoped Apache-2.0 `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.txt`. That makes the package self-describing; it does not by itself establish that every contribution is legally owned or cleared for public distribution. Complete the ownership and attribution review below before publishing a public release.

The public URL is not live until an owner-approved website deployment includes the latest script. The GitHub Release asset is also not published yet, so this candidate bootstrap safely stops before installation today.

### GitHub prerelease publishing for the curl-first channel

The draft PR now includes `.github/workflows/foxy-github-release.yml`. This is a separate distribution path from npm and is the workflow that creates the GitHub Release asset expected by `install.sh`.

- The workflow is `workflow_dispatch` only. It has no automatic push, tag, or release trigger; the release confirmation and three owner-attestation inputs all default to `false`.
- The selected ref must be `foxy-v<package-version>`, and the exact tag commit must already be reachable from `main`. The workflow checks out the immutable event SHA in each job.
- Windows, macOS and Ubuntu/Linux each run the complete source-matched qualification. The aggregate job rejects failed/skipped stages, mismatched SHAs, incorrect package evidence, or any difference in the 33-file canonical package manifest.
- One archive is built from that exact tag. Its package manifest, license, archive filename, size and SHA-256 are checked before it is uploaded.
- The archive receives a signed SLSA v1 build-provenance attestation using the pinned `actions/attest@v4.2.2` action. The publish job verifies the signature, repository identity, exact signing workflow, source commit and tag ref, and rejects self-hosted-runner provenance before creating a release. The job requires GitHub CLI 2.102.1 or newer because earlier CLI builds had an overly broad exact-workflow identity check; the pinned release workflow fails closed on an older CLI.
- A source-matched `foxy-release-evidence.json` sidecar is uploaded with the archive. It records the source SHA, package version, package content hash, archive SHA-256, file count and license. The workflow reads the draft release back and verifies both the archive and evidence sidecar are present before publishing.
- The publisher first creates a draft prerelease, uploads the archive and evidence sidecar, reads the release back, and verifies the asset names, sizes, URLs, uploaded state and GitHub `digest` field against the locally computed SHA-256 values. It publishes the draft only after those comparisons succeed. The installer independently requires a non-draft prerelease and validates the archive digest before extraction. GitHub documents the release asset `digest` response field in its [REST API release-assets reference](https://docs.github.com/en/rest/releases/assets).
- The publishing job requires six default-false dispatch attestations: publication approval, independent security review of the exact SHA, real-host acceptance for every advertised host/OS combination, confirmation that the tag ruleset has no bypass actors, distribution-rights clearance for the exact package manifest (copyright/assignment and third-party licensing), and confirmation that incident ownership, installer shutdown and superseding-release rollback procedures are documented. These are owner attestations, not automated proof. The `foxy-github-release` environment must also be configured with required independent reviewers and self-review disabled.

**Required owner setup before any release:** add a protected GitHub Environment named `foxy-github-release`; require at least one reviewer other than the initiator; restrict deployment refs to `foxy-v*`; and create a tag ruleset for `foxy-v*` that prevents updates and deletion after creation. Limit tag creation to release maintainers. Protect `main` with required reviews and checks. Preserve the written independent-review report and live-host acceptance matrix for the exact release SHA.

Before it uploads the release asset, the workflow reads the `foxy-github-release` environment and its deployment branch policies. It fails closed unless the environment has a required-reviewers protection rule with at least one reviewer, `prevent_self_review=true`, custom deployment branch policies enabled, and an exact `foxy-v*` policy. GitHub's environment and branch-policy API exposes these settings and patterns; see the [environment API](https://docs.github.com/en/rest/deployments/environments) and [deployment branch policy API](https://docs.github.com/en/rest/deployments/branch-policies).

The workflow also runs as part of the cross-platform qualification trigger when its own file changes, so changes to the release controls cannot silently bypass the qualification path.

The publisher additionally requires a repository ruleset named **Foxy immutable beta tags**. It must target tags, be active, include only `refs/tags/foxy-v*`, have no exclusions or bypass actors, and enable both the `deletion` and `non_fast_forward` rules. This prevents an already-used release tag from being removed or moved after distribution. The workflow reads the ruleset back and refuses publication if any part of this contract is absent. When the GitHub workflow token cannot read the `bypass_actors` field, the fourth default-false dispatch input `confirm_tag_ruleset_no_bypass_actors` requires the release owner to explicitly attest that the configured ruleset has no bypass actors; if the API does expose the list, it must be present and empty.

The workflow currently exists only on draft PR #70. It cannot be dispatched from the default branch until the PR dependency stack is reviewed and safely integrated. The current PR is not mergeable. Do not create the release tag, publish the asset, or enable the website install control while the workflow is only on the draft branch.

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

1. Resolve stacked PR #70 ancestry and keep the security branch independently reviewable.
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

## Future npm trusted publisher setup (manual owner action)

This section is not required for the curl-first GitHub Releases channel. It applies only when the later npm-registry channel is approved. First verify that the `vibesane` npm organization exists and that the intended publishing account has owner/admin rights. Enable 2FA, restrict write/publish membership, and confirm that `@vibesane/foxy` is available to the organization. A 404 from `npm view` is not proof that the scope is unowned.

An owner-gated publisher workflow is now included on draft PR #70 at `.github/workflows/foxy-publish.yml`. Its exact npm Trusted Publisher workflow filename is `foxy-publish.yml` (npm asks for the filename, not the path).

The workflow is manual-only and has no push or release trigger. Its `confirm_publication` input defaults to `false`; a false run performs validation and the three-OS qualification without publishing. It rejects non-`foxy-v<package-version>` tags and tags that do not point to a commit already reachable from `main`. The publish job can run only after Windows, macOS and Ubuntu/Linux qualification succeeds, only when the owner explicitly sets `confirm_publication=true`, and only after the protected `npm-release` environment's review gate. It uses npm OIDC/provenance and does not use a long-lived npm token. The job also verifies the package name, exact version, Apache-2.0 metadata, required notice files and archive SHA-256 before invoking npm.

Configure npm Trusted Publishing for:
- package: `@vibesane/foxy`;
- GitHub owner: `Darkhero766`;
- repository: `Vibeguard`;
- workflow filename: `foxy-publish.yml`;
- GitHub environment: `npm-release`.

The workflow currently exists only on draft PR #70 and is not runnable from the default branch until the PR stack is reviewed and safely integrated. No npm Trusted Publisher has been configured and no package has been published. Do not create a long-lived npm token or set `confirm_publication=true` until package ownership, legal rights and independent security gates are complete.

The workflow must use GitHub-hosted runners (self-hosted runners are not currently supported), grant only `id-token: write` plus `contents: read`, and use npm CLI 11.5.1+ with Node.js 22.14.0+ (the Foxy runtime requirement of Node.js 24.15.0 already exceeds this). Use current, full-SHA-pinned GitHub Actions; configure `actions/setup-node` with `registry-url: https://registry.npmjs.org` and disable package-manager caching in the publish job. The `repository.url` in the generated package must exactly match `https://github.com/Darkhero766/Vibeguard.git`. npm validates the exact trusted-publisher workflow filename and, when configured, environment name; verify spelling and case. For a public package from this public repository, npm Trusted Publishing automatically generates provenance. Provenance provides cryptographic workflow/source traceability; it is not a security certification. These requirements are separate from the read-only qualification workflow.

No Trusted Publisher has been configured by this work, and no publish workflow has been run.

## VibeSane Cloud boundary

Foxy remains local-first and account-independent. Clerk is an optional VibeSane web identity provider through the current Supabase Auth session flow; Supabase remains the application UUID/session authority. A cloud feature must be independently authenticated, server-authorized and opt-in. Do not upload source, diffs, credentials, environment values, prompts or local database contents by default. Cloud scan reports require explicit consent, minimization, retention, deletion and tenant-isolation controls.

## Known non-release claims

- The completion gate is cooperative, not tamper-proof against the same OS user. Use required CI, protected branches and human review as authoritative external enforcement.
- Benchmark fixtures are controlled and synthetic; passing benchmarks do not establish real-world false-positive/false-negative rates.
- Automated CI does not replace live validation in each advertised AI host.
- This runbook does not configure Clerk/Supabase/Render production services, publish npm, deploy the website or merge either draft PR.

 
## Final qualification evidence — 28 November 2026

The latest exact code/workflow candidate `e6ab2fcfd373f3473bc6d282eabebfcc105db2c6` passed [Actions run #46167652859](https://github.com/Darkhero766/Vibeguard/actions/runs/46167652859) on Windows x64, macOS arm64 and Ubuntu/Linux x64, Node.js 24.15.0. Each OS reports 477/477 regression tests, all required qualification steps passed, no skipped/failed stages, successful MCP STDIO smoke and successful offline package-install/CLI/MCP smoke.

The package is `@vibesane/foxy@0.7.0-beta.6`, 33 files. The full per-file manifest and canonical package-content SHA-256 match across all three operating systems: `39bb5a4893f49c2a035454bb9ac063eb09e41b5a05a826621558bd2280818b98`. The outer `.tgz` wrapper hash can differ by OS archive representation; the 33 extracted package files and their hashes match.

The owner-gated publisher now contains a separate `verify-cross-platform-package` job. It downloads all three exact-source artifacts and checks the revision, release decision, production untouched flag, all-stage pass state, regression pass counts, package smoke, benchmark evidence and identical version/file manifest/content hash. The optional publish job depends on this aggregate gate as well as all three OS jobs. This workflow has not been dispatched and is not runnable from the default branch until the PR stack is safely integrated. The npm package remains unpublished.
