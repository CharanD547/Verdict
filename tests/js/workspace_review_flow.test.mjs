// End-to-end derived-state, transition, error-guidance, and structural regression tests
// for the mortgage workspace case-review and correction workflow.
//
// Run: node --test tests/js/workspace_review_flow.test.mjs

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  classifyFinding,
  explainFeeDiscrepancies,
  deriveReviewWorkflowSteps,
  formatErrorGuidance,
} from "../../frontend/workspace/js/views/ledger-model.js";

const ROOT = new URL("../../", import.meta.url);
const readText = (rel) => readFile(new URL(rel, ROOT), "utf8");

test("classifyFinding distinguishes active blocking failures from cured non-blocking historical facts", () => {
  assert.deepEqual(classifyFinding({ status: "FAIL", blocking: true }), {
    kind: "blocking", tone: "block", badge: "Blocking", cured: false,
  });
  assert.deepEqual(classifyFinding({ rule_id: "TRID_ZERO", status: "FAIL", blocking: false }), {
    kind: "cured", tone: "info", badge: "Cured · non-blocking", cured: true,
  });
  assert.deepEqual(classifyFinding({ rule_id: "DTI_SENSITIVITY", status: "FAIL", blocking: false }), {
    kind: "advisory", tone: "warn", badge: "Review needed", cured: false,
  });
  assert.deepEqual(classifyFinding({ status: "PASS", blocking: false }), {
    kind: "pass", tone: "ok", badge: null, cured: false,
  });
  assert.deepEqual(classifyFinding({ status: "NOT_APPLICABLE", blocking: false }), {
    kind: "na", tone: "muted", badge: null, cured: false,
  });
  assert.deepEqual(classifyFinding({ status: "UNKNOWN", blocking: false }), {
    kind: "advisory", tone: "warn", badge: "Non-blocking", cured: false,
  });
});

test("explainFeeDiscrepancies handles missing data, Scenario A held cure, and v3 cured state in integer minor units", () => {
  // Missing evaluation and CD: never coerce missing amounts to $0
  const emptyLoan = { version: 1, snapshot: { disclosures: { le: { fees: [] } } }, blocking_reasons: [] };
  const noEval = explainFeeDiscrepancies(emptyLoan, null);
  assert.equal(noEval.hasEvaluation, false);
  assert.equal(noEval.hasCd, false);
  assert.equal(noEval.requiredCureMinor, null);
  assert.equal(noEval.shortfallMinor, null);
  assert.equal(noEval.fcUnderstatementMinor, null);
  assert.equal(noEval.cureSatisfied, false);

  // Scenario A v2: $495 zero-tolerance + $120 ten-percent excess = $615 cure; separate $495 FC understatement
  const loanV2 = {
    version: 2,
    snapshot: {
      cure_credit_minor: 0,
      disclosures: {
        le: { fees: [{ fee_key: "origination_fee", amount_minor: 100000 }, { fee_key: "title_fee", amount_minor: 200000 }] },
        cd: { fees: [{ fee_key: "origination_fee", amount_minor: 149500 }, { fee_key: "title_fee", amount_minor: 232000 }] },
      },
    },
    blocking_reasons: [{ rule_id: "TRID_ZERO" }, { rule_id: "TRID_TEN" }, { rule_id: "TRID_CURE" }, { rule_id: "FINANCE_CHARGE" }],
  };
  const evalV2 = {
    evaluation_id: "eval-2",
    status: "HELD",
    amounts: { trid_cure_minor: 61500, trid_cure_shortfall_minor: 61500, finance_charge_understatement_minor: 49500 },
    findings: [
      { rule_id: "TRID_ZERO", status: "FAIL", blocking: true, amount_minor: 49500 },
      { rule_id: "TRID_TEN", status: "FAIL", blocking: true, amount_minor: 12000 },
      { rule_id: "TRID_CURE", status: "FAIL", blocking: true, intermediates: { zero_tolerance_minor: 49500, ten_percent_excess_minor: 12000, shortfall_minor: 61500 } },
      { rule_id: "FINANCE_CHARGE", status: "FAIL", blocking: true, amount_minor: 49500 },
    ],
  };
  const d2 = explainFeeDiscrepancies(loanV2, evalV2);
  assert.equal(d2.increasedCount, 2);
  assert.equal(d2.zeroToleranceMinor, 49500);
  assert.equal(d2.tenPercentExcessMinor, 12000);
  assert.equal(d2.requiredCureMinor, 61500);
  assert.equal(d2.committedCureMinor, 0);
  assert.equal(d2.shortfallMinor, 61500);
  assert.equal(d2.fcUnderstatementMinor, 49500);
  assert.equal(d2.fcBlocking, true);
  assert.equal(d2.cureSatisfied, false);

  // Scenario A v3: cured ($615 committed, $0 shortfall, TRID_ZERO & TRID_TEN remain FAIL but non-blocking)
  const loanV3 = { ...loanV2, version: 3, snapshot: { ...loanV2.snapshot, cure_credit_minor: 61500 }, blocking_reasons: [] };
  const evalV3 = {
    evaluation_id: "eval-3",
    status: "REVIEW_READY",
    amounts: { trid_cure_minor: 61500, trid_cure_shortfall_minor: 0, finance_charge_understatement_minor: 0 },
    findings: [
      { rule_id: "TRID_ZERO", status: "FAIL", blocking: false, amount_minor: 49500 },
      { rule_id: "TRID_TEN", status: "FAIL", blocking: false, amount_minor: 12000 },
      { rule_id: "TRID_CURE", status: "PASS", blocking: false, intermediates: { zero_tolerance_minor: 49500, ten_percent_excess_minor: 12000, shortfall_minor: 0 } },
      { rule_id: "FINANCE_CHARGE", status: "PASS", blocking: false, amount_minor: 0 },
      { rule_id: "DTI_SENSITIVITY", status: "FAIL", blocking: false },
    ],
  };
  const d3 = explainFeeDiscrepancies(loanV3, evalV3);
  assert.equal(d3.cureSatisfied, true);
  assert.equal(d3.shortfallMinor, 0);
  assert.equal(d3.curedCount, 2);
  assert.equal(d3.fcBlocking, false);
});

test("deriveReviewWorkflowSteps tracks the full case-review lifecycle and permanent no-funding invariant", () => {
  // 1. Initial collecting loan waiting for CD
  const s1 = deriveReviewWorkflowSteps(
    { loan_id: "loan-demo-001", version: 1, readiness: "COLLECTING", readiness_reason: "DISCLOSURE_HOLD", snapshot: { disclosures: {} }, blocking_reasons: [{ code: "DISCLOSURE_HOLD" }], allowed_actions: ["UPLOAD_ARTIFACT"] },
    { proposals: [], artifacts: [], tasks: [] },
  );
  assert.equal(s1[0].state, "blocked");
  assert.equal(s1[4].state, "locked");

  // 2. CD applied, evaluated, held, correction can be proposed
  const s2 = deriveReviewWorkflowSteps(
    { loan_id: "loan-demo-001", version: 2, readiness: "HELD", latest_evaluation_id: "eval-2", snapshot: { disclosures: { cd: { fees: [] } } }, blocking_reasons: [{ rule_id: "TRID_CURE" }], allowed_actions: ["PROPOSE_CORRECTION"] },
    { proposals: [], artifacts: [{ artifact_id: "art-1", state: "APPLIED" }], tasks: [] },
  );
  assert.equal(s2[0].state, "done");
  assert.equal(s2[1].state, "blocked");
  assert.equal(s2[2].state, "active");
  assert.equal(s2[3].state, "pending");

  // 3. Pending proposal awaiting independent approver
  const s3 = deriveReviewWorkflowSteps(
    { loan_id: "loan-demo-001", version: 2, readiness: "HELD", latest_evaluation_id: "eval-2", snapshot: { disclosures: { cd: { fees: [] } } }, blocking_reasons: [{ rule_id: "TRID_CURE" }], allowed_actions: [] },
    { proposals: [{ proposal_id: "p-1", status: "PENDING_REVIEW" }], artifacts: [{ artifact_id: "art-1", state: "APPLIED" }], tasks: [] },
  );
  assert.equal(s3[2].state, "done");
  assert.equal(s3[3].state, "active");
  assert.equal(s3[3].href, "#/approvals");

  // 4. Final READY_FOR_EXTERNAL_REVIEW keeps funding explicitly unavailable
  const s4 = deriveReviewWorkflowSteps(
    { loan_id: "loan-demo-001", version: 4, readiness: "READY_FOR_EXTERNAL_REVIEW", latest_evaluation_id: "eval-3", snapshot: { disclosures: { cd: { fees: [] } } }, blocking_reasons: [], allowed_actions: [] },
    { proposals: [{ proposal_id: "p-1", status: "APPROVED" }, { proposal_id: "p-2", status: "APPROVED" }], artifacts: [{ artifact_id: "art-1", state: "APPLIED" }], tasks: [] },
  );
  assert.equal(s4[4].state, "done");
  assert.match(s4[4].detail, /funding never available/i);

  // 5. Stale proposal with no active proposal action surfaces blocked proposal step
  const s5 = deriveReviewWorkflowSteps(
    { loan_id: "loan-demo-001", version: 3, readiness: "HELD", latest_evaluation_id: "eval-2", snapshot: { disclosures: { cd: { fees: [] } } }, blocking_reasons: [{ rule_id: "TRID_CURE" }], allowed_actions: [] },
    { proposals: [{ proposal_id: "p-old", status: "STALE" }], artifacts: [{ artifact_id: "art-1", state: "APPLIED" }], tasks: [] },
  );
  assert.equal(s5[2].state, "blocked");
});

test("formatErrorGuidance covers network, permission-denied, session-ended, conflict/stale, and 429 rate-limit states", () => {
  const net = formatErrorGuidance({ kind: "network" });
  assert.equal(net.variant, "disconnected");
  assert.equal(net.retryLabel, "Retry");

  const denied = formatErrorGuidance({ kind: "not_found" });
  assert.equal(denied.variant, "denied");
  assert.equal(denied.title, "Not available to this identity");
  assert.equal(denied.retryLabel, null);

  const expired = formatErrorGuidance({ kind: "unauthenticated" });
  assert.equal(expired.showStartSession, true);

  const stale = formatErrorGuidance({ kind: "conflict", code: "STALE_VERSION" });
  assert.equal(stale.variant, "conflict");
  assert.equal(stale.retryLabel, "Reload latest state");
  assert.match(stale.message, /newer version/i);

  const propStale = formatErrorGuidance({ kind: "conflict", code: "PROPOSAL_STALE" });
  assert.match(propStale.message, /stale/i);

  const rl = formatErrorGuidance({ kind: "rate_limited", code: "RATE_LIMITED", details: { limit: 60, window_seconds: 60 } });
  assert.equal(rl.variant, "ratelimit");
  assert.match(rl.hint, /60 requests per 60s window/);
  assert.match(rl.hint, /No committed data was altered/);
});

test("workspace review-flow views preserve security, retryability, bidirectional navigation, and no-funding invariants", async () => {
  const files = [
    "frontend/workspace/js/app.js",
    "frontend/workspace/js/states.js",
    "frontend/workspace/js/views/loan.js",
    "frontend/workspace/js/views/portfolio.js",
    "frontend/workspace/js/views/case/overview.js",
    "frontend/workspace/js/views/case/compliance.js",
    "frontend/workspace/js/views/case/evidence.js",
    "frontend/workspace/js/views/case/proposals.js",
    "frontend/workspace/js/views/case/tasks.js",
    "frontend/workspace/js/views/auditpanel.js",
    "frontend/workspace/js/views/audit.js",
    "frontend/workspace/js/views/ledger.js",
  ];
  const texts = Object.fromEntries(await Promise.all(files.map(async (f) => [f, await readText(f)])));

  // Zero innerHTML across all workspace review-flow modules
  for (const [f, src] of Object.entries(texts)) {
    assert.equal(/\binnerHTML\b/.test(src), false, `${f} must never use innerHTML`);
  }

  // Immediate online/offline reconnect listeners + retry button in netbanner
  assert.match(texts["frontend/workspace/js/app.js"], /addEventListener\("offline"/);
  assert.match(texts["frontend/workspace/js/app.js"], /addEventListener\("online"/);
  assert.match(texts["frontend/workspace/js/app.js"], /Retry connection/);

  // Retry callbacks wired into errorState calls across case views
  for (const f of [
    "frontend/workspace/js/views/case/compliance.js",
    "frontend/workspace/js/views/case/proposals.js",
    "frontend/workspace/js/views/case/tasks.js",
    "frontend/workspace/js/views/case/evidence.js",
    "frontend/workspace/js/views/audit.js",
  ]) {
    assert.equal(/errorState\(err\)/.test(texts[f]), false, `${f} should pass a retry callback to errorState`);
  }

  // overview.js uses buildFeeComparisonRows (no fake-zero coercion) and reviewStepper
  assert.match(texts["frontend/workspace/js/views/case/overview.js"], /buildFeeComparisonRows/);
  assert.match(texts["frontend/workspace/js/views/case/overview.js"], /reviewStepper/);

  // Bidirectional case <-> Calibrated Ledger navigation
  assert.match(texts["frontend/workspace/js/views/loan.js"], /#\/ledger\//);
  assert.match(texts["frontend/workspace/js/views/portfolio.js"], /#\/ledger\//);
  assert.match(texts["frontend/workspace/js/views/audit.js"], /#\/ledger\//);
  assert.match(texts["frontend/workspace/js/views/ledger.js"], /#\/loans\//);

  // Audit panel filter reset and keyboard focus on inspected event detail
  assert.match(texts["frontend/workspace/js/views/auditpanel.js"], /Reset filters/);
  assert.match(texts["frontend/workspace/js/views/auditpanel.js"], /heading\.focus/);
});
