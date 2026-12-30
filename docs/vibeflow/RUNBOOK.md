# Qualification and operations

## Reproduce in an isolated checkout

Use an authorized checkout and review the patch before applying it. The baseline is a local reconstruction. From a clean comparable main use `git apply --check path/to/vibeflow.patch`. Stop on conflicts. Never force-apply to a production branch. Alternatively the review contains a Git bundle for the local changes, with the reconstructed base as a prerequisite.

Linux x86-64 qualification used Node 24.24.0, existing workspace dependencies, Git, tar, Python Playwright 1.62.0, Chromium 138 and PostgreSQL 17.5. A clean install from the lockfile on another host has not been qualified. Use the repository's pinned pnpm. The disposable test creates its own data directory, random password and loopback port. Run unprivileged. Use absolute trusted binary paths. Never supply production environment variables.

```bash
pnpm install --frozen-lockfile --ignore-scripts
export VF_PGBIN=/usr/lib/postgresql/17/bin
export CHROMIUM_PATH=/usr/bin/chromium
export VITE_SUPABASE_URL=https://fixture.supabase.co
export VITE_SUPABASE_ANON_KEY=fixture
export VITE_FOXY_ACCOUNT_ENABLED=true VITE_FOXY_BETA_INSTALL_ENABLED=true
export VITE_FOXY_DEVICES=true FOXY_SOURCE_SHA=$(git rev-parse HEAD)
cd artifacts/vibeguard
../../node_modules/.bin/tsc -p tsconfig.json --noEmit
node_modules/.bin/vite build
node scripts/generate-seo-pages.mjs
node scripts/staging-postbuild.mjs
node scripts/build-foxy-preview.mjs
node --test scripts/test-*.mjs
python scripts/workspace-smoke.py
cd ../api-server
../../node_modules/.bin/tsc -p tsconfig.json --noEmit
node scripts/test-agentshield-package.mjs
node scripts/build-agentshield.mjs
node scripts/package-agentshield-beta.mjs
VF_BROWSER=1 node scripts/vibeflow-lab.mjs
node --test --test-concurrency=2 $(find scripts -maxdepth 1 -name 'test-*.mjs' ! -name test-agentshield-package.mjs | sort)
```

The package smoke deletes its build output. Always rebuild before running the integration lab. The one expected webhook failure log is deliberately induced before retry. The lab checks its status and final state. Do not run the browser half with production assets. Use a separate build with VITE_FOXY_DEVICES=false and rerun the workspace smoke to check the original dashboard. Staging web deployments require the install flag off. The opt-in pre-existing workspace database test additionally requires an otherwise empty disposable database named workspace_test on loopback port 5432, with a local postgres user. Only inside that disposable environment run `WORKSPACE_TEST_POSTGRES=1 node --test scripts/test-security-workspace.mjs`.

## Staging only

1. Inspect Supabase auth.users, public.usage, public.foxy_access, existing rate limits and Dodo table permissions. Require a dedicated non-public application owner, transaction support and a backup. Review startup SQL separately. The old initializer performs writes. Keep the new schema outside exposed PostgREST schemas. Check PUBLIC, anonymous and authenticated grants, default privileges and role inheritance. Never import real tokens into the test environment.
2. Apply supabase/migrations/202612300001_vibeflow.sql exactly once to disposable staging after authorization. With flags off the old API does not require this schema. The migration adds no paid tiers, owner allowances or production backfill. docs/vibeflow/enroll.sql takes psql variables owner, capacity, energy for one approved synthetic user and displays the old reference counters. Enrollment does not reset usage. Do not backfill mixed UTC and rolling periods as equivalent usage.
3. Enable the existing FOXY_ACCOUNT_ENABLED with its approved FOXY_FREE_MONTHLY_LIMIT and FOXY_PRO_MONTHLY_LIMIT. Enable FOXY_DEVICES on API instances first and VITE_FOXY_ACCOUNT_ENABLED and VITE_FOXY_DEVICES on the web. The CLI uses the official fixed destinations. For local qualification only, the lab redirects the test process to its private router using a process preload. Never distribute that preload or use a production credential in the lab.
4. Start VIBEFLOW_MODE=shadow for isolated accounts. Without a vf.policy row no capacity is assigned. The SQL review scripts do not grant dashboard users write access. Compare daily deltas by product and window with legacy counters. Queue failures, non-UUID legacy retries, partial scans and missed shadow events need separate adjudication. Never use shadow values as a billing source. VIBEFLOW_MODE=pilot enforces experimental caps only on explicitly enrolled fixtures and supported requests. A staging operator may update future monthly values in vf.policy without deployment. Existing periods use vf.adjust under change control. Leave VIBEFLOW_ADJUSTMENTS unset. To test adjustments, require the existing admin check, VIBEFLOW_ADJUSTMENTS=true and VIBEFLOW_OPERATOR_ID bound to the approved test operator.
5. For an authorized provider sandbox only, set DODO_PAYMENTS_ENVIRONMENT=test_mode, VIBEFLOW_DODO_RECONCILE=true and isolated test credentials, signing secret and product ID. Test recurring renewals, duplicates, redelivery after outage, failed payments, plan changes, cancellation, mismatched metadata and the checkout redirect. No provider sandbox was used in this exercise. Never mix this flag with live credentials.
6. Schedule maintenance.sql from a trusted staging operator. Alert on any vf.discrepancies row, duplicate charge, late hold beyond two sweeps, webhook errors, repeated owner mismatch, unexpected 401 or high denial rates. Track lock wait times and p95 per product separately. Investigate drift before any adjustment. Do not issue credits from client claims. For reconciliation retain the case reference, operator and reason. The provided SQL reports drift. It does not automatically repair it.
7. Roll back by stopping admissions, draining or releasing holds, exporting the ledger to an approved private backup, disabling web flags, disabling pilot, adjustment and payment flags, revoking test sessions and disabling FOXY_DEVICES. Revert application code if necessary. Park only the new schema using `BEGIN; ALTER SCHEMA vf RENAME TO vf_off; COMMIT;` while clients are stopped. Restore by reversing that rename and checking vf.discrepancies. This was exercised on disposable PostgreSQL. Parking does not undo valid legacy usage, external payments or addresses already written to other tables. Do not drop a ledger that may require reconciliation.

## Release gate

Keep the production installer at `curl -fsSL https://vibesane.app/install.sh | bash`. Only the isolated install-candidate.sh digest was updated. The local package uses the existing development version and cannot overwrite an immutable release. Require a new version and separate approval prior to any rollout. No remote changes or actions were performed.

Block release until the nine existing failures, real hosted login, signed sandbox payments, retention and export, database grants, stale-token recovery, no-charge handling of failed jobs, trusted settlement, duplicate-provider recovery, contractual entitlement parity, monitoring and supported platform acceptance are resolved. Only Linux and local Chromium were exercised. Windows, macOS, Android, SSH, Codespaces and managed Cloud have no new qualification.
