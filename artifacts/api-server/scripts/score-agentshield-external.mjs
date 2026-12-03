#!/usr/bin/env node
// Scores only independently adjudicated, hash-bound external benchmark evidence.
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LABELS = new Set(['TP', 'FP', 'uncertain', 'duplicate']);

export function wilsonInterval(successes, total, z = 1.959963984540054) {
  if (!Number.isInteger(successes) || !Number.isInteger(total) || total < 0
    || successes < 0 || successes > total || total === 0) return null;
  const p = successes / total;
  const z2 = z * z;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const margin = z * Math.sqrt((p * (1 - p) / total) + (z2 / (4 * total * total))) / denominator;
  return { lower: Math.max(0, center - margin), upper: Math.min(1, center + margin), confidence: 0.95 };
}

function rate(counts) {
  const precisionDenominator = counts.tp + counts.fp;
  const recallDenominator = counts.tp + counts.fn;
  return {
    ...counts,
    precision: precisionDenominator ? counts.tp / precisionDenominator : null,
    precision95CI: wilsonInterval(counts.tp, precisionDenominator),
    recall: recallDenominator ? counts.tp / recallDenominator : null,
    recall95CI: wilsonInterval(counts.tp, recallDenominator),
  };
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(0, Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1));
  return sorted[rank];
}

function add(target, field) { target[field] = (target[field] || 0) + 1; }
export function safeEvidencePath(value) {
  if (typeof value !== 'string' || !value.length || value.includes('\0')) return false;
  const normalized = value.replaceAll('\\', '/');
  return !normalized.startsWith('/') && !/^[A-Za-z]:/.test(normalized)
    && normalized.split('/').every(part => part !== '' && part !== '.' && part !== '..');
}
function normalizedReviewerId(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter(key => value[key] !== undefined).sort();
    return '{' + keys.map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
export function reviewerAttestationPayload(adjudication) {
  const payload = structuredClone(adjudication);
  if (payload?.reviewerSignoff) delete payload.reviewerSignoff.reviewAttestations;
  return Buffer.from(canonicalJson(payload), 'utf8');
}
export function reviewerKeyFingerprint(publicKeyPem) {
  const key = createPublicKey(publicKeyPem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Reviewer public keys must use Ed25519.');
  return createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex');
}
export function verifyReviewerAttestations(adjudication, trustStore) {
  const errors = [];
  const trustedByKey = new Map();
  const trustedIds = new Map();
  if (trustStore?.schemaVersion !== 1 || !Array.isArray(trustStore.reviewers)) {
    errors.push('A schemaVersion 1 maintainer-pinned reviewer keyring is required.');
  } else {
    for (const reviewer of trustStore.reviewers) {
      const reviewerId = normalizedReviewerId(reviewer?.reviewerId);
      const keyId = String(reviewer?.keyId || '');
      if (!reviewerId || reviewer?.status !== 'active' || typeof reviewer?.publicKeyPem !== 'string') {
        errors.push('Reviewer keyring entries require an active reviewer ID and public key.');
        continue;
      }
      try {
        const fingerprint = reviewerKeyFingerprint(reviewer.publicKeyPem);
        if (keyId !== fingerprint) { errors.push('Reviewer keyring keyId does not match its Ed25519 public-key fingerprint.'); continue; }
        if (trustedByKey.has(keyId) || trustedIds.has(reviewerId)) { errors.push('Reviewer keyring contains duplicate key or reviewer identities.'); continue; }
        trustedByKey.set(keyId, { reviewerId, publicKeyPem: reviewer.publicKeyPem });
        trustedIds.set(reviewerId, keyId);
      } catch { errors.push('Reviewer keyring contains an invalid Ed25519 public key.'); }
    }
  }
  const signoff = adjudication?.reviewerSignoff || {};
  const attestations = Array.isArray(signoff.reviewAttestations) ? signoff.reviewAttestations : [];
  if (attestations.length < 2) errors.push('At least two Ed25519 reviewer attestations are required.');
  const payload = reviewerAttestationPayload(adjudication || {});
  const payloadSha256 = createHash('sha256').update(payload).digest('hex');
  const verifiedReviewerIds = new Set();
  const seenKeys = new Set();
  for (const attestation of attestations) {
    const keyId = String(attestation?.keyId || '');
    const reviewerId = normalizedReviewerId(attestation?.reviewerId);
    const trusted = trustedByKey.get(keyId);
    if (!trusted || trusted.reviewerId !== reviewerId || seenKeys.has(keyId) || verifiedReviewerIds.has(reviewerId)) {
      errors.push('Reviewer attestation does not map one-to-one to a trusted reviewer identity.');
      continue;
    }
    seenKeys.add(keyId);
    if (attestation?.signedPayloadSha256 !== payloadSha256) { errors.push('Reviewer signature is not bound to the current exact adjudication payload.'); continue; }
    try {
      const encoded = attestation?.signatureBase64;
      if (typeof encoded !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('invalid base64');
      const signature = Buffer.from(encoded, 'base64');
      if (signature.length !== 64 || signature.toString('base64') !== encoded) throw new Error('invalid signature length');
      if (!verifySignature(null, payload, createPublicKey(trusted.publicKeyPem), signature)) throw new Error('signature mismatch');
    } catch { errors.push('Reviewer attestation has an invalid Ed25519 signature.'); continue; }
    verifiedReviewerIds.add(reviewerId);
  }
  const signoffIds = Array.isArray(signoff.reviewers) ? signoff.reviewers.map(normalizedReviewerId) : [];
  if (signoffIds.length !== verifiedReviewerIds.size || signoffIds.some(id => !id || !verifiedReviewerIds.has(id))
    || new Set(signoffIds).size !== signoffIds.length) {
    errors.push('Final signoff reviewer identities must exactly match the verified Ed25519 attestations.');
  }
  return { errors, verifiedReviewerIds, payloadSha256 };
}
function hasDistinctReviewers(first, second) {
  const a = normalizedReviewerId(first);
  const b = normalizedReviewerId(second);
  return Boolean(a && b && a !== b);
}
function groupKey(ruleId, severity) { return String(ruleId) + '|' + String(severity); }

export function scoreExternalBenchmark(report, adjudication, trustedReviewerKeyring = null) {
  const blockers = [];
  const reviewerVerification = verifyReviewerAttestations(adjudication, trustedReviewerKeyring);
  blockers.push(...reviewerVerification.errors);
  const verifiedReviewerIds = reviewerVerification.verifiedReviewerIds;
  if (report?.benchmarkType !== 'pinned_external_project_alert_discovery_not_adjudicated_accuracy') {
    blockers.push('Unexpected benchmark report type.');
  }
  if (!Array.isArray(report.projects) || report.projects.length !== 30) blockers.push('Expected exactly 30 pinned projects.');
  if (adjudication?.status !== 'independently_reviewed') {
    blockers.push('Adjudication status must be explicitly changed from template_only_unreviewed after human review.');
  }
  if (adjudication?.datasetId !== report.datasetId
    || adjudication?.datasetManifestSha256 !== report.datasetManifestSha256
    || adjudication?.scannerRevision !== report.scannerRevision) {
    blockers.push('Adjudication does not bind to this dataset manifest and scanner revision.');
  }

  const projects = Array.isArray(report.projects) ? report.projects : [];
  const projectById = new Map();
  for (const project of projects) {
    if (!project?.id || projectById.has(project.id)) {
      blockers.push('External report contains missing or duplicate project IDs.');
      continue;
    }
    projectById.set(project.id, project);
    if (!/^[a-f0-9]{40}$/i.test(project.commit || '') || !Array.isArray(project.scannedPaths)) {
      blockers.push('Project ' + String(project.id) + ' has an invalid commit pin or missing scanned-path inventory.');
    } else {
      const seenPaths = new Set();
      for (const sourcePath of project.scannedPaths) {
        if (!safeEvidencePath(sourcePath) || seenPaths.has(sourcePath)) {
          blockers.push('Project ' + String(project.id) + ' has an unsafe or duplicate scanned path.');
          break;
        }
        seenPaths.add(sourcePath);
      }
      if (!Number.isSafeInteger(project.scannedFileCount)
        || project.scannedFileCount !== project.scannedPaths.length) {
        blockers.push('Project ' + String(project.id) + ' scannedFileCount must exactly match its scanned-path inventory.');
      }
    }
    if (!['complete', 'partial_coverage', 'failed', 'no_supported_source_files'].includes(project.status)) {
      blockers.push('Project ' + String(project.id) + ' has an invalid scan status.');
    }
  }
  if (!/^[a-f0-9]{64}$/i.test(report.datasetManifestSha256 || '')
    || !/^[a-f0-9]{40}$/i.test(report.scannerRevision || '')
    || !/^[a-f0-9]{64}$/i.test(report.scannerBinarySha256 || '')) {
    blockers.push('Report must bind a valid manifest SHA-256, scanner revision and scanner-binary SHA-256.');
  }
  if (adjudication?.scannerBinarySha256 !== report.scannerBinarySha256) {
    blockers.push('Adjudication does not bind to the exact scanner binary hash.');
  }
  if (!/^[a-f0-9]{64}$/i.test(adjudication?.reportSha256 || '')) {
    blockers.push('Adjudication must include the SHA-256 of the exact scan report bytes.');
  }

  const findings = Array.isArray(report.alerts) ? report.alerts : [];
  const findingById = new Map();
  for (const finding of findings) {
    const id = finding?.alertId;
    if (typeof id !== 'string' || !id.length || findingById.has(id)) {
      blockers.push('External report contains a missing or duplicate alert ID.');
      continue;
    }
    findingById.set(id, finding);
    const project = projectById.get(finding.projectId);
    if (!project || finding.repository !== project.repository || finding.commit !== project.commit
      || !safeEvidencePath(finding.path) || !project.scannedPaths.includes(finding.path)
      || !Number.isInteger(finding.line) || finding.line < 1 || !finding.ruleId || !finding.severity) {
      blockers.push('Alert ' + id + ' must bind to a valid pinned project, a scanned safe path, a positive line number, rule and severity.');
    }
  }
  const adjudicatedById = new Map();
  const totals = { tp: 0, fp: 0, fn: 0, uncertain: 0, duplicates: 0 };
  const perRule = {};
  const perSeverity = {};
  const perRuleSeverity = {};
  const perProject = {};
  const labelFor = (record, id) => {
    const first = record.reviewer1 || {};
    const second = record.reviewer2 || {};
    if (!hasDistinctReviewers(first.reviewerId, second.reviewerId)) {
      blockers.push('Alert ' + id + ' requires two distinct reviewer identities.');
      return null;
    }
    if (!verifiedReviewerIds.has(normalizedReviewerId(first.reviewerId))
      || !verifiedReviewerIds.has(normalizedReviewerId(second.reviewerId))) {
      blockers.push('Alert ' + id + ' reviewer IDs are not bound to trusted Ed25519 reviewer attestations.');
      return null;
    }
    if (!LABELS.has(first.label) || !LABELS.has(second.label)) {
      blockers.push('Alert ' + id + ' has an incomplete or invalid reviewer label.');
      return null;
    }
    if (typeof first.evidenceRef !== 'string' || !first.evidenceRef.trim()
      || typeof second.evidenceRef !== 'string' || !second.evidenceRef.trim()
      || typeof first.rationale !== 'string' || !first.rationale.trim()
      || typeof second.rationale !== 'string' || !second.rationale.trim()) {
      blockers.push('Alert ' + id + ' requires evidence references and rationale from both reviewers.');
      return null;
    }
    if (first.label === second.label) return first.label;
    const third = record.adjudicator || {};
    const thirdReviewerId = normalizedReviewerId(third.reviewerId);
    if (!thirdReviewerId || !verifiedReviewerIds.has(thirdReviewerId)
      || [normalizedReviewerId(first.reviewerId), normalizedReviewerId(second.reviewerId)].includes(thirdReviewerId)
      || !LABELS.has(third.label) || typeof third.evidenceRef !== 'string' || !third.evidenceRef.trim()
      || typeof third.rationale !== 'string' || !third.rationale.trim()) {
      blockers.push('Disagreement for alert ' + id + ' requires a third independent adjudicator.');
      return null;
    }
    return third.label;
  };

  const reviewRecords = Array.isArray(adjudication.alerts) ? adjudication.alerts : [];
  if (reviewRecords.length !== findings.length) blockers.push('Every emitted alert must have exactly one adjudication record.');
  for (const record of reviewRecords) {
    const id = record.alertId;
    const finding = findingById.get(id);
    if (!finding) { blockers.push('Adjudication references an unknown alert: ' + String(id)); continue; }
    if (adjudicatedById.has(id)) { blockers.push('Duplicate adjudication record for alert: ' + id); continue; }
    const label = labelFor(record, id);
    if (!label) continue;
    if (label === 'duplicate') {
      const canonical = findingById.get(record.canonicalAlertId);
      if (!record.canonicalAlertId || record.canonicalAlertId === id || !canonical
        || canonical.projectId !== finding.projectId || canonical.commit !== finding.commit
        || canonical.ruleId !== finding.ruleId || canonical.path !== finding.path) {
        blockers.push('Duplicate alert ' + id + ' must reference an existing canonical alert in the same project, commit, rule and path.');
        continue;
      }
      add(totals, 'duplicates');
    } else {
      add(totals, label.toLowerCase());
      const rule = perRule[finding.ruleId] ||= { tp: 0, fp: 0, fn: 0 };
      const severity = perSeverity[finding.severity] ||= { tp: 0, fp: 0, fn: 0 };
      const group = groupKey(finding.ruleId, finding.severity);
      const combined = perRuleSeverity[group] ||= { tp: 0, fp: 0, fn: 0 };
      if (label === 'TP') { add(rule, 'tp'); add(severity, 'tp'); add(combined, 'tp'); }
      if (label === 'FP') { add(rule, 'fp'); add(severity, 'fp'); add(combined, 'fp'); }
      if (label === 'uncertain') {
        const project = perProject[finding.projectId] ||= { tp: 0, fp: 0, uncertain: 0, duplicates: 0 };
        add(project, 'uncertain');
      }
    }
    adjudicatedById.set(id, label);
    const project = perProject[finding.projectId] ||= { tp: 0, fp: 0, uncertain: 0, duplicates: 0 };
    if (label === 'TP') add(project, 'tp');
    if (label === 'FP') add(project, 'fp');
    if (label === 'duplicate') add(project, 'duplicates');
  }
  for (const record of reviewRecords) {
    if (adjudicatedById.get(record.alertId) === 'duplicate') {
      const canonicalLabel = adjudicatedById.get(record.canonicalAlertId);
      if (!['TP', 'FP'].includes(canonicalLabel)) {
        blockers.push('Duplicate alert ' + record.alertId + ' must point directly to a resolved TP or FP canonical alert.');
      }
    }
  }

  const knownVulnerabilities = Array.isArray(adjudication.knownVulnerabilities)
    ? adjudication.knownVulnerabilities : [];
  const knownIds = new Set();
  const knownCaseKeys = new Set();
  for (const vulnerability of knownVulnerabilities) {
    if (!vulnerability.id || knownIds.has(vulnerability.id)) {
      blockers.push('Known-vulnerability entries require unique IDs.');
      continue;
    }
    knownIds.add(vulnerability.id);
    const caseKey = JSON.stringify([vulnerability.projectId, vulnerability.commit, vulnerability.ruleId, vulnerability.path]);
    const project = projectById.get(vulnerability.projectId);
    if (vulnerability.verified !== true || !project || !vulnerability.commit
      || project.commit !== vulnerability.commit || !vulnerability.ruleId
      || !vulnerability.severity || !safeEvidencePath(vulnerability.path)
      || typeof vulnerability.evidenceRef !== 'string' || !vulnerability.evidenceRef.trim()
      || !hasDistinctReviewers(vulnerability.reviewer1Id, vulnerability.reviewer2Id)
      || !verifiedReviewerIds.has(normalizedReviewerId(vulnerability.reviewer1Id))
      || !verifiedReviewerIds.has(normalizedReviewerId(vulnerability.reviewer2Id))
      || !Array.isArray(project.scannedPaths) || !project.scannedPaths.includes(vulnerability.path)) {
      blockers.push('Known vulnerability ' + vulnerability.id
        + ' must bind to a pinned, actually scanned safe path and have two distinct reviewers plus source evidence.');
      continue;
    }
    if (knownCaseKeys.has(caseKey)) {
      blockers.push('Known-vulnerability evidence repeats the same project/commit/rule/path case under a different ID.');
      continue;
    }
    knownCaseKeys.add(caseKey);
    if (vulnerability.scanDetected === false) {
      const conflicting = findings.some(f => f.projectId === vulnerability.projectId
        && f.commit === vulnerability.commit && f.ruleId === vulnerability.ruleId
        && f.path === vulnerability.path
        && adjudicatedById.get(f.alertId) === 'TP');
      if (conflicting) {
        blockers.push('Known vulnerability ' + vulnerability.id + ' is marked missed but has a TP alert at the same path/rule.');
        continue;
      }
      add(totals, 'fn');
      const rule = perRule[vulnerability.ruleId] ||= { tp: 0, fp: 0, fn: 0 };
      const severity = perSeverity[vulnerability.severity] ||= { tp: 0, fp: 0, fn: 0 };
      const group = groupKey(vulnerability.ruleId, vulnerability.severity);
      const combined = perRuleSeverity[group] ||= { tp: 0, fp: 0, fn: 0 };
      add(rule, 'fn'); add(severity, 'fn'); add(combined, 'fn');
    } else if (vulnerability.scanDetected === true) {
      const matched = findingById.get(vulnerability.matchedAlertId);
      if (!matched || matched.projectId !== vulnerability.projectId
        || matched.commit !== vulnerability.commit || matched.ruleId !== vulnerability.ruleId
        || matched.path !== vulnerability.path || matched.severity !== vulnerability.severity
        || adjudicatedById.get(vulnerability.matchedAlertId) !== 'TP') {
        blockers.push('Detected known vulnerability ' + vulnerability.id
          + ' must map to a same-path, same-rule, same-severity independently adjudicated TP alert.');
      }
    } else {
      blockers.push('Known vulnerability ' + vulnerability.id + ' requires scanDetected true or false.');
    }
  }

  const negativeControls = Array.isArray(adjudication.negativeControls) ? adjudication.negativeControls : [];
  const negativeIds = new Set();
  const negativeCaseKeys = new Set();
  let trueNegativeControls = 0;
  let matchedNegativeControls = 0;
  for (const control of negativeControls) {
    if (!control.id || negativeIds.has(control.id)) { blockers.push('Negative-control entries require unique IDs.'); continue; }
    negativeIds.add(control.id);
    const controlKey = JSON.stringify([control.projectId, control.commit, control.ruleId, control.path]);
    const project = projectById.get(control.projectId);
    if (control.verified !== true || control.expectedNoFinding !== true || !project
      || !control.commit || project.commit !== control.commit || !control.ruleId
      || !safeEvidencePath(control.path) || typeof control.evidenceRef !== 'string' || !control.evidenceRef.trim()
      || !hasDistinctReviewers(control.reviewer1Id, control.reviewer2Id)
      || !verifiedReviewerIds.has(normalizedReviewerId(control.reviewer1Id))
      || !verifiedReviewerIds.has(normalizedReviewerId(control.reviewer2Id))
      || !Array.isArray(project.scannedPaths) || !project.scannedPaths.includes(control.path)) {
      blockers.push('Negative control ' + control.id
        + ' must bind to a pinned, actually scanned safe path and have two distinct reviewers plus source evidence.');
      continue;
    }
    if (negativeCaseKeys.has(controlKey)) {
      blockers.push('Negative-control evidence repeats the same project/commit/rule/path case under a different ID.');
      continue;
    }
    negativeCaseKeys.add(controlKey);
    const matches = findings.filter(f => f.projectId === control.projectId
      && f.commit === control.commit && f.ruleId === control.ruleId && f.path === control.path);
    if (!matches.length) trueNegativeControls += 1;
    else {
      matchedNegativeControls += 1;
      if (matches.some(f => adjudicatedById.get(f.alertId) !== 'FP')) {
        blockers.push('A finding matching negative control ' + control.id + ' must be adjudicated FP.');
      }
    }
  }

  const signoff = adjudication.reviewerSignoff || {};
  const signoffReviewers = Array.isArray(signoff.reviewers) ? signoff.reviewers : [];
  const normalizedSignoffReviewers = signoffReviewers.map(normalizedReviewerId);
  if (signoff.approved !== true || signoff.independentReviewConfirmed !== true || normalizedSignoffReviewers.length < 2
    || normalizedSignoffReviewers.some(id => !id)
    || new Set(normalizedSignoffReviewers).size !== normalizedSignoffReviewers.length
    || typeof signoff.signedAt !== 'string' || !Number.isFinite(Date.parse(signoff.signedAt))
    || signoff.noReproducibleFalsePositiveFloods !== true) {
    blockers.push('Final human signoff requires two reviewers, timestamp, and explicit false-positive-flood disposition.');
  }

  const scanDurations = (report.projects || []).map(p => p.scanDurationMs).filter(Number.isFinite);
  const scanFiles = (report.projects || []).reduce((sum, p) => sum + (p.scannedFileCount || 0), 0);
  const scanLines = (report.projects || []).reduce((sum, p) => sum + (p.scannedLines || 0), 0);
  const candidateFiles = (report.projects || []).reduce((sum, p) => sum + (p.supportedCandidateFileCount || 0), 0);
  const scannedBytes = (report.projects || []).reduce((sum, p) => sum + (p.scannedBytes || 0), 0);
  const candidateBytes = (report.projects || []).reduce((sum, p) => sum + (p.supportedCandidateBytes || 0), 0);
  const failedProjects = (report.projects || []).filter(p => p.status === 'failed').length;
  const coverage = {
    scannedFiles: scanFiles, supportedCandidateFiles: candidateFiles,
    fileRatio: candidateFiles ? scanFiles / candidateFiles : null,
    scannedBytes, supportedCandidateBytes: candidateBytes,
    byteRatio: candidateBytes ? scannedBytes / candidateBytes : null,
    projectStatuses: {
      complete: (report.projects || []).filter(p => p.status === 'complete').length,
      partial: (report.projects || []).filter(p => p.status === 'partial_coverage').length,
      failed: failedProjects,
      noSupportedFiles: (report.projects || []).filter(p => p.status === 'no_supported_source_files').length,
    },
    treeTruncatedProjects: (report.projects || []).filter(p => p.treeTruncated).length,
  };
  const result = {
    schemaVersion: 1,
    benchmarkType: 'independently_adjudicated_external_project_accuracy',
    datasetId: report.datasetId,
    datasetManifestSha256: report.datasetManifestSha256,
    scannerRevision: report.scannerRevision,
    scannerBinarySha256: report.scannerBinarySha256,
    verifiedPositiveCases: knownCaseKeys.size,
    sourceReportSha256: adjudication.reportSha256,
    adjudicationPayloadSha256: reviewerVerification.payloadSha256,
    generatedAt: new Date().toISOString(),
    reviewerIdentityVerification: {
      method: 'Ed25519 signatures verified against the maintainer-pinned reviewer keyring',
      verifiedReviewerIds: [...verifiedReviewerIds].sort(),
      signedPayloadSha256: reviewerVerification.payloadSha256,
      identityLimit: 'This proves possession of keys whose identity mapping was independently pinned by maintainers; it does not itself establish a real-world person identity.',
    },
    totals,
    precision: totals.tp + totals.fp ? totals.tp / (totals.tp + totals.fp) : null,
    precision95CI: wilsonInterval(totals.tp, totals.tp + totals.fp),
    recall: totals.tp + totals.fn ? totals.tp / (totals.tp + totals.fn) : null,
    recall95CI: wilsonInterval(totals.tp, totals.tp + totals.fn),
    perRule: Object.fromEntries(Object.entries(perRule).map(([key, value]) => [key, rate(value)])),
    perSeverity: Object.fromEntries(Object.entries(perSeverity).map(([key, value]) => [key, rate(value)])),
    perRuleSeverity: Object.fromEntries(Object.entries(perRuleSeverity).map(([key, value]) => [key, rate(value)])),
    negativeControls: {
      reviewed: negativeCaseKeys.size,
      trueNegativeControls,
      controlsWithFindings: matchedNegativeControls,
      specificity: trueNegativeControls + matchedNegativeControls
        ? trueNegativeControls / (trueNegativeControls + matchedNegativeControls) : null,
    },
    metrics: {
      alertsPer1000AnalyzedLines: scanLines ? (findings.length / scanLines) * 1000 : null,
      duplicateRate: findings.length ? totals.duplicates / findings.length : null,
      scanP50DurationMs: percentile(scanDurations, 0.5),
      scanP95DurationMs: percentile(scanDurations, 0.95),
      scanFailureRate: report.projects?.length ? failedProjects / report.projects.length : null,
      coverage,
    },
    blockers,
  };
  const highCritical = ['Critical', 'High'].flatMap(severity => {
    const group = perSeverity[severity];
    return group ? [group] : [];
  });
  const highCriticalTP = highCritical.reduce((sum, item) => sum + item.tp, 0);
  const highCriticalFP = highCritical.reduce((sum, item) => sum + item.fp, 0);
  const highCriticalPrecision = highCriticalTP + highCriticalFP
    ? highCriticalTP / (highCriticalTP + highCriticalFP) : null;
  result.criticalHighPrecision = highCriticalPrecision;
  if (knownCaseKeys.size < 30) blockers.push('At least 30 unique, independently verified positive vulnerability cases are required for the release evidence package.');
  if (negativeCaseKeys.size < 30) blockers.push('At least 30 unique, independently reviewed negative controls are required.');
  if (findings.length !== adjudicatedById.size) blockers.push('Not all scanner alerts have a valid final adjudication.');
  if (totals.uncertain > 0) blockers.push('Uncertain alerts remain unresolved.');
  if (failedProjects > 0) blockers.push('One or more external project scans failed.');
  if (highCriticalPrecision === null || highCriticalPrecision < 0.9) blockers.push('Critical/High precision is below the proposed 90% target or has no adjudicated denominator.');
  if (trueNegativeControls === 0) blockers.push('No independently reviewed true-negative controls were recorded.');
  result.blockers = [...new Set(blockers)];
  result.releaseEvidenceReadyForHumanDecision = result.blockers.length === 0;
  return result;
}

async function main() {
  const [reportPath, adjudicationPath, trustStorePath] = process.argv.slice(2);
  if (!reportPath || !adjudicationPath || !trustStorePath) {
    throw new Error('Usage: node score-agentshield-external.mjs external-benchmark-report.json adjudication.json benchmark-reviewer-trust.json');
  }
  const reportBytes = await readFile(path.resolve(reportPath));
  const adjudication = JSON.parse(await readFile(path.resolve(adjudicationPath), 'utf8'));
  const trustedReviewerKeyring = JSON.parse(await readFile(path.resolve(trustStorePath), 'utf8'));
  const report = JSON.parse(reportBytes.toString('utf8'));
  const reportSha256 = createHash('sha256').update(reportBytes).digest('hex');
  if (reportSha256 !== adjudication.reportSha256) {
    throw new Error('Adjudication report hash does not match the exact external scan artifact.');
  }
  const score = scoreExternalBenchmark(report, adjudication, trustedReviewerKeyring);
  const output = path.join(path.dirname(path.resolve(adjudicationPath)), 'external-benchmark-score-report.json');
  await writeFile(output, JSON.stringify(score, null, 2) + '\n');
  console.log(JSON.stringify({ output, releaseEvidenceReadyForHumanDecision: score.releaseEvidenceReadyForHumanDecision,
    totals: score.totals, precision: score.precision, recall: score.recall,
    criticalHighPrecision: score.criticalHighPrecision, blockers: score.blockers }, null, 2));
  if (!score.releaseEvidenceReadyForHumanDecision) process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error('External benchmark score failed closed: ' + String(error?.message || error)); process.exitCode = 1; });
}
