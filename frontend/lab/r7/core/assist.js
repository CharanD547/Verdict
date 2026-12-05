/* Contextual assistance, scoped to one loan and collapsed by default.
 *
 * The model connection for this workspace is unverified, so every action reports
 * "unavailable" with the reason and the manual alternative. Nothing here fabricates
 * an answer, and no request leaves the page for a model.
 */
(() => {
  const ACTIONS = [
    ["explain", "Explain this discrepancy"],
    ["evidence", "Review supporting evidence"],
    ["missing", "Identify missing information"],
    ["propose", "Prepare a correction proposal"],
  ];

  const KEY = "verdict.assist.open";
  const state = { loanId: null, open: false, result: null };

  const panel = () => document.getElementById("assist-panel");

  function header() {
    return `<div class="assist__row">
      <span class="assist__label">Assistance</span>
      <span class="mono assist__scope" data-assist-scope></span>
      <button class="button button--sm button--ghost" type="button" data-assist-toggle
        aria-expanded="${state.open ? "true" : "false"}" aria-controls="assist-body">${state.open ? "Hide" : "Ask about this case"}</button>
    </div>
    <div id="assist-body" data-assist-body ${state.open ? "" : "hidden"}></div>`;
  }

  function actionsMarkup() {
    return `<p class="small muted assist__note">Scoped to this loan. It cannot read other cases, the organisation or the audit chain.</p>
      <div class="row wrap" role="group" aria-label="Assistance actions">
        ${ACTIONS.map(([id, label]) => `<button class="button button--sm" type="button" data-assist="${id}">${label}</button>`).join("")}
      </div>`;
  }

  function unavailable(label) {
    return `<div class="notice notice--warn assist__result" role="status" tabindex="-1">
      <strong>${label} is unavailable in this workspace.</strong>
      <p class="small">No verified model connection is attached here, so no answer is produced and nothing is sent.
      What you can do now: read the rule reference and amount in Findings, open the evidence it cites, then draft the
      correction in Corrections &amp; approvals. A person approves it.</p>
    </div>`;
  }

  function paint() {
    const host = panel();
    if (!host) return;
    if (!state.loanId) { host.hidden = true; return; }
    host.hidden = false;
    host.innerHTML = header();
    host.querySelector("[data-assist-scope]").textContent = state.loanId;
    const body = host.querySelector("[data-assist-body]");
    body.innerHTML = state.result ? state.result : actionsMarkup();
  }

  document.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-assist-toggle]");
    if (toggle) {
      state.open = !state.open;
      try { sessionStorage.setItem(KEY, state.open ? "1" : "0"); } catch {}
      paint();
      return;
    }
    const action = event.target.closest("[data-assist]");
    if (!action || !state.loanId) return;
    const label = (ACTIONS.find(([id]) => id === action.dataset.assist) || [, "Assistance"])[1];
    state.result = unavailable(label);
    paint();
    panel().querySelector("[role=status]")?.focus();
  });

  try { state.open = sessionStorage.getItem(KEY) === "1"; } catch {}

  function sync() {
    const match = location.hash.match(/^#\/loans\/([^/]+)/);
    const next = match ? match[1] : null;
    if (next !== state.loanId) { state.loanId = next; state.result = null; }
    paint();
  }

  function mount() {
    if (panel()) { sync(); return; }
    const host = document.createElement("aside");
    host.id = "assist-panel";
    host.className = "assist";
    host.hidden = true;
    host.setAttribute("aria-label", "Loan assistance");
    (document.querySelector("main") || document.body).appendChild(host);
    sync();
  }

  window.addEventListener("hashchange", sync);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(mount, 250));
  else setTimeout(mount, 250);
})();
