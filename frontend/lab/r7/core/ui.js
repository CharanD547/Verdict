/* Small cross-screen helpers that do not belong to one screen. */

import { api } from "./api.js";
import { qs, qsa } from "./components.js";
import { canLoans } from "./permissions.js";
function wireRetry(fn) {
  qsa("[data-retry]").forEach((button) => button.addEventListener("click", fn));
}

async function updateCounts() {
  // Roles without loan scope would get a predictable 403, which reads as a
  // console error without telling anyone anything.
  if (!canLoans()) return;
  try {
    const dashboard = await api.dashboard();
    const map = { overviewport: "", loans: String(dashboard.loan_count ?? ""), tasks: String((dashboard.open_blocking_finding_count ?? 0) > 0 ? "" : "") };
    Object.entries(map).forEach(([id, value]) => {
      const node = qs(`[data-count="${id}"]`);
      if (node) node.textContent = value;
    });
  } catch { /* counts are optional chrome */ }
}

export { wireRetry, updateCounts };
