# Foxy Beta.6 incident response and rollback playbook

**Status:** operating procedure draft. This is not an incident-owner assignment, a tested rollback, or release authorization.

This document applies to the curl-first, local-first Foxy Beta.6 distribution. Foxy does not require the VibeSane hosted API to scan a repository. The public website installer is a static Bash bootstrap which downloads a pinned GitHub prerelease. There is no remote kill switch for a copy that has already been installed.

## 1. Release record required before enabling distribution

The release owner must record and retain the following together:

- Candidate Git commit SHA and immutable tag.
- Canonical 33-file package-content SHA-256.
- Archive SHA-256, GitHub Release URL, and SLSA provenance verification output.
- Exact Linux, macOS and Windows qualification run IDs and uploaded reports.
- Independent security review report URL and approving review identity.
- External benchmark report SHA-256, adjudication payload SHA-256, dataset manifest SHA-256, scanner-binary SHA-256, reviewer trust-store SHA-256, and signed scorer output.
- Real-host acceptance matrix for each advertised host/OS combination.
- Exact website deploy ID and the verified HTTPS `/install.sh` response SHA-256.
- Incident commander, technical remediation owner, communications owner, and backup owner.

Do not enable the website install control or publish while any value is missing. Use a new version and tag for a materially changed package; never move or reuse a previously approved immutable tag.

## 2. Severity and activation

Treat the following as an immediate distribution-stop incident: a confirmed Critical/High exploitable scanner or authorization defect; unauthorized workspace access; secret disclosure; installer/archive/provenance mismatch; corruption of user-managed host configuration; cross-workspace queue/baseline leakage; or a scan/gate failure represented as clean.

The incident commander should open a private incident record, preserve the exact affected version, commit, manifest and evidence hashes, and assign an independent security reviewer. Do not place secrets, private repository source, customer data or raw vulnerability payloads in public issues or workflow logs.

## 3. Stop new downloads and installations

### Before a public release

The safest rollback is to keep the current fail-closed state:

1. Keep `VITE_FOXY_BETA_INSTALL_ENABLED=false` (or unset) on the website service.
2. Do not create the version tag or publish a GitHub Release asset.
3. Keep the public installer command hidden on `/foxy`.
4. Verify in GitHub that the expected version tag and Release do not exist.

This is the current intended pre-release posture. A GitHub Release tag/asset must not be created merely to test the bootstrap.

### After a public release

An authorized website maintainer should prepare an emergency website-only change, obtain the required approval, and deploy it to the static website service:

1. Keep the Foxy page install toggle disabled.
2. Replace the public `/install.sh` asset with a minimal, reviewed fail-closed script that prints that distribution is suspended and exits nonzero before any download, extraction, host discovery or file write. Do not rely solely on deleting the file or on SPA fallback behavior.
3. Build and deploy the website. Record the Render deploy ID.
4. From an independent network, verify HTTPS, the exact `/install.sh` response body, non-HTML content, and a nonzero exit when invoked in a disposable shell. Verify the Foxy page no longer displays an install command.
5. Keep the affected GitHub Release and immutable tag as an evidence record. Add a withdrawal notice and stop directing users to the asset. Do not retag, overwrite, or silently replace the original archive.

The emergency website change is an owner-approved production website deployment. It must not change the VibeSane API, database, Supabase Auth, billing, secrets or customer data.

## 4. Recovery for users who already installed Beta.6

There is no remote command that can disable an already-installed local Foxy process. Contact affected users through the approved release channel and ask them to:

1. Stop active AI coding-agent sessions that have the Foxy MCP server or hooks connected.
2. In each affected project, run `foxy disconnect --agent all` and `foxy uninstall` from the project root. The commands remove only exact, still-managed entries; customized entries are intentionally preserved.
3. Review manually installed Cursor hooks. The uninstall command does not silently remove customized or manually copied hooks; remove only the exact Foxy hook entry after preserving unrelated hooks.
4. Remove the curl-installed user-local launcher and version directory after disconnect/uninstall:
   ```bash
   rm -f ~/.local/bin/foxy ~/.local/bin/vibesane ~/.local/bin/vibesane-mcp ~/.local/bin/vibesane-cursor-stop
   rm -rf ~/.local/share/foxy/releases/0.7.0-beta.6
   ```
5. Verify the host no longer lists the Foxy server and no Foxy-managed project hook/config entry remains.

The existing `foxy uninstall` command intentionally preserves local scan data, baselines, the SQLite queue and backups. Users who need evidence for an incident should preserve those files before removal and share only a minimized, redacted diagnostic bundle through the approved private channel. Never ask users to paste their repository source, secrets, SQLite database or raw host configuration into a public issue.

If a user reports modified host configuration, do not replace the entire file. Compare with the user's backup and restore only the Foxy-managed entries, preserving unrelated settings.

## 5. Remediation and re-release

1. Reproduce the issue in a disposable repository and synthetic account. Do not use production credentials or customer repositories.
2. Fix the defect and add a regression test that fails on the affected version and passes on the proposed fix.
3. Re-run the full exact-source qualification on Ubuntu/Linux, macOS and Windows, plus the Node 26 LTS matrix. Require identical package-content manifests.
4. If scanner logic changed, repeat the external benchmark on the exact release candidate and re-adjudicate the new report. Do not carry labels or metrics forward from an older scanner binary.
5. Obtain fresh independent review tied to the exact new PR head and package digest. Complete actual host acceptance for every advertised host/OS combination.
6. Build a new archive under a new version/tag, verify the archive and SLSA provenance, and obtain a fresh protected-environment approval.
7. Deploy the reviewed website bootstrap separately. Verify its exact bytes and the public page state after deployment.
8. Re-enable the install control only after the release owner records the closure decision and the incident commander confirms there are no open Critical/High findings.

Do not downgrade to an older Foxy package as a generic rollback if it has known migration incompatibilities. Beta.4-to-beta.5+ SQLite migration changes are one-way; stop old processes and follow the version-specific recovery instructions in the package README. A newer reviewed release is the preferred recovery path.

## 6. VibeSane hosted-platform boundary

The Foxy installer rollback is not a database or billing rollback. Do not run Supabase SQL, alter Auth security settings, rotate production secrets, change billing entitlements, restore grants, or redeploy the VibeSane API as part of a Foxy website shutdown unless a separate incident review and explicit production authorization require it.

Phase 1 production-security issue #63 remains a separate gate. Any recovery involving hosted VibeSane data must follow its own backup, migration, approval and rollback procedure.

## 7. Owner assignments and sign-off

Complete these fields in the private release record before enabling public distribution:

- Incident commander: **UNASSIGNED — owner must name a person**
- Technical remediation owner: **UNASSIGNED — owner must name a person**
- User communications owner: **UNASSIGNED — owner must name a person**
- Backup/on-call owner: **UNASSIGNED — owner must name a person**
- Private security contact/channel: **UNASSIGNED — owner must verify**
- Website emergency deploy authority: **UNVERIFIED — verify in Render/GitHub**
- User recovery rehearsal in disposable HOME/project: **NOT RUN**
- Installer shutdown rehearsal in a staging website: **NOT RUN**
- Rollback approval: **NOT GRANTED**

Do not satisfy the release workflow's operational rollback attestation until the named owners, private contact path, and both disposable rehearsals are completed and retained as evidence.
