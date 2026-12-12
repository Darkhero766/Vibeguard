# Beta.11 final candidate test record — 2026-12-12

Tested source e681f160b8fed18ead4d685aa91589d1fee04a7a in [PR 89](https://github.com/Darkhero766/Vibeguard/pull/89). This evidence-only branch keeps the tested head unchanged. See [reproduction and control inventory](../FOXY_BETA11_QUALIFICATION.md).

[Cross-platform run](https://github.com/Darkhero766/Vibeguard/actions/runs/48936287886) passed all six jobs. [Live SUE](https://github.com/Darkhero766/Vibeguard/actions/runs/48936287804) passed. All 129 focused Linux tests, SDK smoke and package test passed again. Codex app-server discovered 10 tools. Full agent execution remains blocked by the sandbox. Package discovery took 219 and 242 ms. Local SHA-256 verified against manifest `8e50628aab4d7f5f69bfc115f1d2a1b466838e0e1ed65bf56e357a169f9a0b45`.

Paired rerun against 46ed3ddd using the linked method, three rounds per suite per revision.

| Suite | median wall ms base → candidate | median peak RSS KiB base → candidate | TP/TN/FP/FN both |
|---|---|---|---|
| AST | 3631 → 3380 | 105188 → 105064 | 12/12/0/0 |
| Taint | 397 → 402 | 107736 → 109012 | 25/25/0/0 |
| Adversarial | 466 → 524 | 52988 → 53576 | 16/14/0/0 |

All curated precision, recall and F1 values were 1.0. Mixed timing and RSS changes do not establish savings. No token or paid model usage measurements. Independent benchmark adjudication remains open in #62.

Automated second review verified that ambiguous and partial edits return unresolved evidence and that the owner workflow checks published bytes for both new and existing assets. No independent human approval, release publication, installer promotion or production change is attested here.
