# VibeSane / AgentShield — start here

**Last maintained:** 29 November 2026 — resumed Foxy curl-first release engineering  
**Repository:** `Darkhero766/Vibeguard`  
**Foxy beta.6:** [PR #70](https://github.com/Darkhero766/Vibeguard/pull/70) remains draft/open/unmerged and GitHub reports `mergeable=false`. The earlier package source `a0651317c1cb16170d563867adcf5ddff08d5927` passed [three-platform qualification run #46169706820](https://github.com/Darkhero766/Vibeguard/actions/runs/46169706820): Windows, macOS and Ubuntu/Linux each passed 479/479 tests; the 33-file package-content SHA-256 was `2a0405717fd3a8873e74eded393de73a286c70fd71a2626c24cab841cc7a95fa`. The branch has since received curl-installer integrity/permission fixes, regression coverage and a manual-only GitHub prerelease pipeline. Latest recorded run [#46297156223](https://github.com/Darkhero766/Vibeguard/actions/runs/46297156223) is pending with no jobs assigned; **the historical 479/479 result does not qualify the current source.** The curl bootstrap remains unpublished and its live website URL has not been verified. Independent security review, real-host acceptance, legal ownership confirmation, protected release environment/tag ruleset and PR-stack reconciliation remain open. Read `docs/VIBESANE_ENGINEERING_STATE.md` for the exact checkpoint.
**Clerk sign-in:** [PR #71](https://github.com/Darkhero766/Vibeguard/pull/71) remains draft/open/unmerged. Frontend/auth-contract CI passed on `e715a029864d35bc244c72a03815a98e4edf8a6`; Clerk is an optional provider through Supabase Auth, and `VITE_CLERK_AUTH_ENABLED` stays false until staging provider setup and real account-linking acceptance.  
**SaaS hardening:** [PR #61](https://github.com/Darkhero766/Vibeguard/pull/61) — draft and unmerged.  
**Durable live checkpoint:** read [docs/VIBESANE_ENGINEERING_STATE.md](docs/VIBESANE_ENGINEERING_STATE.md) first; it records exact heads, workflow evidence, blockers and next tasks.  
**Release boundary:** no npm publication, production merge/deploy, production Auth/configuration change, production SQL or secret change is authorized. Keep PRs #70 and #71 draft/unmerged.  

**Production:** do not merge, migrate, publish or deploy without separate explicit approval.

## Read this before doing work

1. Read [the live engineering state](docs/VIBESANE_ENGINEERING_STATE.md), then [the master roadmap](docs/MASTER_PRODUCT_ROADMAP_2026.md).
2. Read [the Phase 1–2 completion gate](docs/PHASE12_COMPLETION_GATE_2026_11_21.md), [release evidence](docs/PHASE12_RELEASE_EVIDENCE_2026_11_21.md), [solo-founder beta protocol](docs/PHASE12_SOLO_FOUNDER_BETA_PROTOCOL_2026_11_21.md), and [November 30 go/no-go checklist](artifacts/api-server/NOVEMBER_2026_RELEASE_GATES.md).
3. Read the specific Week 1–6 AgentShield document only when working on the **local developer tool**. Do not confuse AgentShield's Week 1–6 with SaaS Phase 1–2.
4. Recheck the actual GitHub branch, PR, deployment and current quota before assuming any historical status is still true.

## Product definition

VibeSane has two connected but distinct product surfaces:

- **VibeSane web/GitHub security SaaS:** a developer connects GitHub, selects a repository, receives a baseline security analysis, and can receive later push/pull-request checks, reports, findings and plan/usage controls. It is a remote repository-analysis service. Its GitHub OAuth login and GitHub App installation are different integrations.
- **Foxy / AgentShield local developer preview:** a local scanner/CLI and repository-read-only stdio MCP server for coding-agent hosts, with optional host lifecycle hooks as a separate feature. Beta.6 has automated Windows/macOS/Ubuntu qualification; actual host acceptance and independent review remain pending. Local source processing does not prove SaaS release readiness.

The shared scanning engine does **not** make these two products identical. Clearly label which path a feature or benchmark covers.

## Current engineering state — revalidate before relying on it

- PR #61 is the active draft hardening branch. It is not the production branch and its base is `feat/agentshield-week5-launch-readiness`, not `main`.
- GitHub Actions usage was reported by the owner as **100% used on 22 Nov 2026**; current remaining quota has not been verified. Check usage before triggering workflows. The latest PR #70 head has no recorded workflow run/status at the current checkpoint. Existing green runs are historical evidence tied to their exact SHAs; they do not prove the latest commit.
- Render staging services are separate from production. Previous work deployed a staging API, but the staging GitHub App install/link callback was not yet proven end-to-end. The owner reports GitHub integration and Dodo test payments work on the main website; keep that as owner-reported evidence unless freshly verified. Do not alter the main website or production App configuration while fixing staging.
- Phase 1 has real staging Dodo test-payment evidence (processed signed events and a bounded Pro entitlement) and synthetic lifecycle tests. Cancellation/failure recovery, multi-account isolation, quota/month-boundary behavior, production migration compatibility and production least-privilege rollout remain separate gates.
- The latest 30-repository and 22-repository public source collections are **unreviewed source-analysis evidence**, not independent precision/recall. The 22-app set was used during tuning; do not call it untouched. Findings must not be counted as confirmed vulnerabilities without source review.
- The local solo-founder protocol exists because two qualified external reviewers are not currently available. It permits an evidence-based internal-beta decision only; it cannot certify independent accuracy or authorize production.
- No customer source has been sent to hosted model providers by the model benchmark harness. It is synthetic-only and network calls require explicit `--live`. Optional local model integration is a separate Ollama-compatible path and has not been validated with a real installed model in an authenticated session.
- The current UI heuristic score is a severity-weighted indicator, not a security probability or certification. The number of rules run must be shown separately.

## Safe work rules

- Work on the existing reviewed feature branch or a new feature branch; keep PR #61 draft until its documented gates are met.
- Do not merge, deploy production, run production SQL, change production Auth/grants, create real charges, cancel the owner's active Dodo test subscription, or use paid model APIs without explicit approval.
- Never ask for secrets in chat. Provider keys and private keys belong only in the relevant private provider/Render environment.
- Never let an LLM override deterministic scanner findings, suppress a finding, grant a PASS, or claim a vulnerability is verified. AI outputs are advisory hypotheses until evidence is checked.
- For each task, record: exact SHA, scope, tests run, tests not run, staging deploy SHA if any, production changes (must remain none unless approved), benchmark provenance and remaining blockers.
- When Actions quota is exhausted, do not claim CI green. Use local Linux/WSL tests/builds or other owner-approved compute, and label the verification method accurately.

## Immediate priority

1. Protect this roadmap/source-of-truth.
2. Finish honest MVP metrics and model-evaluation tooling (model IDs/pricing are pinned to official docs and must be refreshed).
3. Improve scanner quality using negative controls and real-source context without contaminating frozen evaluation sets.
4. Make one narrow, safe internal beta path; measure activation, scan completion, actionable findings, repeat use and willingness to pay.
5. Do not expand languages or launch a broad feature set until Phase 1 and 2 release gates are genuinely satisfied.
