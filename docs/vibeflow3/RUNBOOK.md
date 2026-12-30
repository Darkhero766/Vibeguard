# Isolated qualification and deployment controls

The release is blocked. This file records commands for a disposable local environment. No live action is authorized. Read RELEASE.md for the test boundary.

## Restore source

Start in a separate clean clone containing GitHub commit 5927a918378acf6cf445c64f301f31723a8255e5. Inspect the bundle and patches first. Use the bundle to reproduce local history. The two patches are alternative routes, never apply both.

```bash
git bundle verify /path/to/vibeflow.bundle
git fetch /path/to/vibeflow.bundle refs/heads/feat/vibeflow-3:refs/heads/review-vf3
git switch review-vf3
python3 docs/vibeflow3/verify-upstream.py
# Require actual main commit in the clone for this additional gate
python3 docs/vibeflow3/verify-upstream.py --exact
```

If the additional gate fails, inspect `git diff --summary f9ccc89 3854d2b` and the content diff. Resolve differences on a separate branch. Never force patch application. For source review the cumulative patch is relative to local 3854d2b. Check it in a separate checkout of actual main using `git apply --check` before attempting any integration. Do not deploy the reconstructed history. The incremental patch starts at local V2 ed2fc09.

## Reproduce tests

Use an isolated, unprivileged Linux x86-64 host. Use patched Node 24.24.0, pnpm 10.34.9, Git, tar, Python Playwright, Chromium and PostgreSQL 17 binaries. The PG fixture requires port 5432 free in its network namespace. Never set customer endpoints, real auth keys or connection credentials in this shell. The qualification data is disposable. Set the two binary paths for your host. The first install needs a populated store or access to the registries. The second clean local build used `--offline`.

```bash
set -euo pipefail
git switch --detach 65d8d647d6c3aa2f93f5b76ccfd3b2066a901659
export VF_PGBIN=/usr/lib/postgresql/17/bin CHROMIUM_PATH=/usr/bin/chromium
export VF_SCREEN=$(mktemp -d)
export FOXY_SOURCE_SHA=$(git rev-parse HEAD)
pnpm install --frozen-lockfile --ignore-scripts
pnpm run typecheck:libs
pnpm exec tsc --noEmit -p artifacts/api-server
pnpm exec tsc --noEmit -p artifacts/vibeguard
(
  export VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_ANON_KEY=fixture
  export VITE_FOXY_BETA_INSTALL_ENABLED=true VITE_FOXY_ACCOUNT_ENABLED=true VITE_FOXY_DEVICES=true
  cd artifacts/vibeguard
  node_modules/.bin/vite build
  node scripts/generate-seo-pages.mjs
  node scripts/staging-postbuild.mjs
  node scripts/build-foxy-preview.mjs
  node --test scripts/test-*.mjs
  python3 scripts/workspace-smoke.py
)
(
  cd artifacts/api-server
  pnpm run build
  node scripts/build-agentshield.mjs
  bash scripts/vibeflow-regression.sh
  # Do not share dist with concurrent tests. Package smoke removes its test archive.
  umask 022
  node scripts/test-agentshield-package.mjs
  node scripts/build-agentshield.mjs
  node scripts/package-agentshield-beta.mjs
  sha256sum dist/vibesane-foxy-0.7.0-beta.14.tgz
  VF_BROWSER=1 VF_LOAD_SECONDS=90 node scripts/vibeflow-lab.mjs
)
```

The lab redirects the package's fixed Foxy origin to a loopback API. The display code is consumed by a scripted Chromium Settings user. It requires no hosted credentials. Two redacted Dodo failure logs are expected for deliberately rejected fixtures. Require successful exit and the final JSON with reconciliation and rollback assertions. Never point the harness at staging. Run `node --test --test-name-pattern='accuracy benchmark runs all labeled cases' scripts/test-agentshield-week4.mjs` from each clean, built API tree in V2, V3, V3, V2 order for the paired timing. For the size comparison build V2 in a second clean directory from ed2fc09 and run the following in V3.

```bash
(cd artifacts/api-server && BASELINE_CLI=/absolute/path/to/v2/artifacts/api-server/dist/agentshield.mjs node ../../docs/vibeflow3/performance.mjs)
git switch review-vf3
node docs/vibeflow3/economics.mjs
```

## Migration and stop conditions for a future approved staging run

1. Snapshot schema, migrations, auth mappings, existing entitlement sources, reset boundaries, counters, pending jobs, paid-through dates and immutable events in a private staging backup. Restore and compare row counts and per-owner aggregates before proceeding. No staging access or backup was exercised here.
2. Ensure existing usage, Foxy access, workspace and private GitHub credential tables, encryption format and roles are compatible. Run the review-only policy fixtures separately in disposable clones. The review-only SQL is never an automatic migration. Apply 202612300001_vibeflow.sql once if absent then 202612300002_vibeflow3.sql using a restricted private schema owner. Keep vf outside exposed API schemas. Validate grants and readiness before any traffic. Disable new flags initially. Do not alter current scan limits.
3. Test only with an isolated non-customer UUID. For shadow use VIBEFLOW_MODE=shadow, VIBEFLOW_SWEEP=true, FOXY_ACCOUNT_ENABLED=true, FOXY_DEVICES=true and matching VITE flags. Only local fixtures used monthly values 50 and 500. Preserve approved host settings. Use docs/vibeflow/enroll.sql with owner, capacity 1510 and energy 1500 as the test policy ceiling and insert that test owner/version 3 into vf.enrollment in the same controlled enrollment process. Never leave a partial enrollment or apply the ceiling alone. For real cohorts build atomic enrollment and verified period-aligned backfill first. No mass backfill is supplied. Test mode pilot enforcement requires a fresh isolated account and separate approval.
4. Compare legacy and ledger counters, holds, denies, refunds and period cutovers against upstream outcomes including all automatic jobs. Review vf.discrepancies plus docs/vibeflow/maintenance.sql. Sweep runs periodically when enabled. Alert on any mismatch, orphaned hold beyond deadline, repeated 401/429, queue loss, ownership failure, lockout, failed renewal or unexpected refund. Block further promotion immediately. Logging exists. External paging and an automatic rollout controller are still required.
5. Before live eligibility use only DODO_PAYMENTS_ENVIRONMENT=test_mode, VIBEFLOW_DODO_RECONCILE=true and distinct sandbox product identifiers DODO_PRO_PRODUCT_ID and DODO_FOXY_PRO_PRODUCT_ID. Use an isolated secret manager and test webhook destination. Confirm ownership and subscription state through provider reads, never success redirects. Exercise onboarding, renewal, plan swaps, cancellation, failure, duplicate, delay, refund and outage against the real sandbox. Reconcile the final provider inventory. Run hosted login, revocation, browser and platform tests. Resolve all open gates before requesting founder approval.
6. To roll back, disable new enrollment and scan admission first. Let in-flight work settle. Check overdue holds and run vf.sweep() in bounded batches. Capture audit history and reconcile. Stop V3 workers and restore the compatible application before using docs/vibeflow3/rollback.sql. That script refuses outstanding holds, drops V3 functions and recovery column, and parks enrollment and schedule tables. V2 remains in place. Do not rerun forward SQL over the parked tables without reconciling their preserved bindings. In-flight 90-second retries may require a fresh login. The laboratory tested the SQL guard and preserved entry counts, not a hosted restore or repeat rollout.
7. A future approved rollout must start with backward-compatible API changes and schema readiness. Use small named opt-in cohorts, observe matched periods, then promote UI, auth and approved limits separately. Publish a qualified immutable package and update the installer only under separate authorization. Verify install, login, receipt recovery, exhaustion and logout from clean supported hosts. No production promotion is part of this review.
