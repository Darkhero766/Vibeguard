# Foxy beta.11 qualification ledger — 2026-12-12

Baseline 46ed3ddd2457b553b59d691211133c3f3695b860. Candidate 28b34866a46d69c86ee27e38ea51ef8b83a864a9 in [#89](https://github.com/Darkhero766/Vibeguard/pull/89). This is engineering evidence, not independent approval.

## Reproduce

Use clean worktrees at both revisions, frozen dependencies and Linux Node 24.24.0. From artifacts/api-server run:

```sh
set -eu
node scripts/build-agentshield.mjs
for suite in ast taint adversarial; do
  node "scripts/benchmark-agentshield-$suite.mjs"
done
for suite in safe-git mcp jobs adversarial supabase-policy mcp-smoke package; do
  node "scripts/test-agentshield-$suite.mjs"
done
node scripts/test-pr-scan-coverage.mjs
node scripts/test-sue-applicability.mjs
```

Three paired benchmark rounds, alternating revision order. Median wall ms including Node startup (Python monotonic clock) and median peak child RSS KiB (Linux wait4). Compare experimentalAst and target-rule results. Independent datasets and production accuracy remain unmeasured. Repeating cases does not increase sample size.

| Suite | TP/TN/FP/FN both | ms base → PR | KiB base → PR |
|---|---|---|---|
| AST | 12/12/0/0 | 3507 → 3323 | 105108 → 105136 |
| Taint | 25/25/0/0 | 487 → 362 | 107992 → 107296 |
| Adversarial | 16/14/0/0 | 525 → 482 | 53432 → 53044 |

Precision, recall and F1 each 1.0 on each curated suite at both revisions. No detector change, no speedup claim. Small sample, overlapping run times and shared host. No model token telemetry. Do not train or tune against these results as a blind holdout.

## Acceptance

129 focused checks passed (18 safe Git, 34 MCP, 41 jobs, 21 adversarial, 15 policy). PR comparison passed. SUE applicability passed 950 evaluations across 19 scenarios. SDK smoke exercised scanning and cancellation. Codex CLI 0.172.0-alpha.2 app-server mcpServerStatus/list discovered 10 tools with an explicit local root. Thread startup failed before tool execution because the sandbox could not create a NETLINK_ROUTE socket. Repeat on a normal host without relaxing sandbox settings. Real Codespaces and other editor acceptance still needed.

Windows failure in run 48587758199 lost discovery detail. A probe timeout could appear as a missing offer. The exact historical cause is unconfirmed. Match cold startup to the 15-second connection window, keep the protocol pin, zero retries and stderr byte counts. Installed Linux discovery took 307 and 195 ms. Local archive SHA-256 1a5a5ce3603fa993187bdddcf1e617bda48fb0bca44bc12eca07626f43b94bd5. This digest alone proves no publication.

## Security evidence and remaining tests

No control below has full end-to-end acceptance.

1. API rate limiter present. Obtain edge configuration and verify bounded staging responses and recovery.
2. Obtain scoped independent staging assessment and remediation retest.
3. Both Supabase projects had RLS enabled on 9/9 public tables. A read-only authenticated staging identity saw zero foreign rows across usage, audit_runs and hackathon_redemptions. Only usage contained data. Test two seeded tenants including positive reads and forbidden writes before signoff.
4. Confirm installation token grants, storage, rotation and revocation with a disposable test installation.
5. Restore an isolated backup and measure recovery time and data loss.
6. GitHub HMAC and Dodo signature/timestamp logic present. Require durable replay tests across replicas, concurrent delivery and restart before crediting idempotency.
7. SQLite concurrency, timeout, corruption and recovery tests passed. Verify memory ceiling and hosted limits under representative load.
8. SUE applicability does not establish SSRF protection. Verify redirect and DNS policy with isolated mocked transports.
9. Verify public health scheduling and receipt of a controlled alert.
10. Record staging rollback and health recovery before relying on production rollback.
11. Local package and pinned checksum match. Audit published bytes separately.
12. Verify redacted audit retention and rehearse incident escalation.

Keep beta.10 public. Require independent signoff, qualified merge and owner dispatch of foxy-owner-preview.yml on main. Compare the downloaded immutable asset with docs/releases/foxy-preview.sha256 using node artifacts/vibeguard/scripts/check-preview-archive.mjs. Promote separately only after success. Recheck branded delivery from a clean home. Revert the promotion if verification fails. Never overwrite an existing release.

## Follow-up within #89

The results above describe the parent revision. [All six jobs](https://github.com/Darkhero766/Vibeguard/actions/runs/48935646323) passed there, including Windows. Automated review found that a removed entry coexisting with unmatched duplicates could mislead agents. The follow-up reports unresolved_findings whenever any remaining or new entries exist. Rebuild and repeat qualification on the new head. The manifest in this commit supersedes the earlier archive digest. Existing beta.10 installed from the branded URL in an empty home, verified SHA-256 81d4679e1303c813c35a08abbffa3a9b04317811a1ec93df73c1e890c721f6a1 and passed installed MCP smoke (10 tools, 12 files, one finding and cancellation). The beta.11 asset returned HTTP 404 before publication.
