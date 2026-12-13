import assert from "node:assert/strict";
import test from "node:test";

// The screen modules touch document at import time; the existing JS suite stubs
// the same surface before importing.
globalThis.document = { addEventListener() {}, querySelector: () => null, documentElement: { dataset: {} } };
const { headerRequestControl } = await import("../../frontend/shared/ws/guidance.js");
const { examine } = await import("../../frontend/shared/ws/screens/investigation-exam.js");
const { requests } = await import("../../frontend/shared/ws/screens/investigation-record.js");

const count = (html, needle) => html.split(needle).length - 1;

const finding = {
  finding_id: "f1",
  rule_id: "HAZARD_INSURANCE",
  status: "FAIL",
  blocking: true,
  amount_minor: 61500,
  applicability: { reason: "Binder missing" },
  intermediates: { lines: [] },
};

const data = (workflow) => ({
  loan: { loan_id: "loan-1", version: 2, latest_evaluation_id: "ev-1", workflow },
  tasks: [],
  findings: [finding],
  evaluation: { loan_version: 2, result_hash: "h", inputs_hash: "i" },
  amounts: {},
  blocking: [finding],
  proposals: [],
  audit: [],
});

const actions = {
  request: true, prepare: false, ready: false, decide: false,
  pending: false, reconcile: false, actionable: true,
};

test("header predicate follows the action the header actually resolves", () => {
  const mine = { next_action_for_role: "REQUEST_EVIDENCE", actionable_by_me: true };
  assert.equal(headerRequestControl(mine), true);

  // next_action wins over next_action_for_role in nextActionView, so the header
  // shows a different control and must not suppress the panel's own request.
  const overridden = { next_action: "RUN_EVALUATION", next_action_for_role: "REQUEST_EVIDENCE", actionable_by_me: true };
  assert.equal(headerRequestControl(overridden), false);

  // An action assigned to another account is not a control the header offers.
  const notMine = { next_action_for_role: "REQUEST_EVIDENCE", actionable_by_me: false };
  assert.equal(headerRequestControl(notMine), false);
});

test("a case exposes at most one Request evidence control across header and requests tab", () => {
  const mine = { next_action_for_role: "REQUEST_EVIDENCE", actionable_by_me: true };
  const headerOffers = headerRequestControl(mine);
  assert.equal(headerOffers, true);
  // The header supplies it, so the requests tab must not render a duplicate.
  assert.equal(count(requests(data(mine), actions), 'data-action="request"'), 0);
});

test("the requests tab keeps the control when the header does not offer one", () => {
  const overridden = { next_action: "RUN_EVALUATION", next_action_for_role: "REQUEST_EVIDENCE", actionable_by_me: true };
  assert.equal(headerRequestControl(overridden), false);
  assert.equal(count(requests(data(overridden), actions), 'data-action="request"'), 1);
});

test("the finding panel does not add a second request control", () => {
  const mine = { next_action_for_role: "REQUEST_EVIDENCE", actionable_by_me: true };
  assert.equal(count(examine(data(mine), null, actions), 'data-action="request"'), 0);
});
