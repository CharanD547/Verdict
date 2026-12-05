// Functional checks of the fixture adapter (no browser, no backend).
import { createAdapter, FIXTURE_FLAGS } from "./fixtures.js";

const adapter = createAdapter();
const results = [];
const check = (name, condition) => { results.push({ name, pass: Boolean(condition) }); };

const loan = await adapter.getLoan("loan_0142");
check("loan 0142 at v3", loan.version === 3);
check("release never allowed", loan.release_allowed === false);

const page = await adapter.listLoans({ q: "okafor", pageSize: 2 });
check("literal search finds one", page.total === 1);
const emptyPage = await adapter.listLoans({ q: "zzz", pageSize: 2 });
check("empty state", emptyPage.total === 0 && emptyPage.data.length === 0);

let conflict = null;
FIXTURE_FLAGS.concurrent = true;
try {
  await adapter.createProposal("loan_0142", { expected_version: 3, summary: "test" });
} catch (error) { conflict = error; }
check("concurrent update returns 409", conflict?.status === 409 && conflict.current_version === 4);
check("conflict advanced the version", (await adapter.getLoan("loan_0142")).version === 4);

const after = await adapter.getLoan("loan_0142");
const proposal = await adapter.createProposal("loan_0142", { expected_version: after.version, summary: "restore cure" });
check("proposal held against current version", proposal.status === "HELD" && proposal.basis_version === after.version);

let selfApproval = null;
try {
  await adapter.decideProposal(proposal.id, { decision: "approve", actor: proposal.created_by });
} catch (error) { selfApproval = error; }
check("proposer cannot approve", selfApproval?.status === 403);

const approved = await adapter.decideProposal(proposal.id, { decision: "approve", actor: "approver-person" });
check("second person approves", approved.status === "APPROVED");
const ready = await adapter.getLoan("loan_0142");
check("readiness moves to external review", ready.readiness === "READY_FOR_EXTERNAL_REVIEW");
check("approval never releases", ready.release_allowed === false);

const verified = await adapter.verifyAudit("loan_0142");
check("audit verifies", verified.verified === true && verified.entries > 5);

let uploadError = null;
try { await adapter.uploadClosingDisclosure("loan_0203"); } catch (error) { uploadError = error; }
check("unreadable CD fails with 422", uploadError?.status === 422 && uploadError.code === "ARTIFACT_PARSE_FAILED");
check("failed upload did not change the version", (await adapter.getLoan("loan_0203")).version === 2);

const draft = await adapter.getLoan("loan_0211");
let guard = null;
try { await adapter.uploadClosingDisclosure("loan_0211"); } catch (error) { guard = error; }
check("CD refused without a Loan Estimate", guard?.status === 422 && draft.le === null);

const created = await adapter.createLoan({ external_ref: "SYN-2026-0999", borrower: "Synthetic Test", amount: 250000 });
check("loan creation", created.readiness === "INCOMPLETE" && created.version === 1);
let duplicate = null;
try { await adapter.createLoan({ external_ref: "SYN-2026-0999", borrower: "Again", amount: 1 }); } catch (error) { duplicate = error; }
check("duplicate reference rejected", duplicate?.status === 409);

const run = await adapter.startAgentRun("loan_0142");
check("unknown agent outcome", run.status === "INVOCATION_OUTCOME_UNKNOWN");
const resolved = await adapter.getAgentRun("loan_0142", run.id);
check("run reconciles to a receipt", resolved.status === "completed" && Boolean(resolved.receipt));

FIXTURE_FLAGS.expired = true;
let expired = null;
try { await adapter.getDashboard(); } catch (error) { expired = error; }
check("expired session answers 401", expired?.status === 401);
FIXTURE_FLAGS.expired = false;

const failed = results.filter((result) => !result.pass);
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed }, null, 2));
process.exit(failed.length ? 1 : 0);
