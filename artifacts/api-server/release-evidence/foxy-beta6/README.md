# Foxy Beta.6 external accuracy release evidence

This directory is intentionally empty until Issue #62 has completed independent adjudication. Do not add example labels, fabricated cases, or a placeholder score.

Before considering the Beta.6 release, add the following files from the current-head source-only benchmark run:

- `external-benchmark-report.json` — the exact scan report, unchanged from the verified Actions artifact.
- `external-benchmark-adjudication.json` — completed source-grounded labels, verified positive vulnerability cases, negative controls, reviewer signoff and Ed25519 attestations.
- `benchmark-reviewer-trust.json` — maintainer-controlled public-key trust store containing only reviewer identities/keys that were independently verified out of band. Never commit private keys.

The reviewer public-key trust store is **not trusted merely because it is committed here**. Obtain the two reviewers' public keys and identity details out of band, verify both identities independently, create the trust-store JSON, and compute its SHA-256:

```bash
sha256sum artifacts/api-server/release-evidence/foxy-beta6/benchmark-reviewer-trust.json
```

A repository owner must independently verify that file and set the resulting 64-character lowercase digest as the protected environment secret `FOXY_REVIEWER_TRUST_STORE_SHA256` in `foxy-github-release`. Do not derive or change this secret from the candidate branch. The publisher compares the committed keyring bytes to this protected environment anchor before running the scorer. Any later keyring change requires a separately reviewed trust decision and an explicit secret rotation by an owner/admin. The release workflow also requires the signed benchmark's scanner revision to equal the exact final PR head that received the human approval.


The report and adjudication must bind the exact report SHA-256, dataset manifest SHA-256, scanner revision and scanner-binary SHA-256. The reviewer keyring must be the one used when the two independent reviewers signed the canonical adjudication payload.

## Recompute locally

From repository root, after the three evidence files have been added:

```bash
node artifacts/api-server/scripts/score-agentshield-external.mjs \
  artifacts/api-server/release-evidence/foxy-beta6/external-benchmark-report.json \
  artifacts/api-server/release-evidence/foxy-beta6/external-benchmark-adjudication.json \
  artifacts/api-server/release-evidence/foxy-beta6/benchmark-reviewer-trust.json
```

The scorer writes `external-benchmark-score-report.json` alongside the evidence files. A nonzero exit is a release stop. Do not change issue #62 to closed unless the evidence is complete and the human reviewers have signed off.

## Release-time verification

The protected GitHub prerelease workflow re-runs the scorer on the committed source files, verifies the two Ed25519 reviewer identities, requires at least 30 verified positive cases and 30 negative controls, checks every alert is adjudicated, rejects unresolved uncertain labels/scan failures, enforces the Critical/High precision target, and compares the report's scanner-binary SHA-256 with `package/dist/agentshield.mjs` extracted from the exact package archive being published. It also compares the report's dataset SHA-256 with the frozen dataset manifest in the release source.

This binds the independently adjudicated report to the actual scanner binary in the candidate archive. A previous-run report with a different scanner binary, a stale report, an unsigned score file, a closed issue without evidence, or a score from another dataset must fail the publisher.

The source-only benchmark does not estimate population-level accuracy from its deterministic bounded sample. Interpret metrics only under the limitations in `docs/FOXY_EXTERNAL_SCANNER_BENCHMARK_PROTOCOL.md`.