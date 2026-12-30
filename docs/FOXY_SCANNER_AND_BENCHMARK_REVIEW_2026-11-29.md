# Foxy scanner and benchmark evidence review — 29 November 2026

## Executive conclusion

Foxy is a bounded local static-analysis tool with a mix of regular-expression heuristics and selected JavaScript/TypeScript AST analyses. It is not a compiler-aware whole-program security analyzer, a runtime exploit tester, an authorization verifier, or a security certification.

Its current benchmark evidence is useful for regression and challenge-corpus tracking. The results must be described as **synthetic, target-rule-per-case challenge metrics**, not product-wide real-world precision/recall.

The review did not change scanner verdict logic or corpus labels to improve the score. It clarified the metric scope, added off-target finding counts to the additional adversarial report, and recorded the actual coverage boundaries below.

## Implemented scanner coverage

The source capability registry declares the following supported or partial surfaces:

| Surface | Declared coverage | Actual boundary |
|---|---|---|
| JavaScript / TypeScript | Supported heuristics | General scanner patterns plus selected TypeScript AST checks; not whole-program analysis |
| Python | Limited pattern heuristics, not AST | Selected shell, pickle, YAML, TLS, tempfile and request-shaped dynamic-code patterns |
| SQL | Supported heuristics | Selected SQL/RLS/policy patterns; no database connection or effective permission evaluation |
| JSON / YAML / environment files | Pattern-based partial | Configuration checks only; not schema-complete analysis |
| Go, Ruby, PHP | Partial regex heuristics | Selected weak-hash, path-traversal and command-injection patterns |
| Rust, Java | Partial regex heuristics | Selected weak-hash patterns |
| C#, C/C++, Kotlin, Swift | No dedicated SAST | Must not be represented as covered languages |

### JavaScript and TypeScript

The experimental AST layer uses the TypeScript parser and applies bounded syntax/data-flow checks. The implementation includes:

- selected constructed-SQL string checks;
- selected request-input-to-SQL-sink taint analysis;
- one-hop named relative imports between selected changed files;
- syntax-level Next.js mutation-route authentication checks;
- selected SQL policy syntax checks.

The cross-file analyzer resolves only selected relative imports among files in the current selection. It is not an arbitrary call-graph, interprocedural or whole-repository proof. The SQL taint logic is limited to recognized database-like handles and a bounded expression model. Sanitizer modeling is incomplete.

### Python

The Python engine explicitly documents that it is not a Python AST or taint engine. It uses bounded source patterns and a small local variable-name taint approximation. It skips files above its line budget and does not model general Python control flow, imports, decorators, dynamic dispatch, object behavior or interprocedural propagation.

### Next.js route authorization

The route analyzer is scoped to exported HTTP handlers in Next.js `app/api/**/route.*` paths and selected database write calls. It looks for a limited set of known authentication sources and a checked denial path before a supported write.

It does not follow external middleware or helper implementations and does not verify user permissions, tenant boundaries, resource ownership or row-level authorization. Its findings are syntactic review prompts, not exploit proof.

### Supabase / SQL policy checks

The SQL policy module states that it is regex-based, not a SQL parser, and has no database connection. It checks explicit RLS-disable statements and a selected pattern of client-facing mutation policies with unconditional predicates. It does not reconstruct effective grants, inherited roles, complete policy state, views, functions, triggers or the semantics of a live database.

### Coverage limits and UNKNOWN behavior

The MCP scanner bounds changed/full scans to at most 100 files, 1 MB per file and 8 MB aggregate source bytes. It scans supported extensions and excludes configured paths such as `.git`, `node_modules`, `.next`, `dist`, `build`, `coverage` and `vendor`.

Changed-file scans operate on Git-visible changed paths. A result of `no_changed_files` explicitly means no security scan was performed; it is not a clean pass. Unsupported or intentionally ignored changed paths cause partial coverage. Incomplete scanner output, file changes during a scan, unsupported paths, truncation or baseline mismatch must remain UNKNOWN/incomplete rather than be presented as clean.

Remediation verification is a complete static re-scan of the available scope. It does not run the project's unit/integration tests, exercise runtime behavior, validate production permissions or prove exploitability.

## Benchmark design and interpretation

### Curated corpus

The curated corpus contains 120 synthetic cases across 12 categories, with five expected-positive and five expected-negative cases per category. The benchmark runs each case as an individual file, then checks whether the report contains that case's named `ruleId`.

Qualification floors currently include overall target-rule precision of at least 0.90 and recall of at least 0.85, plus per-category precision and recall of at least 0.60.

### Holdout corpus

The separate holdout corpus contains 24 synthetic challenge cases across six categories, with two expected-positive and two expected-negative cases per category. Its per-category floors are at least 0.50 precision and 0.50 recall. Its source comments explicitly preserve intentional blind spots, including string-concatenated SQL, quoted SQL identifiers and application-specific authentication helpers.

### Additional adversarial corpus

The additional adversarial corpus contains 30 independently authored synthetic cases across several rule families. It has no product-accuracy threshold; its report sets `thresholds: null`. Its labels remain rule-expectation challenges, not exploit validation.

### What the precision/recall numbers measure

Each case evaluates only its named target rule:

- expected positive + target rule present = TP;
- expected positive + target rule absent = FN;
- expected negative + target rule present = FP;
- expected negative + target rule absent = TN.

Other rules raised on the same file are not included in those TP/TN/FP/FN counts. The curated benchmark already reports such findings separately as `offTargetFindings`; the additional adversarial benchmark now reports the same separate count. The report's `metricScope` is explicitly `target_rule_only_per_case`.

Therefore, these reports do **not** measure all findings emitted by the scanner against a complete multi-label ground truth. They do not estimate real-world precision, recall, prevalence, exploitability or security posture of arbitrary repositories. The minimums and thresholds are regression gates for these named synthetic challenge corpora only.

## Safe release language

Accurate claims for this candidate:

- “Local static scanner for supported changed files and bounded full scans.”
- “Uses heuristic checks and selected JavaScript/TypeScript AST analyses.”
- “Reports findings with confidence and verification limitations.”
- “Unsupported or incomplete coverage is not a clean result.”
- “Synthetic benchmark thresholds are regression evidence, not real-world accuracy estimates.”
- “Independent review and live-host acceptance are separate release gates.”

Avoid claims such as “secure by design,” “detects all vulnerabilities,” “complete language support,” “proves authorization,” “verified exploit,” or “X% real-world detection accuracy.”

## Engineering follow-ups for future evidence

1. Build a per-rule/per-language coverage matrix with explicit unsupported and partial states.
2. Add independently adjudicated, multi-label repository-level fixtures in addition to the target-rule-per-case synthetic corpus.
3. Record all emitted findings against adjudicated labels, while keeping target-rule regression metrics separate.
4. Add external middleware/resource-authorization fixtures and database role tests before claiming authorization coverage.
5. Preserve all holdout labels, failed cases and off-target findings; never silently relabel or remove a difficult case to improve a score.

**Disposition:** scanner and benchmark evidence is suitable for bounded synthetic regression tracking and human triage. It is not a substitute for independent security review, live-host testing or production authorization testing.
