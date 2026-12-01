# External scanner benchmark protocol (Issue #62)

Status: **protocol/scaffold only**. No external-project scan, label, adjudication or accuracy result is claimed by this document. This protocol is intended to prevent the synthetic target-rule benchmarks from being misrepresented as external scanner accuracy.

## 1. Dataset selection and pinning

Select 30 public projects or deliberately vulnerable fixtures with documented license/permission and a pinned immutable commit SHA. Selection must be documented before scoring. Include clean/negative examples and vulnerable/positive examples across supported JS, TS, Next.js, Supabase SQL and configuration surfaces. Do not include unsupported-language cases in the accuracy denominator; report those separately as coverage limitations.

For each project record: dataset ID, upstream URL, commit SHA, license, selection rationale, language/framework, expected supported checks, scan scope, scanner version/commit, corpus/ruleset version, scan date, files/bytes analyzed, ignored files, unsupported files, failures, duration, and report artifact hash. Never execute arbitrary fixture-project code; use source-only scanning in a disposable, network-restricted runner. Do not log or retain real secrets discovered in public projects; redact them in evidence.

## 2. Multi-label adjudication

Treat all scanner output as candidate alerts, not verdicts. Each alert must be independently reviewed by two reviewers where feasible, with disagreements resolved by a third adjudicator. Labels: TP, FP, uncertain, duplicate. Reviewers must record rule ID, severity, location, evidence, rationale, exploitability context, and whether the check is within declared scanner coverage. Duplicates must reference the canonical alert. Uncertain cases are reported separately and excluded from point estimates with sensitivity bounds documented.

To measure false negatives, create a separately curated and pinned set of supported, known-vulnerable cases with source evidence and expected detector families. Do not use scanner output to define ground truth. Preserve the holdout set from tuning and document any contamination.

## 3. Metrics

Report multi-label results across all adjudicated alerts and known vulnerable cases, plus per-rule and per-severity results. Report TP, FP, FN, uncertain, duplicates, precision, recall (only when a meaningful labeled positive denominator exists), alerts per 1,000 analyzed lines, duplicate rate, p50/p95 scan duration, scan failure rate, and coverage (files/bytes). Report confidence intervals and sampling limitations. Also retain the existing synthetic target-rule benchmark as a distinct regression metric.

Do not count a repository as clean when scan coverage is incomplete, failed, unsupported or unknown. Never infer recall from an unlabeled repository or a corpus consisting only of scanner findings.

## 4. Dataset-selection safeguards

- Selection criteria and dataset list are frozen before results are inspected.
- Prefer diverse, maintained, licensed repositories and purpose-built vulnerable fixtures with clear source-level evidence.
- Record license and commit pin for every source. Review redistribution rights before publishing source or excerpts.
- Keep a separate tuning set and holdout; do not tune on the final holdout.
- Avoid oversampling examples for rules that already perform well; disclose stratification.
- Document exclusions, reasons, and any failed scans. Do not silently drop difficult cases.
- Use source-only scan and prohibit execution of repository scripts or tests.
- Redact credentials and sensitive personal data from public benchmark reports.

## 5. Acceptance targets and release disposition

Issue #62 proposes Critical/High precision >= 90% in adjudicated supported-rule cases and no reproducible false-positive floods. These are proposed release targets, not achieved results. Recall and coverage must be reported transparently; no blanket scanner accuracy claim is authorized by this protocol. A human reviewer must sign the final report and decide whether evidence meets release criteria.

## 6. Files and report schema

Use `benchmark-projects.template.json` for project records and `benchmark-adjudication.template.json` for alert-level review. Store actual results as a versioned report artifact; do not replace templates with fabricated labels. The report must include dataset and scanner revisions, source hashes, methodology, exclusions, aggregate/per-rule/per-severity metrics, uncertainty, coverage, performance, failures, and reviewer signoff.

## 7. Safety boundary

This protocol does not authorize production deployment, production DB/Auth/billing changes, migrations, automated remediation, executing external project code, or closing Issue #62. The issue remains open until actual evidence is gathered, independently adjudicated, and human-approved.
