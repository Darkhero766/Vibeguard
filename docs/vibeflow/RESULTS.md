# Results, limitations and decision

**NO-GO for production.** Engineering evidence comes from synthetic fixtures on one Linux host. No customer traffic, human validation or live payment was used.

| Test | Result | Evidence |
| --- | --- | --- |
| Existing API test files excluding package smoke | 536 passed, 9 failed, 1 skipped out of 546 on baseline and candidate. Identical failing names | results/baseline.txt and final.txt |
| Previously skipped PostgreSQL test | 11 of 11 in a separate workspace database rerun including the skipped case. Ten overlap the main suite | results/workspace-db.txt |
| Existing scanner labeled comparison | Both runs 60 TP, 59 TN, one FP, zero FN on 120 cases. 30.1 s baseline and 42.3 s candidate during concurrent work. This is an observed slowdown. No controlled causal latency claim | results/baseline.txt and final.txt |
| Package | 33 checks including isolated installation, workspace boundaries, cancellation and MCP. Local artifact only | results/package.json.txt |
| Website | 46 of 46, API and web TypeScript checks passed. Browser suite passed with both device modes | results/webfinal.txt and both smoke logs |
| Device and connected workflow | A synthetic browser identity approved the display code. Packaged CLI login, two refreshing clients, changed scan, recheck, dashboard, logout and unsafe storage rejection passed. Headless browser activation was scripted. OS link opening and live identity redirects remain untested | scripts/vibeflow-lab.mjs and scripts/vibeflow-browser.py under artifacts/api-server, results/lab.json |
| Data integrity | 300 concurrent requests via 20 clients under one account. Exactly 60 held, 240 denied. Duplicate settlement, one winner among 100 duplicate reservations, refunds, reserve floor, cross-period settlement, revocation, duplicate approvals, one-time refresh, filtered reads, administrative adjustment replay and three guarded web product settlements exercised. Zero observed ledger mismatches | results/lab.json and corresponding assertions |
| Payment | Local HMAC verification, failed signature, duplicate, stale renewal, payment failure, simulated provider outage and successful retry. Fake provider and mocked website auth and ingress rate limiter | scripts/vibeflow-lab.mjs |
| Migration | New schema created, existing access row retained through parking and restore. No production backfill | results/lab.json |

The 300-request same-owner burst took 1,090 ms, median 689 ms and p95 1,050 ms including queue time. A separate sample of 60 sequential included PR reservations took median 2.57 ms and p95 6.66 ms. They use different products and arrival patterns. Neither number predicts hosted latency, thousands of customers, CPU usage or payment throughput. Per-owner serialization is a bottleneck under extreme contention. Use controlled multitenant load with the production pool size before setting latency objectives. The original nine Phase 12 failures cover GitHub credential storage/status, fixture and migration boundaries, CI and deployment workflow assertions, startup writes and readiness. No assertions were disabled. Earlier experiments also encountered missing preview metadata, a browser fixture without the devices endpoint and concurrent package cleanup. The prescribed build sequence, added fixture and separate unpacked tarball resolved those setup failures.

## Unit economics

Run `node docs/vibeflow/economics.mjs` for the full assumptions and 15 hypothetical rows in economics.json. USD monthly model. Assume $0.35 allocated backend and storage per account, 5% collection cost, $0.00025 per attempted request, $0.002 per local connected admission, $0.0004 per recheck receipt, $0.06 per web operation and $0.015 per PR before size multipliers. Assume zero paid inference in this local-only path. Excludes labor, refunds, fixed transaction fees, taxes, egress variability and minimum hosting commitments. These are sensitivity inputs, not invoices. Coalescing rates are illustrative. Existing entitlements do not change.

| $12 sensitivity with a hypothetical 500 connected ceiling | Starts requested | PRs | Relative repo size | Estimated cost | Margin |
| --- | ---: | ---: | ---: | ---: | ---: |
| Light | 12 | 3 | 1 | $1.09 | 90.9% |
| Normal | 120 | 32 | 1 | $2.11 | 82.5% |
| Heavy | 480 | 160 | 1.8 | $7.85 | 34.6% |
| Large | 300 | 200 | 4 | $16.29 | −35.7% |
| Extreme stress | 20,000 | 4,000 | 3 | $189.75 | −1,481.3% |

The extreme scenario intentionally leaves PR work uncapped to expose downside. Free-plan margins are undefined. Model 50, 500 and 1,500 only in isolated simulations. Keep current contracted allowances. For a nonrestrictive shadow comparison use the existing approved Foxy limit plus the combined web allowance for shared headroom and the existing Foxy limit for energy, with no initial reserve. Validate the distribution of PR workloads, queue coalescing and actual cost per completed workflow before recommending new commercial limits. Bound automated fan-out and deduplicate deliveries before changing pricing. No top-ups.

## What remains unproven

A supported recheck is not a certified fix. There is no qualification for reusing security proof across agents, no measured evidence-cache savings, no research-consent pipeline, no production retention automation or verified cost advantage. Legacy admission failure compensation, mixed client migration, eligibility across changed dependency chains, consented analytics, underlying baseline regressions and real Dodo sandbox qualification remain open. See ENGINEERING.md and RUNBOOK.md for deployment constraints, user walkthrough and the investor summary.
