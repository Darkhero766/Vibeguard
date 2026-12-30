# Foxy Beta.6 independent-review remediation status

Date: 2026-12-01  
Repository: `Darkhero766/Vibeguard`  
Candidate branch: `integration/foxy-beta6`  
Previous reviewed SHA: `42e474e8e4224151af66f0fdd43a2b35d011407c`

## Code changes made on the candidate branch

- SARIF `tool.driver.semanticVersion` now imports the canonical `AGENTSHIELD_VERSION` rather than embedding an old Beta.3 literal.
- The public capability registry now exposes its package version from the same canonical module and builds the experimental-AST shipping note from that value.
- Regression tests assert that SARIF and capability metadata remain aligned with the canonical package version.
- The website post-build guard now requires Vite's deployable `dist/public/install.sh` to be byte-for-byte identical to the reviewed `public/install.sh`, to begin with the Bash shebang, to carry the canonical package version and a SHA-256 content pin, and not to be HTML.

## Findings and disposition

| Finding | Disposition |
|---|---|
| C1 — No GitHub tag, release or archive | Intentionally remains unpublished. The release workflow requires a version tag pointing to a commit already on `main`; creating it before merge and before owner attestations would bypass the designed release sequence. |
| C2 — Beta.3/Beta.6 drift | Fixed in SARIF and capability metadata; regression tests added. |
| C3 — Public `/install.sh` returns HTML | Source/build path hardened with a post-build byte-for-byte assertion. The production HTTP endpoint still requires a verified website deployment and live HTTP check; this change does not deploy production. |
| H1 — Protected release environment missing | Owner action required in GitHub repository Settings → Environments. Create `foxy-github-release`, add at least one independent required reviewer, prevent self-review, and restrict deployment to the `foxy-v*` tag policy. The publisher independently checks this contract and fails closed. |
| H2 — Immutable tag ruleset absent | Owner action required in Settings → Rules → Rulesets. Create active tag ruleset `Foxy immutable beta tags`, include only `refs/tags/foxy-v*`, no exclusions or bypass actors, and block deletion and non-fast-forward updates. |
| H3 — Stale/mismatched qualification evidence | Previous qualification run #464 was for SHA `42e474e8e4224151af66f0fdd43a2b35d011407c`; it is historical after this remediation commit. A new exact-head matrix run must pass before the evidence can be considered current. |
| H4 — Main branch protection | Read-only repository metadata reported `main.protected=false`. Owner action required: enable PR review approvals and required exact-head qualification checks; prevent direct pushes and force pushes; verify settings after saving. The available GitHub integration can read this protection state but cannot change it. |

## Additional owner and live-host gates

- Independent reviewer sign-off must name the final exact candidate SHA.
- Actual Codex CLI, Claude Code and Cursor acceptance remains a human/real-host task; CI STDIO tests are not a substitute.
- Confirm copyright/assignment authority and third-party distribution notices for the exact final package.
- Decide explicitly whether the cooperative completion gate remains advisory for the beta. Do not represent it as tamper-proof; rely on protected branches and CI as the authoritative delivery control.
- After an owner-approved deployment only, run `pnpm --filter @workspace/vibeguard run verify:foxy:installer`. This fetches the public HTTPS endpoint, refuses unsafe redirects/HTML responses, and requires the deployed bytes to match the reviewed `public/install.sh` exactly. Then run `bash -n` against a downloaded copy before executing the installer.

## Safety boundary

No merge, tag creation, GitHub Release, package publication, production website deployment, database migration, production configuration change, secret change or service modification is performed by this remediation commit. The release workflow remains the only publication path and retains its default-false owner confirmations.
