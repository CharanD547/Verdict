/* Server-reported permissions, expressed once. */

import { store } from "./state.js";

const role = () => store.me?.role || "";

const actions = () => store.me?.actions || [];

const can = (action) => actions().includes(action);

const canLoans = () => can("loan.read") || ["closer", "approver", "auditor"].includes(role());

const canTasks = () => can("task.read_assigned") || role() === "closer";

const canApprovals = () => role() === "approver" || can("proposal.decide");

const canAudit = () => can("audit.read") || ["closer", "approver", "auditor"].includes(role());

const canOrg = () => can("organization.manage") || role() === "org_admin";

const canCreateLoan = () => can("loan.create") || role() === "closer";

const canTaskSubmit = () => Boolean(store.me?.peer) || can("task.submit") || role() === "counterparty";

const primaryLoanAction = () => (canCreateLoan() ? `<a class="button button--primary" href="#/loans/new">New loan</a>` : `<a class="button" href="#/loans">All loans</a>`);

function destinations() {
  const items = [];
  if (canTaskSubmit() && !canLoans()) return [["task", "Evidence request"]];
  if (canLoans()) items.push(["overview", "Overview"], ["loans", "Loans"]);
  if (canTasks()) items.push(["tasks", "Tasks"]);
  if (canApprovals()) items.push(["approvals", "Approvals"]);
  if (canAudit()) items.push(["activity", "Activity"]);
  if (canOrg()) items.push(["settings", "Settings"]);
  if (!items.length) items.push(["settings", "Workspace"]);
  return items;
}

export { role, actions, can, canLoans, canTasks, canApprovals, canAudit, canOrg, canCreateLoan, canTaskSubmit, primaryLoanAction, destinations };
