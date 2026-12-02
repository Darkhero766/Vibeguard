# Foxy scanner external benchmark — operational protocol

Status: engineering harness added; actual external scan and independent adjudication still pending. This document does not claim accuracy results.

## Frozen candidate sample

The frozen dataset is `benchmark-external-projects.v1.json` (30 entries with immutable 40-character commit pins and SPDX metadata inspected on 1 December 2026):
- 3 intentionally vulnerable learning applications: OWASP NodeGoat, OWASP Juice Shop and DVNA.
- 27 natural public reference projects spanning JavaScript/TypeScript web frameworks, auth libraries, Supabase and example applications.

The 27 reference projects are **unlabeled natural samples**, not presumed secure or clean negative examples. The intentionally vulnerable cohort establishes known-vulnerable project context, not ground truth for every scanner rule. A human reviewer must identify specific vulnerable code paths and map them to supported rule IDs before recall can be measured.

## Execution

The dedicated workflow is `.github/workflows/foxy-external-benchmark.yml`. It runs on push to `integration/foxy-beta6` when benchmark code/manifest changes, or by manual dispatch after the workflow exists on an authorized branch.

The runner:
1. Verifies all 30 entries have unique IDs, fixed commit SHAs and SPDX metadata.
2. Reads the recursive GitHub tree for each exact commit and records file sizes, unsupported/ignored paths, symlinks and truncated trees.
3. Performs a shallow partial Git fetch of the exact SHA and retrieves only selected blob objects.
4. Uses deterministic SHA-256 priority sampling seeded by the exact project commit, with bounded limits (200 supported files, 1 MB/file, 8 MB/project) and at most four projects concurrently. Results preserve frozen manifest ordering; each project's temporary source tree is isolated. The selected subset is reproducible and avoids lexical-prefix bias; it is not a probability-weighted sample, so sample counts are not treated as population estimates.
5. Places selected source files in a temporary isolated Git worktree and runs only the built AgentShield scanner with an explicit bounded CLI override `--max-files 200`. The normal interactive CLI default remains 100 files; the external run reconciles its counts and paths against the scanner's returned `filesScanned` and `scannedPaths` fields, and never counts staged-but-unanalyzed files as scanned.
6. Does not run repository code, project package managers, install project dependencies, run tests, fetch submodules or enable Git LFS.
7. Removes the temporary source tree and emits reports with source paths and finding metadata only; raw source and secret values are not included.
8. Generates a hash-bound blank adjudication template.

The runner is a source-only static scan. The per-project 200-file cap is enforced by both the source selector and the CLI, while the CLI's default remains 100 for ordinary local invocations. The report counts only files present in the CLI's returned scanned-path inventory; any mismatch or unprovided finding path fails closed. The sample is bounded, deterministic hash-priority sampling, not a census. Its output is candidate alerts, not verdicts; selected-path coverage and exclusions remain explicit in each project report. Any project with truncated tree metadata, unsupported/ignored files, symlinks, LFS pointers, oversized files, file/byte limits, failed scans or incomplete scanner status is marked partial/failed; it cannot be described as a clean scan.

## Artifacts and independent scoring

Workflow artifact files:
- `external-benchmark-report.json`: pinned revision, file/byte coverage, per-project scan status, alerts and limitations.
- `external-benchmark-report.sha256`: checksum of the exact report bytes.
- `external-benchmark-adjudication.template.json`: one row per alert with two independent reviewer slots, adjudicator slot, plus empty known-vulnerability and negative-control registers.

Two independent reviewers must classify every alert as TP, FP, uncertain or duplicate and provide rationale plus evidence references. Disagreements require a third independent adjudicator. Duplicate alerts must reference a canonical alert. Reviewers must also add verified known-vulnerability records for FN measurement and reviewed negative controls. Each known-vulnerability and negative-control record must bind to a project ID, the exact frozen commit, and a file path in that project's `scannedPaths`; known-vulnerability records require two distinct reviewers, and false-negative labels are valid only for source paths that were actually scanned. Do not infer clean/negative status from absence of an alert or repository reputation.

After adjudication, run:

```bash
node artifacts/api-server/scripts/score-agentshield-external.mjs \
  external-benchmark-report.json \
  external-benchmark-adjudication.json
```

The scorer checks the exact report hash, scanner revision and scanner-binary hash, unique safe scanned-path inventories, path binding for alerts and evidence cases, case-normalized distinct reviewer identities, disagreement resolution, direct TP/FP canonical duplicate references, and unique source-case identities. Evidence repeated under different IDs is rejected. A completed adjudication must explicitly leave template-only status and record independent-review attestation. It reports aggregate, per-rule and per-severity TP/FP/FN, precision/recall with Wilson 95% intervals, negative-control specificity, alerts per 1,000 analyzed lines, duplicate rate, p50/p95 scan duration, scan failure rate and file/byte coverage. It fails closed if review evidence is incomplete.

## Issue #62 closure conditions

Issue #62 remains open until all of the following are supported by actual artifacts and human review:
- 30 pinned sources are scanned with failures and partial coverage accurately reported.
- License metadata and root license-file presence are checked; redistribution/legal clearance is separately reviewed.
- Every emitted alert is independently adjudicated.
- At least 30 independently verified positive vulnerability cases are entered for recall/FN analysis.
- At least 30 independently reviewed negative controls are entered.
- Critical/High precision is at least 90% on the adjudicated supported-rule cases.
- No reproducible false-positive floods remain, with explicit reviewer disposition.
- Recall, confidence intervals, coverage gaps, exclusions and scan failures are reported honestly.
- Independent human signoff is recorded.

The score gate cannot close Issue #62 by itself. A human must assess the benchmark report, limitations and reviewer evidence. Synthetic challenge-corpus results remain separate regression metrics and must not be represented as this external benchmark.

## Durable release evidence and binary binding

After the current candidate's external scan and independent adjudication are complete, commit the following files under `artifacts/api-server/release-evidence/foxy-beta6/`:

- `external-benchmark-report.json` — the exact report bytes from the verified workflow artifact.
- `external-benchmark-adjudication.json` — fully completed, source-grounded alert labels, positive vulnerability cases, negative controls and two-person final signoff, with the required Ed25519 reviewer attestations.
- `benchmark-reviewer-trust.json` — maintainer-controlled public keys for the identities verified out of band. Never commit reviewer private keys.
- `README.md` — the repository's evidence-retention and verification instructions.

Do not replace or edit the original report JSON. The adjudication must carry the exact SHA-256 of those report bytes. The scorer recomputes the report hash, canonical adjudication payload hash, Ed25519 signatures, verified reviewer identities, positive and negative case counts, per-rule/per-severity metrics and blockers.

The protected GitHub prerelease workflow re-runs the scorer from these committed files. It requires at least two verified reviewer identities, at least 30 verified positive cases and 30 negative controls, no unresolved uncertain alerts, no failed project scans, measured precision/recall and negative-control specificity, and Critical/High precision of at least 90%. The workflow then extracts `package/dist/agentshield.mjs` from the exact archive being released and compares its SHA-256 with the signed benchmark report's scanner-binary SHA-256. It also compares the score's dataset-manifest SHA-256 with the frozen manifest in the release source. A stale score or a report from a different scanner binary or dataset fails the release even when Issue #62 is closed.

The resulting score JSON is generated beside the committed evidence during protected release validation. The release gate is not satisfied by a manually edited score file or a closed issue alone; the underlying report, signed adjudication and trusted public-key set must verify successfully.

## Safety and release boundaries

No production database/Auth/billing/configuration/secret changes, deployment, migration, automatic remediation, PR merge, tag or release are authorized by this benchmark workflow. Keep PR #72 draft and unmerged until its independent security, host-acceptance, ownership and repository-governance gates are separately satisfied.

## 2026-12-02 review clarification

The local CLI \`--max-files\` contract counts supported source paths after extension and ignore filtering. Documentation, README files and other non-source Git entries do not consume the source-analysis budget. The ordinary \`scan --all\` default remains 100 supported source paths; an explicit bounded override may raise this to 200. Unsupported source languages and supported files beyond the cap remain visible as partial coverage and must not be described as scanned.

The external benchmark is a descriptive deterministic hash-priority discovery sample with hard file/byte limits and post-fetch exclusions. It is not a probability-weighted sample, and its per-language or aggregate coverage ratios cannot be used to infer population-level precision or recall. Candidate alerts remain unconfirmed until source-based human adjudication.

## 2026-12-02 — evidence reproducibility and reviewer access

The external benchmark workflow artifact is authenticated, not anonymously downloadable. Reviewers must use a GitHub-authenticated account and download the exact artifact:
\`\`\`bash
gh run download <RUN_ID> -n foxy-external-benchmark-<COMMIT_SHA> -D ./foxy-evidence
node ./foxy-evidence/verify-foxy-external-benchmark.mjs ./foxy-evidence <COMMIT_SHA>
\`\`\`
The evidence bundle now carries the exact scanner binary, pinned dataset manifest, runner/scorer sources, empty reviewer trust template, report, adjudication template and a SHA-256 manifest. The verifier recomputes bundled file hashes, report sidecar, scanner-binary hash and dataset-manifest hash, and checks revision/report/adjudication bindings. Supply the expected scanner commit from the workflow run independently.

Per-source-category file and byte coverage is descriptive telemetry only. The deterministic SHA-256 priority sample is capped, has post-fetch exclusions and is not probability weighted. It cannot produce whole-repository population precision/recall estimates. The output remains a candidate-alert discovery benchmark until source-level human adjudication is finished.

## 2026-12-02 — authenticated reviewer attestations

After two reviewers independently adjudicate the exact report, create an owner-maintained \`benchmark-reviewer-trust.json\` from the empty trust template. Add an active Ed25519 public key only after maintainers verify the reviewer's identity and public-key ownership out of band. Never accept self-submitted identity/key mappings.

Each reviewer signs the canonical adjudication payload (the complete adjudication document excluding only the \`reviewerSignoff.reviewAttestations\` array). Attach the signer's normalized ID, key fingerprint, payload SHA-256 and Ed25519 signature. The scorer checks the signature against the pinned keyring and requires all alert, positive-case, negative-control and final-signoff reviewer IDs to be members of the verified signer set. A third adjudicator must also be a verified signer when resolving disagreements.

Score with all three inputs:
\`\`\`bash
node artifacts/api-server/scripts/score-agentshield-external.mjs \\
  external-benchmark-report.json \\
  external-benchmark-adjudication.json \\
  benchmark-reviewer-trust.json
\`\`\`

This proves possession of keys pinned to reviewer identities by maintainers; it does **not** establish legal identity or prove that reviewers actually inspected source. Human source review remains mandatory. The benchmark's trust template intentionally ships empty, so the gate remains blocked until real reviewers are verified and sign.

