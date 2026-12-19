// Pure server-state derivation helpers for the Calibrated Ledger, case review workflow,
// fee discrepancy explanation, error guidance, and independent approval UX.
// No DOM side effects; integer minor-unit arithmetic only; server authorization stays authoritative.

import { who } from "../dom.js";

/**
 * Derive whether the current identity can independently decide a proposal.
 * Mirrors server-side checks (role, status, segregation of duties, version freshness, server can_decide).
 */
export function evaluateDecisionEligibility(proposal, me, currentVersion) {
  const isFresh = proposal?.is_fresh ?? (currentVersion === undefined || currentVersion === proposal?.expected_version);
  const proposer = who(proposal?.created_by);
  const viewer = who(me?.principal_id);
  const isProposer = Boolean(proposer && viewer && proposer === viewer);
  const isPending = proposal?.status === "PENDING_REVIEW";
  const isAgentCreated = /^agent-/.test(proposer);
  const hasDecideAction = Boolean(me?.actions?.includes("proposal.decide"));
  const serverAllows = proposal?.can_decide !== false;
  const canDecide = hasDecideAction && isPending && !isProposer && isFresh && serverAllows;

  let reason = null;
  if (isPending && hasDecideAction) {
    if (isProposer) {
      reason = "You created this proposal. Segregation of duties requires a different approver.";
    } else if (!isFresh) {
      reason = `The loan moved past version ${proposal.expected_version}. This proposal is stale and cannot be approved.`;
    } else if (!serverAllows) {
      reason = "The server marked this proposal unavailable for decision by this identity.";
    }
  } else if (isPending) {
    reason = "Waiting for a separate human approver. Your role cannot decide proposals.";
  }

  return {
    isFresh,
    isProposer,
    isPending,
    isAgentCreated,
    hasDecideAction,
    canDecide,
    reason,
    proposer,
    viewer,
  };
}

/**
 * Classify a server arbiter finding so cured non-blocking historical facts (e.g., TRID_ZERO after cure)
 * are clearly distinguished from active blocking failures.
 */
export function classifyFinding(finding) {
  const status = finding?.status || "UNKNOWN";
  const blocking = Boolean(finding?.blocking);
  if (blocking) {
    return { kind: "blocking", tone: "block", badge: "Blocking", cured: false };
  }
  if (status === "FAIL" && ["TRID_ZERO", "TRID_TEN"].includes(finding?.rule_id)) {
    return { kind: "cured", tone: "info", badge: "Cured · non-blocking", cured: true };
  }
  if (status === "FAIL") {
    return { kind: "advisory", tone: "warn", badge: "Review needed", cured: false };
  }
  if (status === "PASS") {
    return { kind: "pass", tone: "ok", badge: null, cured: false };
  }
  if (status === "NOT_APPLICABLE") {
    return { kind: "na", tone: "muted", badge: null, cured: false };
  }
  return { kind: "advisory", tone: "warn", badge: "Non-blocking", cured: false };
}

/**
 * Extract deterministic compliance figures from server loan + evaluation payloads.
 * Missing values stay null (never coerced to $0).
 */
export function deriveComplianceSummary(loan, evaluation) {
  const findings = Array.isArray(evaluation?.findings) ? evaluation.findings : [];
  const byRule = Object.fromEntries(findings.map((f) => [f.rule_id, f]));
  const trid = byRule.TRID_CURE || null;
  const tridInter = trid?.intermediates || {};
  const fc = byRule.FINANCE_CHARGE || null;
  const apr = evaluation?.apr || {};

  const tridCureMinor = evaluation?.amounts?.trid_cure_minor ?? null;
  const zeroToleranceMinor = tridInter.zero_tolerance_minor ?? byRule.TRID_ZERO?.amount_minor ?? null;
  const tenPercentExcessMinor = tridInter.ten_percent_excess_minor ?? byRule.TRID_TEN?.amount_minor ?? null;
  const shortfallMinor = evaluation?.amounts?.trid_cure_shortfall_minor ?? tridInter.shortfall_minor ?? null;
  const committedCureMinor = typeof loan?.snapshot?.cure_credit_minor === "number"
    ? Math.trunc(loan.snapshot.cure_credit_minor)
    : null;
  const fcUnderstatementMinor = evaluation?.amounts?.finance_charge_understatement_minor ?? null;

  return {
    hasEvaluation: Boolean(evaluation?.evaluation_id),
    evaluationId: evaluation?.evaluation_id || null,
    status: evaluation?.status || null,
    isCurrent: evaluation ? evaluation.is_current !== false : false,
    loanVersion: evaluation?.loan_version ?? null,
    rulePackId: evaluation?.rule_pack_id || null,
    engineVersion: evaluation?.engine_version || null,
    asOf: evaluation?.as_of || null,
    resultHash: evaluation?.result_hash || null,
    tridCureMinor,
    zeroToleranceMinor,
    tenPercentExcessMinor,
    shortfallMinor,
    committedCureMinor,
    fcUnderstatementMinor,
    fcStatus: fc?.status || null,
    apr: {
      originalPct: apr.original_pct ?? null,
      computedPct: apr.computed_pct ?? null,
      deltaPp: apr.delta_pp ?? null,
      regularCheck: apr.regular_check ?? null,
    },
    blockingCount: findings.length
      ? findings.filter((f) => f.blocking).length
      : (loan?.blocking_reasons?.length || 0),
    curedCount: findings.filter((f) => classifyFinding(f).cured).length,
    findings,
  };
}

/**
 * Pair Loan Estimate and Closing Disclosure fee lines by fee_key with exact integer minor-unit deltas.
 * Missing LE or CD amounts yield deltaMinor = null so unknown is never shown as $0.
 */
export function buildFeeComparisonRows(loan) {
  const disclosures = loan?.snapshot?.disclosures || {};
  const leList = Array.isArray(disclosures.le?.fees) ? disclosures.le.fees : [];
  const cdList = Array.isArray(disclosures.cd?.fees) ? disclosures.cd.fees : [];
  const leByKey = Object.fromEntries(leList.map((f) => [f.fee_key, f]));
  const cdByKey = Object.fromEntries(cdList.map((f) => [f.fee_key, f]));
  const keys = [...new Set([...Object.keys(leByKey), ...Object.keys(cdByKey)])];

  const rows = keys.map((key) => {
    const le = leByKey[key] || null;
    const cd = cdByKey[key] || null;
    const ref = cd || le;
    const leMinor = typeof le?.amount_minor === "number" ? Math.trunc(le.amount_minor) : null;
    const cdMinor = typeof cd?.amount_minor === "number" ? Math.trunc(cd.amount_minor) : null;
    const deltaMinor = leMinor !== null && cdMinor !== null ? cdMinor - leMinor : null;
    return {
      feeKey: key,
      label: ref?.label || key,
      section: ref?.section || "—",
      toleranceCategory: ref?.tolerance_category || "UNKNOWN",
      payer: ref?.payer || "—",
      leMinor,
      cdMinor,
      deltaMinor,
    };
  });

  return {
    hasLe: leList.length > 0,
    hasCd: Boolean(disclosures.cd),
    rows,
  };
}

/**
 * Build a server-derived fee discrepancy and cure attribution summary in exact integer minor units.
 * Never fabricates missing server figures or conflates finance-charge understatement with TRID cure.
 */
export function explainFeeDiscrepancies(loan, evaluation) {
  const summary = deriveComplianceSummary(loan, evaluation);
  const fees = buildFeeComparisonRows(loan);
  const increasedLines = fees.rows.filter((r) => typeof r.deltaMinor === "number" && r.deltaMinor > 0);
  const decreasedLines = fees.rows.filter((r) => typeof r.deltaMinor === "number" && r.deltaMinor < 0);
  const undisclosedOnLe = fees.rows.filter((r) => r.leMinor === null && r.cdMinor !== null);

  const cureSatisfied = summary.hasEvaluation
    && summary.tridCureMinor !== null
    && summary.shortfallMinor === 0
    && summary.tridCureMinor > 0;

  return {
    hasEvaluation: summary.hasEvaluation,
    hasCd: fees.hasCd,
    increasedCount: increasedLines.length,
    decreasedCount: decreasedLines.length,
    undisclosedOnLeCount: undisclosedOnLe.length,
    zeroToleranceMinor: summary.zeroToleranceMinor,
    tenPercentExcessMinor: summary.tenPercentExcessMinor,
    requiredCureMinor: summary.tridCureMinor,
    committedCureMinor: summary.committedCureMinor,
    shortfallMinor: summary.shortfallMinor,
    fcUnderstatementMinor: summary.fcUnderstatementMinor,
    fcBlocking: summary.fcStatus === "FAIL",
    cureSatisfied,
    curedCount: summary.curedCount,
  };
}

/**
 * Derive the 5-stage case review workflow strictly from server records.
 * Stage 5 (External review readiness) always keeps funding permanently unavailable.
 */
export function deriveReviewWorkflowSteps(loan, { evaluation = null, proposals = [], artifacts = [], tasks = [] } = {}) {
  const loanId = loan?.loan_id || "";
  const hasCd = Boolean(loan?.snapshot?.disclosures?.cd);
  const quarantined = artifacts.filter((a) => a.state === "QUARANTINED" || a.state === "RECEIVED").length;
  const openTasks = tasks.filter((t) => t.state === "CREATED" || t.state === "INVITED").length;
  const pendingProps = proposals.filter((p) => p.status === "PENDING_REVIEW");
  const approvedProps = proposals.filter((p) => p.status === "APPROVED");
  const staleProps = proposals.filter((p) => p.status === "STALE");
  const blockerCount = loan?.blocking_reasons?.length || 0;
  const hasEval = Boolean(loan?.latest_evaluation_id || evaluation?.evaluation_id);
  const readyFinal = loan?.readiness === "READY_FOR_EXTERNAL_REVIEW";
  const reviewReady = loan?.readiness === "REVIEW_READY" || readyFinal;

  const step1State = quarantined > 0 ? "active"
    : (!hasCd && loan?.readiness_reason === "DISCLOSURE_HOLD") ? "blocked"
      : openTasks > 0 ? "active"
        : (hasCd || artifacts.length > 0) ? "done" : "pending";
  const step1Detail = quarantined > 0 ? `Checking ${quarantined} new document(s)`
    : !hasCd && loan?.readiness_reason === "DISCLOSURE_HOLD" ? "Waiting for the closing disclosure"
      : openTasks > 0 ? `Waiting on ${openTasks} request(s) to title or insurer`
        : artifacts.length ? `${artifacts.length} document(s) received` : "Upload the closing disclosure";

  const step2State = !hasEval ? (hasCd ? "active" : "pending")
    : blockerCount > 0 ? "blocked" : "done";
  const step2Detail = !hasEval ? "Not run yet on the newest version"
    : blockerCount > 0 ? `${blockerCount} problem(s) found` : "All checks pass";

  const step3State = pendingProps.length > 0 ? "done"
    : (readyFinal || (reviewReady && approvedProps.length > 0)) ? "done"
      : (loan?.allowed_actions?.includes("PROPOSE_CORRECTION") || loan?.allowed_actions?.includes("PROPOSE_READY_FOR_EXTERNAL_REVIEW")) ? "active"
        : staleProps.length > 0 ? "blocked" : "pending";
  const step3Detail = pendingProps.length > 0 ? `${pendingProps.length} waiting for approval`
    : loan?.allowed_actions?.includes("PROPOSE_CORRECTION") ? "Verdict has a fix ready to propose"
      : loan?.allowed_actions?.includes("PROPOSE_READY_FOR_EXTERNAL_REVIEW") ? "Ready to ask for external review"
        : approvedProps.length > 0 ? `${approvedProps.length} approved` : "Nothing proposed yet";

  const step4State = pendingProps.length > 0 ? "active"
    : approvedProps.length > 0 ? "done" : "pending";
  const step4Detail = pendingProps.length > 0 ? "A different person must approve"
    : approvedProps.length > 0 ? `${approvedProps.length} approved and saved` : "Nothing to approve yet";

  const step5State = readyFinal ? "done" : reviewReady ? "active" : "locked";
  const step5Detail = readyFinal ? "Ready for external review · funding never available here"
    : reviewReady ? "Can be marked ready once an approver agrees"
      : "After the problems are fixed and approved";

  return [
    { id: "evidence", number: 1, label: "Documents", state: step1State, detail: step1Detail, href: loanId ? `#/loans/${loanId}/evidence` : null },
    { id: "compliance", number: 2, label: "Checks", state: step2State, detail: step2Detail, href: loanId ? `#/loans/${loanId}/compliance` : null },
    { id: "proposal", number: 3, label: "Fix proposed", state: step3State, detail: step3Detail, href: loanId ? `#/loans/${loanId}/proposals` : null },
    { id: "approval", number: 4, label: "Approved by someone else", state: step4State, detail: step4Detail, href: pendingProps.length ? "#/approvals" : (loanId ? `#/loans/${loanId}/proposals` : null) },
    { id: "readiness", number: 5, label: "Ready for review", state: step5State, detail: step5Detail, href: loanId ? `#/ledger/${loanId}` : null },
  ];
}

/**
 * Pure error-state classifier shared by states.js so conflict/stale-version, rate-limit (429),
 * validation (422), permission-denied, network, and session-expired states are explicit and consistent.
 */
export function formatErrorGuidance(err) {
  const kind = err?.kind || "server";
  const code = err?.code || "";
  const details = err?.details || {};

  if (kind === "network") {
    return {
      variant: "disconnected",
      title: "Disconnected",
      message: "The control plane API is not reachable. Nothing on this screen was changed. Check that the local server is running, then retry.",
      hint: null,
      retryLabel: "Retry",
      showStartSession: false,
    };
  }
  if (kind === "forbidden" || kind === "not_found" || err?.permissionDenied) {
    return {
      variant: "denied",
      title: "Not available to this identity",
      message: kind === "not_found"
        ? "This record does not exist or is outside the scope of the identity you are using. Scoped records are hidden rather than revealed."
        : "Your current role does not allow this request.",
      hint: "Contact an administrator to request access.",
      retryLabel: null,
      showStartSession: false,
    };
  }
  if (kind === "unauthenticated") {
    return {
      variant: "denied",
      title: "Session ended",
      message: "This sandbox session has expired or its credential was revoked. Start a new isolated session to continue.",
      hint: null,
      retryLabel: null,
      showStartSession: true,
    };
  }
  if (kind === "conflict") {
    const byCode = {
      STALE_VERSION: "The loan advanced to a newer version before this action ran. Reload the latest state before trying again.",
      PROPOSAL_STALE: "The loan changed after this proposal was created. This proposal is stale and cannot be approved.",
      PROPOSAL_EXPIRED: "This proposal passed its expiry window. Create a fresh proposal bound to the current version.",
      PROPOSAL_NOT_PENDING: "This proposal was already decided by another actor.",
      EVALUATION_STALE: "The loan version changed since the last evaluation. Re-evaluate the current version first.",
      IDEMPOTENCY_CONFLICT: "This idempotency key was already used with a different request payload.",
    };
    return {
      variant: "conflict",
      title: "State changed on the server",
      message: byCode[code] || err?.message || "A concurrent update changed this record. Reload the latest version before retrying.",
      hint: "Server version and intent checks prevent stale or duplicate commits.",
      retryLabel: "Reload latest state",
      showStartSession: false,
    };
  }
  if (kind === "rate_limited") {
    const limitNote = details.limit && details.window_seconds
      ? `Limit: ${details.limit} requests per ${details.window_seconds}s window.`
      : "Wait briefly before retrying.";
    return {
      variant: "ratelimit",
      title: "Rate limit reached",
      message: err?.message || "Too many requests were sent for this identity or session.",
      hint: `${limitNote} No committed data was altered.`,
      retryLabel: "Retry",
      showStartSession: false,
    };
  }
  if (kind === "invalid") {
    return {
      variant: "error",
      title: "Request not accepted",
      message: err?.message || "The server rejected the submitted fields.",
      hint: "Review the highlighted fields or reload the current loan state.",
      retryLabel: "Retry",
      showStartSession: false,
    };
  }
  return {
    variant: "error",
    title: "Something went wrong",
    message: err?.message || "Unexpected error.",
    hint: null,
    retryLabel: "Retry",
    showStartSession: false,
  };
}

/**
 * Curated copy for the dashboard's loan.read permission denial. Deliberately static: it never
 * carries the server message, error code, correlation id, or any loan data. Retrying cannot help
 * because the missing permission is the cause, so the next step is to contact an administrator.
 */
export function dashboardAccessDeniedGuidance() {
  return {
    variant: "denied",
    title: "Loan access is restricted",
    message: "Your current role does not have permission to view loans.",
    hint: "Contact an administrator to request access to loans.",
  };
}

function latestTaskState(tasks, kind) {
  const matching = (tasks || []).filter((t) => t.kind === kind);
  if (!matching.length) return { count: 0, state: "NOT_APPLICABLE", label: "Not requested", latest: null };
  const latest = matching[matching.length - 1];
  return { count: matching.length, state: latest.state || "UNKNOWN", label: null, latest };
}

/**
 * Derive closing-control party dependency status strictly from server records.
 * Funding is permanently NEVER_AVAILABLE (release_allowed=false).
 */
export function derivePartyDependencies(loan, tasks = [], proposals = [], runs = [], artifacts = []) {
  const loanId = loan?.loan_id || "";
  const title = latestTaskState(tasks, "TITLE_FEE_REVISION");
  const hazard = latestTaskState(tasks, "INSURANCE_BINDER");
  const pendingProposals = (proposals || []).filter((p) => p.status === "PENDING_REVIEW");
  const approvedProposals = (proposals || []).filter((p) => p.status === "APPROVED");
  const blockerCount = loan?.blocking_reasons?.length || 0;

  let arbiterState = loan?.readiness || "UNKNOWN";
  let arbiterLabel = null;
  if (!loan?.latest_evaluation_id) {
    arbiterState = "UNKNOWN";
    arbiterLabel = "Not evaluated";
  } else if (blockerCount > 0) {
    arbiterState = "HELD";
  }

  let humanState = "NOT_APPLICABLE";
  let humanLabel = "No proposals";
  if (pendingProposals.length > 0) {
    humanState = "PENDING_REVIEW";
    humanLabel = `${pendingProposals.length} pending`;
  } else if (approvedProposals.length > 0) {
    humanState = "APPROVED";
    humanLabel = `${approvedProposals.length} approved`;
  }

  return [
    {
      id: "lender",
      name: "Lender control plane",
      state: loan?.readiness || "UNKNOWN",
      label: null,
      role: "Closer · artifacts · proposals",
      detail: `v${loan?.version ?? "?"} · ${artifacts.length} artifact(s)`,
      href: loanId ? `#/loans/${loanId}/overview` : null,
    },
    {
      id: "title",
      name: "Title & Escrow",
      state: title.state,
      label: title.label,
      role: "Simulated title_peer · scoped tasks only",
      detail: title.count ? `${title.count} TITLE_FEE_REVISION task(s)` : "No active title fee task",
      href: loanId ? `#/loans/${loanId}/tasks` : null,
    },
    {
      id: "hazard",
      name: "Hazard Insurance",
      state: hazard.state,
      label: hazard.label,
      role: "Simulated insurance_peer · scoped tasks only",
      detail: hazard.count ? `${hazard.count} INSURANCE_BINDER task(s)` : "No active binder task",
      href: loanId ? `#/loans/${loanId}/tasks` : null,
    },
    {
      id: "arbiter",
      name: "Compliance Arbiter",
      state: arbiterState,
      label: arbiterLabel,
      role: "Deterministic server rules · no model",
      detail: blockerCount ? `${blockerCount} blocking reason(s)` : "0 blocking reasons",
      href: loanId ? `#/loans/${loanId}/compliance` : null,
    },
    {
      id: "human",
      name: "Human Authority",
      state: humanState,
      label: humanLabel,
      role: "Separate approver · proposal.decide",
      detail: `${proposals.length} proposal(s) · ${runs.length} agent run(s) · cannot self-approve`,
      href: loanId ? `#/loans/${loanId}/proposals` : null,
    },
    {
      id: "funding",
      name: "Funding & Release",
      state: "BLOCKED",
      label: "NEVER AVAILABLE",
      role: "Permanently disabled · release_allowed=false",
      detail: "Approval commits a new loan version only; no wire, payment, or disclosure delivery",
      href: null,
    },
  ];
}
