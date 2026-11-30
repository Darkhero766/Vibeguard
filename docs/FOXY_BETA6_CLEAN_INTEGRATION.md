# Foxy Beta.6 clean integration branch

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

No exact-head qualification is claimed by this branch-creation change. Before
merge, run the release-qualification suite on the final integration SHA and
require matching Linux, macOS and Windows package/install results. Then obtain
independent security review and actual-host MCP acceptance for every advertised
client/OS combination.

The release workflow remains manual and gated by default-false owner
attestations. Do not create a tag, publish an asset, enable the website install
control, merge to `main`, or deploy production from this branch until those
gates are satisfied.
