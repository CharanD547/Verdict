import { auditPanel } from "../auditpanel.js";

export async function render({ api, panel, loanId }) {
  await auditPanel(api, loanId, panel);
}
