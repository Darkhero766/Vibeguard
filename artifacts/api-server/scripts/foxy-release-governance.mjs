const REQUIRED_QUALIFICATION_CHECKS = Object.freeze([
  "Foxy release qualification (ubuntu-latest)",
  "Foxy release qualification (macos-latest)",
  "Foxy release qualification (windows-latest)",
  "Foxy runtime compatibility (Node 26 LTS) (ubuntu-latest)",
  "Foxy runtime compatibility (Node 26 LTS) (macos-latest)",
  "Foxy runtime compatibility (Node 26 LTS) (windows-latest)",
]);

function reject(message) {
  throw new Error(message);
}

function explicitlyDisabled(value) {
  return value === false || Boolean(value && typeof value === "object" && value.enabled === false);
}

/**
 * branchSummary is GET /branches/main. protection is the separate,
 * Administration:read GET /branches/main/protection response.
 */
export function verifyMainBranchProtection(branchSummary, protection) {
  if (!branchSummary || branchSummary.name !== "main" || branchSummary.protected !== true) {
    reject("The main branch must be protected.");
  }
  if (!protection || typeof protection !== "object") {
    reject("The detailed main branch-protection response is required.");
  }
  const reviews = protection.required_pull_request_reviews || {};
  if (!Number.isSafeInteger(reviews.required_approving_review_count)
    || reviews.required_approving_review_count < 1
    || reviews.required_approving_review_count > 6) {
    reject("main must require between one and six approving pull-request reviews.");
  }
  if (reviews.dismiss_stale_reviews !== true) {
    reject("main must dismiss stale approvals after new commits.");
  }
  if (reviews.require_last_push_approval !== true) {
    reject("main must require approval of the latest reviewable push.");
  }
  const bypass = reviews.bypass_pull_request_allowances;
  if (!bypass || typeof bypass !== "object" || Array.isArray(bypass)
    || ["users", "teams", "apps"].some(key =>
      !Array.isArray(bypass[key]) || bypass[key].length !== 0)) {
    reject("main must explicitly expose empty user, team and app pull-request review bypass lists.");
  }
  if (protection.enforce_admins?.enabled !== true) {
    reject("main branch protections must also be enforced for administrators.");
  }
  if (!explicitlyDisabled(protection.allow_force_pushes)) {
    reject("Force pushes must be explicitly disabled on main.");
  }
  if (!explicitlyDisabled(protection.allow_deletions)) {
    reject("Deletion of main must be explicitly disabled.");
  }
  if (protection.required_conversation_resolution?.enabled !== true) {
    reject("main must require all pull-request review conversations to be resolved.");
  }
  const checks = protection.required_status_checks || {};
  if (checks.strict !== true) {
    reject("main must require strict up-to-date status checks.");
  }
  const configured = new Set([
    ...(Array.isArray(checks.contexts) ? checks.contexts : []),
    ...(Array.isArray(checks.checks)
      ? checks.checks.map(item => item?.context).filter(Boolean)
      : []),
  ]);
  const missing = REQUIRED_QUALIFICATION_CHECKS.filter(name => !configured.has(name));
  if (missing.length) {
    reject("main is missing required Foxy qualification checks: " + missing.join(", "));
  }
  return {
    verified: true,
    branch: "main",
    requiredApprovals: reviews.required_approving_review_count,
    dismissStaleReviews: true,
    latestPushApproval: true,
    enforceAdmins: true,
    forcePushesDisabled: true,
    deletionDisabled: true,
    conversationResolution: true,
    strictQualificationChecks: [...REQUIRED_QUALIFICATION_CHECKS],
  };
}

/**
 * GitHub's List deployment branch policies response exposes the pattern name
 * but not the policy's branch-vs-tag type. We verify the exact one-pattern
 * shape through the API and require a separate owner attestation that it was
 * created with type="tag". Never pretend the API response proves this field.
 */
export function verifyReleaseEnvironment(environment, policyResponse, ownerConfirmedTagOnly) {
  if (!environment || environment.name !== "foxy-github-release") {
    reject("The foxy-github-release environment is missing or has an unexpected name.");
  }
  const rules = Array.isArray(environment.protection_rules) ? environment.protection_rules : [];
  const reviewers = rules.find(rule => rule?.type === "required_reviewers");
  if (!Array.isArray(reviewers?.reviewers) || reviewers.reviewers.length < 1
    || reviewers.prevent_self_review !== true) {
    reject("foxy-github-release must require an independent reviewer and prevent self-review.");
  }
  const deployment = environment.deployment_branch_policy || {};
  if (deployment.custom_branch_policies !== true || deployment.protected_branches !== false) {
    reject("foxy-github-release must use explicit custom deployment policies only.");
  }
  const policies = Array.isArray(policyResponse?.branch_policies) ? policyResponse.branch_policies : [];
  if (policies.length !== 1 || policies[0]?.name !== "foxy-v*") {
    reject("foxy-github-release must allow exactly one deployment policy named foxy-v*.");
  }
  if (ownerConfirmedTagOnly !== true) {
    reject("The owner must verify that the foxy-v* environment policy was created as type=tag; GitHub's read response omits the type.");
  }
  return {
    verified: true,
    environment: environment.name,
    requiredReviewers: reviewers.reviewers.length,
    preventSelfReview: true,
    deploymentPolicy: { name: "foxy-v*", type: "tag", typeVerification: "owner-attested" },
  };
}

export function verifyImmutableBetaTagRuleset(ruleset, ownerConfirmedNoBypass) {
  if (!ruleset || ruleset.name !== "Foxy immutable beta tags"
    || ruleset.target !== "tag"
    || !["active", "enabled"].includes(ruleset.enforcement)) {
    reject("The active Foxy immutable beta tag ruleset is missing or invalid.");
  }
  const include = ruleset.conditions?.ref_name?.include;
  const exclude = ruleset.conditions?.ref_name?.exclude || [];
  const types = (Array.isArray(ruleset.rules) ? ruleset.rules : []).map(rule => rule?.type);
  if (!Array.isArray(include) || include.length !== 1
    || include[0] !== "refs/tags/foxy-v*" || exclude.length !== 0) {
    reject("The tag ruleset must target only refs/tags/foxy-v* with no exclusions.");
  }
  if (!types.includes("deletion") || !types.includes("non_fast_forward")) {
    reject("The tag ruleset must block deletion and non-fast-forward updates.");
  }
  if (ruleset.bypass_actors !== undefined
    && (!Array.isArray(ruleset.bypass_actors) || ruleset.bypass_actors.length !== 0)) {
    reject("The tag ruleset exposes one or more bypass actors.");
  }
  if (ownerConfirmedNoBypass !== true) {
    reject("The owner must attest that the ruleset has no bypass actors; GitHub omits this field from read-only responses.");
  }
  return {
    verified: true,
    ruleset: ruleset.name,
    scope: "refs/tags/foxy-v*",
    deletionBlocked: true,
    nonFastForwardBlocked: true,
    bypassActors: 0,
  };
}

export { REQUIRED_QUALIFICATION_CHECKS };


/**
 * Ensures the immutable release tag is the merge commit of the expected PR,
 * and that the PR's latest review from at least one non-author human is an
 * approval bound to the exact final PR head. reviewPages is the --slurp output
 * from gh api --paginate and therefore an array of review arrays.
 */
export function verifyMergedPullRequestReview(pr, reviewPages, releaseSha, expectedPackageContentSha256, expectedPrNumber) {
  if (!Number.isSafeInteger(expectedPrNumber) || expectedPrNumber < 1 || !pr || pr.number !== expectedPrNumber || pr.state !== "closed" || pr.merged !== true
    || pr.base?.ref !== "main" || !pr.head?.sha || !pr.merge_commit_sha
    || pr.merge_commit_sha !== releaseSha) {
    reject("The release tag must point to the merge commit of the expected merged PR targeting main.");
  }
  if (!Array.isArray(reviewPages)) {
    reject("The PR review history must be fetched with pagination.");
  }
  const reviews = reviewPages.flat(Infinity);
  const latestByReviewer = new Map();
  for (const review of reviews) {
    const login = review?.user?.login;
    const submittedAt = Date.parse(review?.submitted_at || "");
    if (typeof login !== "string" || !login || !Number.isFinite(submittedAt)
      || !["APPROVED", "CHANGES_REQUESTED", "COMMENTED", "DISMISSED"].includes(review?.state)) {
      reject("The paginated PR review response contains an incomplete review record.");
    }
    const previous = latestByReviewer.get(login);
    if (!previous || submittedAt >= previous.submittedAt) {
      latestByReviewer.set(login, { review, submittedAt });
    }
  }
  if (!/^[a-f0-9]{64}$/.test(expectedPackageContentSha256 || "")) {
    reject("The release source must provide the reviewed 33-file package-content SHA-256.");
  }
  const trustedAssociations = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
  const trustedPermissions = new Set(["admin", "maintain", "write"]);
  const independentApprovals = [...latestByReviewer.values()].filter(({ review }) => {
    if (review.state !== "APPROVED" || review.commit_id !== pr.head.sha
      || review.user?.type !== "User" || review.user.login === pr.user?.login
      || !trustedAssociations.has(review.author_association)
      || !trustedPermissions.has(review.repository_permission)) return false;
    const body = typeof review.body === "string" ? review.body : "";
    const requiredReviewEvidence = [
      "Foxy independent security review",
      "Reviewed head SHA: " + pr.head.sha,
      "Package manifest SHA-256: " + expectedPackageContentSha256,
      "Scope inspected:",
      "Tests executed:",
      "Findings:",
      "Critical/High disposition: none-open",
      "Residual risks:",
      "Verdict: APPROVE",
    ];
    return requiredReviewEvidence.every(marker => body.includes(marker));
  });
  if (independentApprovals.length < 1) {
    reject("The release PR needs a latest APPROVED review from a non-author human, tied to its final head SHA.");
  }
  return {
    verified: true,
    pullRequest: pr.number,
    releaseMergeCommit: releaseSha,
    reviewedHeadSha: pr.head.sha,
    independentHumanApprovals: independentApprovals.length,
    reviewerLogins: independentApprovals.map(({ review }) => review.user.login).sort(),
  };
}


/**
 * Verifies the recomputed, independently adjudicated external accuracy score
 * against the exact scanner executable and frozen dataset shipped with the
 * release. The score itself is produced by score-agentshield-external.mjs,
 * which re-verifies the Ed25519 reviewer attestations from the evidence files.
 */
export function verifyExternalAccuracyReleaseEvidence(score, expectedScannerBinarySha256, expectedDatasetManifestSha256, expectedScannerRevision) {
  if (!score || score.schemaVersion !== 1
    || score.benchmarkType !== "independently_adjudicated_external_project_accuracy"
    || score.releaseEvidenceReadyForHumanDecision !== true
    || !Array.isArray(score.blockers) || score.blockers.length !== 0) {
    reject("External scanner accuracy evidence is incomplete or has unresolved adjudication blockers.");
  }
  if (!/^[a-f0-9]{40}$/.test(score.scannerRevision || "")
    || !/^[a-f0-9]{64}$/.test(score.sourceReportSha256 || "")
    || !/^[a-f0-9]{64}$/.test(score.adjudicationPayloadSha256 || "")) {
    reject("External accuracy evidence is not bound to valid source, report and signed adjudication hashes.");
  }
  if (score.scannerBinarySha256 !== expectedScannerBinarySha256
    || !/^[a-f0-9]{64}$/.test(expectedScannerBinarySha256 || "")) {
    reject("The adjudicated benchmark scanner binary does not match the scanner shipped in the release archive.");
  }
  if (!/^[a-f0-9]{40}$/.test(expectedScannerRevision || "")
    || score.scannerRevision !== expectedScannerRevision) {
    reject("The signed external benchmark must have scanned the exact PR head approved by the independent reviewer.");
  }
  if (score.datasetManifestSha256 !== expectedDatasetManifestSha256
    || !/^[a-f0-9]{64}$/.test(expectedDatasetManifestSha256 || "")) {
    reject("The adjudicated benchmark dataset does not match the frozen release dataset manifest.");
  }
  const reviewerIds = score.reviewerIdentityVerification?.verifiedReviewerIds;
  if (!Array.isArray(reviewerIds) || reviewerIds.length < 2
    || reviewerIds.some(id => typeof id !== "string" || !id.trim())
    || new Set(reviewerIds.map(id => id.normalize("NFKC").trim().toLowerCase())).size < 2) {
    reject("At least two independently trusted Ed25519 reviewer identities must be verified.");
  }
  if (!Number.isSafeInteger(score.verifiedPositiveCases) || score.verifiedPositiveCases < 30
    || !Number.isSafeInteger(score.negativeControls?.reviewed) || score.negativeControls.reviewed < 30) {
    reject("External accuracy evidence requires at least 30 independently verified positive cases and 30 negative controls.");
  }
  if (!score.totals || !Number.isSafeInteger(score.totals.tp) || !Number.isSafeInteger(score.totals.fp)
    || !Number.isSafeInteger(score.totals.fn) || !Number.isSafeInteger(score.totals.uncertain)
    || score.totals.uncertain !== 0 || score.totals.tp + score.totals.fn < score.verifiedPositiveCases) {
    reject("External accuracy TP/FP/FN totals are incomplete or contain unresolved uncertain alerts.");
  }
  if (!Number.isFinite(score.criticalHighPrecision) || score.criticalHighPrecision < 0.9
    || !Number.isFinite(score.precision) || !Number.isFinite(score.recall)
    || !Number.isFinite(score.negativeControls.specificity)) {
    reject("Critical/High precision must meet 90%, and precision, recall and negative-control specificity must be measurable.");
  }
  if (!score.metrics || score.metrics.scanFailureRate !== 0
    || score.metrics.coverage?.projectStatuses?.failed !== 0
    || !Object.keys(score.perRule || {}).length
    || !Object.keys(score.perSeverity || {}).length
    || !Object.keys(score.perRuleSeverity || {}).length) {
    reject("External accuracy evidence has scan failures or incomplete per-rule/per-severity metrics.");
  }
  return {
    verified: true,
    scannerRevision: score.scannerRevision,
    scannerBinarySha256: score.scannerBinarySha256,
    datasetManifestSha256: score.datasetManifestSha256,
    sourceReportSha256: score.sourceReportSha256,
    adjudicationPayloadSha256: score.adjudicationPayloadSha256,
    verifiedReviewers: reviewerIds.length,
    verifiedPositiveCases: score.verifiedPositiveCases,
    negativeControls: score.negativeControls.reviewed,
    criticalHighPrecision: score.criticalHighPrecision,
    precision: score.precision,
    recall: score.recall,
    scanFailureRate: score.metrics.scanFailureRate,
  };
}
