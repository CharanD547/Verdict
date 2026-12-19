// Agent runs: list, run detail (server-recorded invocation timeline), and human authorization.

import { h, mount, pill, section, table, titleCase, when, who, mono, toast, dialog, field, kv } from "../dom.js";
import { errorState, loading } from "../states.js";
import { binding } from "../agent/binding.js";
import { copyText } from "../clipboard.js";

export const KIND_LABEL = {
  closing_coordinator: "Closing Coordinator", title_escrow: "Title & Escrow", hazard_insurance: "Hazard Insurance",
  external_mcp: "External MCP client",
};

export function runsTable(items, { empty }) {
  return table({ caption: "Agent runs", columns: [
    { label: "Run", render: (r) => h("a", { href: `#/agents/${r.run_id}`, class: "strong" }, KIND_LABEL[r.agent_kind] || r.agent_kind, h("span", { class: "sub" }, r.run_id)) },
    { label: "Loan", render: (r) => r.loan_id ? h("a", { href: `#/loans/${r.loan_id}/agents` }, r.loan_id) : "Counterparty inbox" },
    { label: "State", render: (r) => pill(r.state) },
    { label: "Steps", num: true, render: (r) => `${r.steps_used}/${r.max_steps}` },
    { label: "Authorized by", render: (r) => who(r.authorized_by) },
    { label: "Network", render: (r) => r.network_name },
    { label: "Started", render: (r) => when(r.created_at) },
  ], rows: items, empty });
}

/** How a run was orchestrated, in words that never present deterministic automation as model inference. */
export function executionMode(run) {
  const inf = run.inference || {};
  if (inf.mode === OFFLINE_MODE) return "Offline Automation: deterministic rules on the control plane. No AI model; no inference requests.";
  if (inf.mode === "deterministic test router (not a model)") return `Scripted test router, not a model${inf.provider ? ` (${inf.provider})` : ""}`;
  if (inf.provider) return `AI-assisted: ${inf.provider}${inf.model ? ` · ${inf.model}` : ""}${inf.mode ? ` · ${inf.mode}` : ""}`;
  return run.agent_kind === "external_mcp" ? "External MCP client (its model, if any, is not reported)" : "Not reported";
}

const OFFLINE_MODE = "offline automation (deterministic rules, no model)";

function decisionLog(api, run) {
  const slot = h("div", {}, h("p", { class: "hint" }, "Loading decisions…"));
  api.automationLog(run.run_id).then((log) => mount(slot, log.items.length
    ? h("ol", { class: "timeline auto-timeline" }, log.items.map((d) => h("li", { class: "tl", "data-rule": d.rule },
      h("div", { class: "tl-head" }, h("span", { class: "tl-seq" }, `#${d.seq}`), h("code", {}, d.rule), d.tool ? h("code", {}, d.tool) : null,
        pill(d.outcome), h("span", { class: "hint" }, `${d.workflow} · ${when(d.created_at)}`)),
      h("p", {}, d.rationale))))
    : h("p", { class: "empty-inline" }, "No decisions recorded.")))
    .catch((err) => mount(slot, errorState(err)));
  return section("Engine decisions",
    h("p", { class: "hint" }, "Why the deterministic engine chose each step. The wording is a fixed template filled with recorded values, not model output."), slot);
}

export function runDetail(api, me, run, { onChanged }) {
  const inv = run.invocations || [];
  const canCancel = !run.terminal && me.kind === "human" && !me.run_id;
  const offline = run.inference?.mode === OFFLINE_MODE;
  return h("div", { class: "stack" },
    section(`${KIND_LABEL[run.agent_kind] || run.agent_kind} run`,
      h("div", { class: "run-head" }, pill(run.state), run.state_reason ? h("span", { class: "hint" }, run.state_reason) : null,
        canCancel ? h("button", { class: "btn btn-danger btn-sm", onclick: cancel }, "Cancel run") : null),
      kv([
        ["Run", mono(run.run_id)], ["Loan", run.loan_id ? h("a", { href: `#/loans/${run.loan_id}` }, run.loan_id) : "Counterparty inbox"],
        ["Objective", run.objective || "—"], ["Agent principal", who(run.agent_principal_id)], ["Authorized by", who(run.authorized_by)],
        ["Network", `${run.network_name}${run.network_origin ? ` · ${run.network_origin}` : ""}`],
        ["Network digest", run.network_digest ? mono(run.network_digest) : "—"],
        ["Execution mode", h("span", { id: "run-execution-mode" }, executionMode(run))],
        ["Budget", `${run.steps_used} of ${run.max_steps} tool calls · deadline ${when(run.deadline_at)}`],
        ["Loan version at start", run.loan_version_at_start ? `v${run.loan_version_at_start}` : "—"],
        ["Approved capabilities", h("span", { class: "chips" }, run.approved_capabilities.map((c) => h("code", { class: "chip" }, c)))],
        ["Consent", run.consent?.statement || "—"],
      ]),
      run.outcome ? h("div", { class: "notice notice-info" }, h("strong", {}, "Outcome (from server-recorded invocations): "),
        `${run.outcome.invocations} calls, ${run.outcome.succeeded} succeeded, ${run.outcome.denied} denied.`,
        run.outcome.proposals_created?.length ? ` Proposals: ${run.outcome.proposals_created.join(", ")}.` : "",
        run.outcome.tasks_created?.length ? ` Tasks: ${run.outcome.tasks_created.join(", ")}.` : "",
        run.outcome.committed_writes_not_undone?.length ? ` Committed writes that cancellation does not undo: ${run.outcome.committed_writes_not_undone.join(", ")}.` : "") : null),
    offline ? decisionLog(api, run) : null,
    section("Tool calls",
      h("p", { class: "hint" }, "Recorded by the server at execution time. Model text is not used as evidence of what happened."),
      inv.length ? h("ol", { class: "timeline" }, inv.map((i) => h("li", { class: `tl tl-${i.status.toLowerCase()}` },
        h("div", { class: "tl-head" }, h("span", { class: "tl-seq" }, `#${i.seq}`), h("code", {}, i.tool), pill(i.status),
          h("span", { class: "pill pill-muted" }, i.classification), i.error_code ? h("code", { class: "t-block" }, i.error_code) : null,
          h("span", { class: "hint" }, `${i.agent_name} · ${i.duration_ms} ms · ${when(i.created_at)}`)),
        h("details", {}, h("summary", {}, "Arguments and result"),
          h("pre", { class: "json" }, JSON.stringify(i.arguments, null, 2)), h("pre", { class: "json" }, JSON.stringify(i.result, null, 2)))))) :
        h("p", { class: "empty-inline" }, "No tool calls yet.")));

  async function cancel() {
    const c = await dialog({ title: "Cancel this run?", body: h("p", {}, "The run's credential is revoked immediately. Writes it already committed, such as a proposal or a task, are not undone and are listed in the outcome."),
      actions: [{ label: "Keep running", value: "keep" }, { label: "Cancel run", value: "go", tone: "danger", submit: true }] });
    if (c !== "go") return;
    if (binding.active?.runId === run.run_id) binding.release("cancelled");
    try { await api.cancelAgentRun(run.run_id, "cancelled from workspace"); toast("Run cancelled.", "ok"); } catch (err) { toast(err.message, "block"); }
    onChanged?.();
  }
}

/** Human authorization of a run. Returns the created run (with its one-time token) or null. */
export async function authorizeRun(api, { agentKind, loanId, networkName, networkOrigin, networkDigest, objective, defaults,
  inference, consentOrigins, notice, title, maxSteps = 24 }) {
  const caps = (await api.capabilities(agentKind)).items;
  const checks = caps.map((c) => ({ c, box: h("input", { type: "checkbox", checked: defaults ? defaults.includes(c.name) : true, id: `cap-${c.name}` }) }));
  const steps = h("input", { type: "number", class: "input", min: "1", max: "60", value: String(maxSteps) });
  const minutes = h("input", { type: "number", class: "input", min: "1", max: "60", value: "15" });
  const consent = h("input", { type: "checkbox", id: "run-consent" });
  const err = h("p", { class: "t-block", role: "alert" });
  const choice = await dialog({ title: title || `Authorize ${KIND_LABEL[agentKind]} agent`, wide: true, body: h("div", {},
    h("p", {}, loanId ? `This agent may act only on ${loanId}, only through the capabilities you tick, within the budget below.` : "This agent may act only on your organization's assigned tasks."),
    h("fieldset", { class: "caps" }, h("legend", {}, "Capabilities"), checks.map(({ c, box }) => h("label", { class: "cap" }, box,
      h("span", {}, h("code", {}, c.name), h("span", { class: `pill pill-${c.classification === "write" ? "warn" : "muted"}` }, c.classification), h("span", { class: "hint" }, c.description))))),
    h("div", { class: "form-grid two" }, field({ label: "Maximum tool calls", id: "run-steps", input: steps }), field({ label: "Time limit (minutes)", id: "run-min", input: minutes })),
    h("p", { class: "notice notice-info" }, "No capability can approve or reject proposals, release funds, deliver disclosures, change payment destinations, run SQL or shell commands, or reach arbitrary URLs."),
    notice || null,
    h("label", { class: "check" }, consent, " I authorize this agent run under my identity. Its actions are attributed to the agent and recorded in the audit chain."),
    err),
  actions: [{ label: "Cancel", value: "cancel" }, { label: "Authorize run", value: "go", tone: "primary", submit: true }] });
  if (choice !== "go") return null;
  if (!consent.checked) { toast("Consent is required to authorize a run.", "warn"); return null; }
  try {
    return await api.createAgentRun({
      agent_kind: agentKind, loan_id: loanId || null, objective: objective || "", network_name: networkName, network_origin: networkOrigin || location.origin,
      network_digest: networkDigest || null, inference: inference || {},
      capabilities: checks.filter((x) => x.box.checked).map((x) => x.c.name),
      consent: { granted: true, statement: `Authorized in the workspace by the signed-in identity for ${loanId || "assigned tasks"}.`,
        origins: [location.origin, ...(consentOrigins || [])] },
      max_steps: Number(steps.value) || maxSteps, max_duration_seconds: Math.max(60, Math.min(3600, (Number(minutes.value) || 15) * 60)),
    });
  } catch (e) { toast(e.message, "block"); return null; }
}

export function tokenNotice(run) {
  const base = location.origin;
  const cfg = JSON.stringify({ mcpServers: { "mortgage-closing": { type: "http", url: `${base}/mcp`, headers: { Authorization: `Bearer ${run.run_token}` } } } }, null, 2);
  const pre = h("pre", { class: "json selectable" }, cfg);
  return h("div", { class: "notice notice-warn" },
    h("p", {}, h("strong", {}, "Run credential, shown once. "), "Use it from an MCP client (streamable HTTP). It is scoped to this run, expires with it, and cannot decide proposals."),
    pre,
    h("button", { class: "btn btn-sm", onclick: async () => {
      if (await copyText(cfg, pre)) { toast("MCP client configuration copied.", "ok"); return; }
      const range = document.createRange();
      range.selectNodeContents(pre);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      toast("Copy failed. The configuration is selected — press Ctrl+C to copy it.", "block");
    } }, "Copy configuration"));
}

export async function loadRuns(api, container, loanId) {
  mount(container, loading("Loading agent runs"));
  try {
    const { items } = await api.agentRuns(loanId);
    mount(container, runsTable(items, { empty: "No agent runs yet." }));
  } catch (err) { mount(container, errorState(err)); }
}
