// Offline Automation: the keyless default on the Agents tab. A deterministic rules engine on the
// control plane advances the run through the same capability gateway the AI runtime uses. This
// module never loads the model runtime and never contacts an AI provider. The workflow does not
// depend on this tab: the control plane's worker resumes a waiting run when relevant evidence,
// task or approval events arrive, and the person who authorized the run can review and continue
// it from any tab with their own session. While the run waits, this tab only reads (no run steps).

import { h, mount, mono, pill, toast, dialog, kv, when } from "../dom.js";
import { binding } from "./binding.js";
import { authorizeRun } from "../views/agentruns.js";

export const OFFLINE_MODE = "offline automation (deterministic rules, no model)";
export const OFFLINE_INFERENCE = { mode: OFFLINE_MODE, provider: "none", model: "none" };

const MODE_KEY = "mortgage.agentMode";
const TERMINAL = new Set(["COMPLETED", "FAILED", "CANCELLED", "BLOCKED", "STALE"]);
const WAITING = new Set(["WAITING_FOR_EVIDENCE", "WAITING_FOR_HUMAN"]);
const WATCH_MS = 3000;
// Watch ticks to give the worker after the loan changes before this tab advances the run itself.
const WORKER_GRACE_TICKS = 3;
const MAX_AUTO_CONTINUE = 4;
// runId -> { out, fingerprint }: what a waiting run last saw, so reopening the tab costs no run steps
// unless the loan changed while the closer was away.
const waits = new Map();

const WORKFLOW = {
  disclosure_reconciliation: "Disclosure reconciliation",
  evidence_collection: "Evidence collection",
  counterparty_coordination: "Counterparty coordination",
  financial_correction: "Financial correction",
  adversarial_evidence: "Adversarial evidence",
  external_review_readiness: "External-review readiness",
  handoff: "Hand-off",
};

const DIALOGS = {
  create_counterparty_task: {
    title: "Send this evidence request?",
    sentence: "The counterparty gets a scoped, expiring task in its simulated inbox. No message leaves the sandbox.",
    confirm: "Send the request", decline: "Don't send",
  },
  CORRECTION: {
    title: "Submit this correction for approval?",
    sentence: "The proposal goes to the Decide inbox for a separate human approver. Committed loan values do not change until they approve.",
    confirm: "Submit for approval", decline: "Don't submit",
  },
  READY_FOR_EXTERNAL_REVIEW: {
    title: "Propose external-review readiness?",
    sentence: "A separate approver decides whether the file is ready for external review. This does not release funds or deliver disclosures.",
    confirm: "Submit for approval", decline: "Don't submit",
  },
};

export function isOfflineRun(run) { return run?.inference?.mode === OFFLINE_MODE; }

/** Which orchestration the Agents tab shows. Offline unless the person chose AI or this tab already has a model key. */
export const AgentMode = {
  stored() { try { return sessionStorage.getItem(MODE_KEY); } catch { return null; } },
  set(mode) { try { sessionStorage.setItem(MODE_KEY, mode); } catch { /* private mode: keep the default */ } },
  async initial() {
    const stored = AgentMode.stored();
    if (stored === "offline" || stored === "ai") return stored;
    try {
      const { getSelectedByokProfile, loadTabByokSetup } = await import("../../runtime/byok.js");
      return loadTabByokSetup(getSelectedByokProfile()).key ? "ai" : "offline";
    } catch { return "offline"; }
  },
};

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}

function describeOp(op) {
  const money = (minor) => Number.isInteger(minor) ? `$${(minor / 100).toFixed(2)} (${minor} cents)` : String(minor);
  if (op.op === "set_cure_credit") return `cure credit ${money(op.amount_minor)}`;
  if (op.op === "set_disclosed_terms") return `disclosed APR ${op.apr_pct}%, finance charge ${money(op.finance_charge_minor)}, amount financed ${money(op.amount_financed_minor)}`;
  if (op.op === "set_fee_amount") return `${op.fee_key} ${money(op.amount_minor)} from submission ${op.source_submission_id}`;
  return op.op;
}

/**
 * The Offline Automation panel for one loan.
 *
 * :return: {el, start, destroy}. start() resumes a run bound in this tab; destroy() stops polling.
 */
export function offlinePanel({ api, me, loan, loanId, onRunsChanged }) {
  const canRun = me.actions.includes("agent.run") && !me.peer;
  const controls = h("div", { class: "run-controls" });
  const status = h("div", { class: "auto-status", id: "auto-status", role: "status", "aria-live": "polite" });
  const timeline = h("ol", { class: "timeline auto-timeline", id: "auto-timeline" });
  let busy = false;
  let destroyed = false;
  let watchTimer = null;
  let fingerprint = null;
  let pending = null;
  // A live run this person authorized whose credential this tab does not hold: { runId, loanId, externalRef }.
  let adopted = null;
  let serverStamp = null;
  let quietTicks = 0;

  const el = h("div", { class: "stack offline-automation" },
    h("div", { class: "notice notice-info mode-banner", id: "offline-banner" },
      h("p", {}, h("strong", {}, "Offline Automation"), " · deterministic rules engine · no AI model · no inference requests · no API key"),
      h("p", { class: "hint" }, "A rules engine on the control plane reads this loan through the capability gateway, chooses the next authorized capability from the loan's recorded findings, evidence, tasks and proposals, and asks you before any request or proposal. It is not a language model: its explanations are fixed templates filled with recorded values.")),
    controls, status,
    h("h3", {}, "Decisions"),
    h("p", { class: "hint" }, "Each entry is a rule the engine applied and what it did. Tool calls themselves are recorded by the gateway on the run's page."),
    timeline);

  const bound = () => {
    const run = binding.active;
    return run && run.mode === "offline" && run.loanId === loanId ? run : null;
  };
  const current = () => bound() || adopted;
  const live = () => { const run = current(); return run && !run.cancelled ? run : null; };

  /** Advance with the tab's run credential when it holds one, otherwise with the person's own session. */
  function drive(body) {
    return bound() && !bound().cancelled ? binding.advance(body) : api.resumeAutomation(adopted.runId, body);
  }

  function paintControls() {
    const run = binding.active;
    if (run && !run.cancelled && (run.loanId !== loanId || run.mode !== "offline")) {
      mount(controls, h("p", { class: "notice notice-warn" }, "This tab is bound to run ", h("a", { href: `#/agents/${run.runId}` }, mono(run.runId)),
        ` on ${run.loanId}. Finish or cancel it before starting Offline Automation here.`));
      return;
    }
    const mine = live();
    if (mine) {
      const where = mine.externalRef || loanId;
      mount(controls, h("div", { class: "run-strip" },
        h("span", {}, "Offline run ", h("a", { href: `#/agents/${mine.runId}` }, mono(mine.runId)), mine === bound()
          ? ` on ${where}. Its credential is held in this tab's memory only; the control plane resumes the workflow if you close the tab.`
          : ` on ${where} continues on the control plane. You authorized it, so you can review and continue it here.`),
        pending ? h("button", { class: "btn btn-primary btn-sm", id: "auto-review", onclick: () => review(pending) }, "Review the pending action") : null,
        h("button", { class: "btn btn-sm", id: "auto-step", disabled: busy ? "" : null, onclick: () => step() }, busy ? "Working…" : "Run automation"),
        h("button", { class: "btn btn-danger btn-sm", id: "auto-cancel", onclick: cancel }, "Cancel run")));
      return;
    }
    const ended = current()?.cancelled ? current() : null;
    mount(controls, h("div", { class: "run-strip" },
      ended ? h("span", { class: "hint" }, `Run ${ended.runId} ended (${ended.releasedReason}). Authorize a new run to continue.`) : null,
      canRun ? h("button", { class: "btn btn-primary", id: "auto-authorize", onclick: authorize }, "Authorize offline automation run")
        : h("p", { class: "hint" }, "Only a closer can authorize a run.")));
  }

  function paintStatus(out, extra) {
    const facts = [
      ["Status", h("span", {}, pill(out.status), " ", out.run_state && out.run_state !== out.status ? h("span", { class: "hint" }, `run ${out.run_state}`) : null)],
      ["Engine", "Deterministic rules (no model)"],
      ["Budget", `${out.steps_used} of ${out.max_steps} tool calls`],
    ];
    if (out.loan_version) facts.push(["Loan", `v${out.loan_version} · ${out.readiness || "—"}`]);
    mount(status, h("p", { id: "auto-message" }, out.message), kv(facts),
      (out.warnings || []).length ? h("ul", { class: "notice notice-warn plain" }, out.warnings.map((w) => h("li", {}, w))) : null, extra || null);
  }

  async function paintTimeline() {
    const run = current();
    if (!run) return;
    try {
      const log = await api.automationLog(run.runId);
      mount(timeline, log.items.length ? log.items.map((d) => h("li", { class: `tl tl-${d.kind === "handoff" ? "denied" : d.outcome === "SUCCEEDED" ? "succeeded" : "refused"}`, "data-rule": d.rule },
        h("div", { class: "tl-head" }, h("span", { class: "tl-seq" }, `#${d.seq}`), h("span", { class: "strong" }, WORKFLOW[d.workflow] || d.workflow),
          h("code", {}, d.rule), d.tool ? h("code", {}, d.tool) : null, pill(d.outcome), h("span", { class: "hint" }, when(d.created_at))),
        h("p", {}, d.rationale))) : h("li", { class: "empty-inline" }, "No decisions yet."));
    } catch { /* the next advance repaints */ }
  }

  async function authorize() {
    const run = await authorizeRun(api, {
      agentKind: "closing_coordinator", loanId, networkName: "offline_automation", networkOrigin: location.origin,
      objective: `Bring ${loan.external_ref} to external-review readiness`, inference: OFFLINE_INFERENCE, consentOrigins: [], maxSteps: 60,
      title: "Authorize Offline Automation",
      notice: h("p", { class: "notice notice-info" }, "The deterministic engine runs on the control plane under this run's credential. It contacts no AI provider and no partner website. Counterparty requests go to the simulated task inbox, and each one, like every proposal, asks you first."),
    });
    if (!run) return;
    binding.bind(run, run.run_token, { externalRef: loan.external_ref, mode: "offline" });
    adopted = null;
    onRunsChanged?.();
    await step();
  }

  async function step(body = {}, depth = 0) {
    if (busy || destroyed || !live()) return;
    const runId = current().runId;
    busy = true;
    stopWatch();
    paintControls();
    let out;
    try {
      out = await drive(body);
    } catch (err) {
      const observing = err.code === "AUTOMATION_BUSY" || err.code === "LEASE_LOST";
      const recovered = !observing && await recoverTerminal(runId);
      busy = false;
      if (destroyed || current()?.runId !== runId) return;
      paintControls();
      if (observing) { startWatch(); return; }
      if (recovered) return;
      toast(err.message, "block");
      onRunsChanged?.();
      return;
    }
    busy = false;
    if (adopted && TERMINAL.has(out.run_state)) adopted = { ...adopted, cancelled: true, releasedReason: out.run_state.toLowerCase() };
    waits.delete(current()?.runId);
    if (WAITING.has(out.status)) waits.set(current()?.runId, { out, fingerprint: null });
    pending = out.status === "NEEDS_CONFIRMATION" ? out.pending : null;
    paintStatus(out);
    paintControls();
    await paintTimeline();
    onRunsChanged?.();
    if (destroyed) return;
    if (pending) { await review(pending); return; }
    if (out.status === "PROGRESS" && depth < MAX_AUTO_CONTINUE) { await step({}, depth + 1); return; }
    if (WAITING.has(out.status)) { startWatch(); return; }
    if (TERMINAL.has(out.run_state)) toast(out.message, out.status === "COMPLETED" ? "ok" : "warn");
  }

  async function review(item) {
    const words = DIALOGS[item.tool === "create_correction_proposal" ? item.arguments.action_type : item.tool] || DIALOGS.create_counterparty_task;
    const details = await reviewDetails(item);
    const exact = h("details", {}, h("summary", {}, "Technical details"),
      h("pre", { class: "json" }, `${item.tool} (${item.rule}, loan v${item.loan_version})\n${JSON.stringify(item.arguments, null, 2)}`));
    const choice = await dialog({ title: words.title, wide: true, body: h("div", { class: "auto-review" },
      h("p", {}, words.sentence),
      h("p", { class: "hint" }, h("strong", {}, `Why (${WORKFLOW[item.workflow] || item.workflow}): `), item.rationale),
      (item.warnings || []).length ? h("ul", { class: "notice notice-warn plain" }, item.warnings.map((w) => h("li", {}, w))) : null,
      kv(Object.entries(details)), exact,
      h("p", { class: "hint" }, "Chosen by deterministic rules, not by an AI model.")),
    actions: [{ label: "Not now", value: "later" }, { label: words.decline, value: "decline" }, { label: words.confirm, value: "confirm", tone: "primary", submit: true }] });
    if (choice === "confirm") await step({ confirm: item.digest });
    else if (choice === "decline") await step({ decline: item.digest });
    else paintControls();
  }

  async function reviewDetails(item) {
    const a = item.arguments;
    const where = `${loan.external_ref} (${loanId}) at v${item.loan_version}`;
    if (item.tool === "create_counterparty_task") {
      return { "Loan": where, "Evidence": a.kind, "Assigned to": a.assignee_principal_id, "Finding": a.finding_id || "none",
        "Instructions": a.instructions || "none", "Delivery": "Simulated task inbox only" };
    }
    const details = { "Loan": where, "Action": a.action_type, "Expected version": `v${a.expected_version}`,
      "Operations": (a.ops || []).map(describeOp).join("; ") || "none" };
    if (a.action_type === "CORRECTION") {
      try {
        const preview = await api.get(`/v1/loans/${encodeURIComponent(loanId)}/correction-preview`);
        details["Arbiter preview"] = canonical(preview.suggested_ops) === canonical(a.ops) && preview.expected_version === a.expected_version
          ? "Matches the arbiter's suggested operations exactly." : "Differs from the arbiter's current preview. The loan may have changed; the policy firewall decides.";
      } catch (err) { details["Arbiter preview"] = `Not available (${err.code || err.message}).`; }
    }
    details["After this"] = "A separate approver decides. Neither you nor the engine can approve this proposal.";
    return details;
  }

  /** What the engine is waiting for, read through the person's own session (no run steps used). */
  async function observe() {
    const run = current();
    const [view, tasks, props, arts, server, log] = await Promise.all([
      api.get(`/v1/loans/${encodeURIComponent(loanId)}`), api.get(`/v1/loans/${encodeURIComponent(loanId)}/tasks`),
      api.get(`/v1/loans/${encodeURIComponent(loanId)}/proposals`), api.get(`/v1/loans/${encodeURIComponent(loanId)}/artifacts`),
      api.agentRun(run.runId), api.automationLog(run.runId)]);
    return { server, durable: log.state, key: canonical({ v: view.version, r: view.readiness, t: tasks.items.map((t) => [t.task_id, t.state]),
      p: (props.items || []).map((p) => [p.proposal_id, p.status]), a: (arts.items || []).map((x) => [x.artifact_id, x.state]) }) };
  }

  /** Show where the control plane's worker left the run, and ask about its pending action. Returns true to keep watching. */
  async function showServerProgress(state) {
    if (TERMINAL.has(state.run_state)) {
      const reason = state.run_state.toLowerCase();
      if (bound()) binding.release(reason, { stopInference: false });
      if (adopted) adopted = { ...adopted, cancelled: true, releasedReason: reason };
      pending = null;
      paintStatus(state);
      paintControls();
      await paintTimeline();
      onRunsChanged?.();
      return false;
    }
    pending = state.status === "NEEDS_CONFIRMATION" ? state.pending : null;
    paintStatus(state);
    paintControls();
    await paintTimeline();
    onRunsChanged?.();
    if (pending) { await review(pending); return false; }
    return WAITING.has(state.status);
  }

  async function recoverTerminal(runId) {
    try {
      const { state } = await api.automationLog(runId);
      if (!destroyed && current()?.runId === runId && state && TERMINAL.has(state.run_state)) {
        stopWatch();
        await showServerProgress(state);
        return true;
      }
    } catch { /* Preserve the original failure when the durable record is unavailable. */ }
    return false;
  }

  function startWatch(baseline = null) {
    stopWatch();
    fingerprint = baseline;
    serverStamp = null;
    quietTicks = 0;
    const tick = async () => {
      if (destroyed || !live()) return;
      try {
        const seen = await observe();
        if (TERMINAL.has(seen.server.state)) {
          if (bound()) binding.release(seen.server.state.toLowerCase(), { stopInference: false });
          if (adopted) adopted = { ...adopted, cancelled: true, releasedReason: seen.server.state.toLowerCase() };
          if (seen.durable) paintStatus(seen.durable);
          paintControls();
          onRunsChanged?.();
          return;
        }
        const d = seen.durable;
        const advancedByServer = d && serverStamp !== null && d.updated_at !== serverStamp;
        if (d) serverStamp = d.updated_at;
        if (advancedByServer && !d.advancing) {
          fingerprint = seen.key;
          quietTicks = 0;
          if (!(await showServerProgress(d))) return;
        } else if (fingerprint !== null && seen.key !== fingerprint) {
          // The loan changed. The worker normally resumes the run within a moment; advance from here only if it does not.
          if (!d?.advancing && ++quietTicks >= WORKER_GRACE_TICKS) { await step(); return; }
        } else {
          fingerprint = seen.key;
          quietTicks = 0;
        }
        const memo = waits.get(current()?.runId);
        if (memo) memo.fingerprint = fingerprint;
      } catch { /* transient; try again */ }
      watchTimer = setTimeout(tick, WATCH_MS);
    };
    tick();
  }

  function stopWatch() { if (watchTimer) clearTimeout(watchTimer); watchTimer = null; }

  async function cancel() {
    const run = current();
    stopWatch();
    if (bound()) binding.release("cancelled", { stopInference: false });
    if (adopted) adopted = { ...adopted, cancelled: true, releasedReason: "cancelled" };
    try {
      await api.cancelAgentRun(run.runId, "cancelled from Offline Automation");
      toast("Run cancelled. Its credential is revoked; the engine cannot call another capability.", "ok");
    } catch (err) { toast(err.message, "block"); }
    pending = null;
    paintControls();
    onRunsChanged?.();
  }

  /** The newest offline run on this loan that this person authorized, if this tab does not hold one.
   * An ended run is returned too (marked ended), so a closer who comes back sees how it finished. */
  async function findDurableRun() {
    if (!canRun) return null;
    try {
      const { items } = await api.agentRuns(loanId);
      const run = items.find((r) => isOfflineRun(r) && r.authorized_by === me.principal_id);
      if (!run) return null;
      const found = { runId: run.run_id, loanId, externalRef: loan.external_ref };
      return run.terminal ? { ...found, cancelled: true, releasedReason: String(run.state).toLowerCase() } : found;
    } catch { return null; }
  }

  const offBinding = binding.onChange(() => paintControls());
  return {
    el,
    async start() {
      paintControls();
      const run = bound();
      if (!run || run.cancelled) {
        adopted = await findDurableRun();
        if (!adopted || destroyed) return;
        paintControls();
        await paintTimeline();
        try {
          const { state } = await api.automationLog(adopted.runId);
          if (!state || destroyed) return;
          if (adopted.cancelled) { paintStatus(state); return; }
          if (await showServerProgress(state) || state.status === "PROGRESS") startWatch();
        } catch { /* the controls still offer "Run automation" */ }
        return;
      }
      await paintTimeline();
      const memo = waits.get(run.runId);
      if (memo?.fingerprint) { paintStatus(memo.out); startWatch(memo.fingerprint); return; }
      if (!(await recoverTerminal(run.runId))) await step();
    },
    destroy() { destroyed = true; stopWatch(); offBinding(); },
  };
}
