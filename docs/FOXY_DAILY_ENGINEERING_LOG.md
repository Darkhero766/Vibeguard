# Foxy daily engineering log

## Operating cadence

- Keep engineering on an isolated feature branch until all release gates are complete.
- Each daily update should be a small, reviewable commit recording base/head SHA, scope, tests, evidence hashes and remaining blockers.
- Run focused regressions after each change; run full qualification and relevant benchmarks after scanner, CLI, package, installer, MCP or benchmark changes.
- Update the Foxy product page in the same branch whenever capabilities, limitations, installation state or release status changes. Never advertise unmeasured accuracy or unapproved installation.
- Daily monitoring may report drift and propose work. Do not run unattended commits, merges, releases, package publication or production deployments.
- Keep PR #72 draft until independent review and explicit owner approval of the exact head. Keep Issues #62 and #63 open until their evidence gates are met.

## 2026-12-02 — Flint review remediation

- Fixed the full-scan CLI file cap so only supported source paths consume the 100/200-file budget.
- Added a mixed source/non-source regression fixture.
- Updated the Foxy product page and source contract tests to disclose that precision/recall accuracy is not yet measured.
- Documented the benchmark sample and coverage limitations.
- Remaining work: self-verifying evidence bundle, authenticated reviewer signoff, expanded adversarial tests and exact-head qualification.

No merge, release, publication, production deployment, database/Auth/billing/configuration/secret/service change or migration. PR #72 remains draft/unmerged; Issues #62/#63 remain open.
