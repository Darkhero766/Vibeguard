# VibeSane signed-in workspace

This is a staging candidate. The existing home remains at `/`. The desktop account menu and mobile menu link to `/workspace`. The separate workspace loads on demand and uses the home fonts, colors, orbit and rise animation. Configure the static host to serve the SPA for direct requests under `/workspace/*`.

## Scope

| Page | What the view measures or changes |
|---|---|
| Overview | Latest project score and archived checks. A change score covers that change only. |
| Repositories | Protected projects and the GitHub App choices returned by the existing installation endpoint. Search and filter locally. That endpoint currently lists at most 100 GitHub choices. |
| Security Inbox | Select a check, filter its observations, inspect the rule and location, copy a scoped Foxy prompt and change the manual state. Each observation is tied to a run. No deduplication across revisions is assumed. |
| Pull Requests | Live GitHub pages of 20, matched on repository, PR number, head and base SHA. Merged and closed filter a shared page. A missing match stays unconfirmed. |
| Foxy Activity | Last 50 manual transitions, links back to findings, account usage when enabled, and the existing local review summary importer. Queueing does not control a remote editor. Imported counts are unverified and do not change findings. |
| Analytics | 7, 30 or 90 UTC days of archived checks. Resolution times measure when a person marked an observation resolved. Reopening removes that resolution from the current cohort. |
| Security Rules | Add scanner checks that fail the GitHub check, with optional exact-path exceptions up to 90 days. High and Critical always fail. Configure the check as required on GitHub to block merges. Foxy memory selects fixed prompt guidance. |
| Reports | Download aggregate PDF and CSV files, schedule UTC weekly or monthly summaries in-app and access the last 24 scheduled summaries. No email delivery. |

The workspace does not recreate old finding details from counts. Historical scores may predate the archive. The new rescan pins both existing scanner engines to one SHA. A partial workspace rescan is archived separately and leaves the current baseline intact. Older scan flows remain coverage-unconfirmed or incomplete. The archive stores locations, rule IDs, severities, check metadata and user actions. It omits matched source and finding descriptions. Exception reasons and file paths can be sensitive.

## Verification

The local checkout uses a snapshot of GitHub main at `6e63072586fcfd91c9a7cd6cc2d9245b68ff820a`. The GitHub connector supplied the seven missing files from #113 and the changed file hashes were checked against the local index. To integrate onto that GitHub revision, apply only the commits after local snapshot `e56e898`. Do not merge the synthetic snapshot commit. API commit `7f05f5c` and UI commit `c771d21` contain the implementation.

The workspace was checked with Node 24 and the project's installed dependencies. For a fresh checkout install from the frozen lockfile first.

```bash
pnpm install --frozen-lockfile
node_modules/.bin/tsc -b lib/db lib/api-zod lib/api-client-react
node_modules/.bin/tsc --noEmit -p artifacts/api-server
node_modules/.bin/tsc --noEmit -p artifacts/vibeguard
(
  cd artifacts/api-server
  node build.mjs
  node scripts/test-sue-applicability.mjs
  WORKSPACE_REQUESTS=1000 node --test scripts/test-security-workspace.mjs
)
(
  cd artifacts/vibeguard
  node --test scripts/test-workspace.mjs scripts/test-project-setup.mjs scripts/test-foxy-activity.mjs
  VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_ANON_KEY=fixture VITE_FOXY_BETA_INSTALL_ENABLED=true VITE_FOXY_ACCOUNT_ENABLED=true node_modules/.bin/vite build
  node scripts/generate-seo-pages.mjs
  node scripts/test-foxy-page.mjs
)
```

API and web type checks and builds passed. The targeted suites passed 8 HTTP/domain tests and 27 web tests including all 8 server-rendered React pages. The SUE suite passed 19 scenarios. The HTTP experiment issued 1,000 summary reads at concurrency 25 with fixture database, auth and GitHub adapters. One local run took 1.224 seconds with median 23.5 ms and p95 63.5 ms. It does not measure Render, database contention, GitHub limits, scanning throughput or simultaneous customers.

## Qualification still required

1. Run the PostgreSQL integration test with an empty, disposable local database named `workspace_test` and a test-only postgres role on loopback, port 5432. The test creates its fixture and exercises the migration in a transaction, then rolls it back. It was skipped here because no local PostgreSQL server was installed.

```bash
cd artifacts/api-server
WORKSPACE_TEST_POSTGRES=1 node --test scripts/test-security-workspace.mjs
```

2. Run both browser suites after the fixture build with Python Playwright and a working Chromium executable. The local launcher pointed to a missing binary. Responsive layout, interactive navigation and visual fidelity still need browser confirmation.

```bash
cd artifacts/vibeguard
CHROMIUM_PATH=/usr/bin/chromium python scripts/dashboard-smoke.py
CHROMIUM_PATH=/usr/bin/chromium python scripts/workspace-smoke.py
```

3. Apply `supabase/migrations/202612240001_security_workspace.sql` to authorized staging **before** deploying the API. It needs the existing protected repositories table, Supabase roles and a server role with access to the private schema. Keep that schema out of exposed PostgREST schemas. Missing settings storage causes checks to fail. The worker processes 25 due reports per minute per running process with row locking. It prunes batches of runs older than 120 days and aggregates older than two years. Sleeping instances catch up after waking. Review retention and account deletion requirements before rollout.

4. In staging exercise installed GitHub access, revocation, two different users, a real signed webhook, rule changes, retries, reports and partial scans. The existing webhook handler acknowledges before asynchronous processing. A durable queue and reconciliation of failed archive writes are still needed before promising lossless processing. Check peak throughput and recovery using representative repos, account mix, database pool limits, rate limits, frontend cold start and a real staging workload. The interface has no verified capacity claim.

5. Build the production web bundle with production configuration, never with the fixture values. Roll back the site and API together if needed, retaining the additive schema for investigation. No migration, release, billing change or production deployment was performed in this work.
