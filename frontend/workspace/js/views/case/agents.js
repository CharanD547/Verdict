import { h, mount, section, toast, mono, kv } from "../../dom.js";
import { authorizeRun, loadRuns, tokenNotice } from "../agentruns.js";
import { binding } from "../../agent/binding.js";
import { AgentMode, offlinePanel } from "../../agent/offline.js";

const ENDED_BY_PERSON = new Set(["CANCELLED", "COMPLETED"]);
const ENDED_BY_POLICY = new Set(["BLOCKED", "STALE", "FAILED"]);

export async function render({ api, me, loan, panel, loanId, onCleanup }) {
  const list = h("div");
  const out = h("div", { "aria-live": "polite" });
  const canRun = me.actions.includes("agent.run") && !me.peer;
  const switcher = h("div", { class: "mode-switch", role: "group", "aria-label": "Orchestration mode" });
  const body = h("div");

  mount(panel,
    section("Orchestration",
      h("p", {}, "Choose what plans the next step. Either way, every tool call goes through the control plane's capability gateway under a run you authorize, financial values come only from the deterministic arbiter, and approval stays with a separate person in Decide."),
      switcher),
    body,
    canRun ? section("Connect an external agent",
      h("p", {}, "Authorize an MCP client, such as Claude Desktop, Cursor or the MCP Inspector, to work on this loan through the same capability gateway."),
      h("button", { class: "btn", onclick: async () => {
        const run = await authorizeRun(api, { agentKind: "external_mcp", loanId, networkName: "external_mcp_client", objective: `Coordinate closing for ${loan.external_ref}` });
        if (run) { mount(out, tokenNotice(run)); loadRuns(api, list, loanId); }
      } }, "Authorize MCP client run"), out) : null,
    section("Agent runs on this loan", list));
  loadRuns(api, list, loanId);

  let mode = null;
  let leaveMode = null;
  onCleanup(() => leaveMode?.());

  function paintSwitch() {
    const run = binding.active;
    const locked = run && !run.cancelled;
    const button = (id, value, label) => h("button", {
      type: "button", id, class: `btn btn-sm${mode === value ? " btn-primary" : ""}`, "aria-pressed": String(mode === value),
      disabled: locked && mode !== value ? "" : null, onclick: () => { if (mode !== value) show(value); },
    }, label);
    mount(switcher, button("mode-offline", "offline", "Offline Automation"), button("mode-ai", "ai", "AI-assisted"),
      h("span", { class: "hint", id: "mode-hint" }, mode === "offline"
        ? " Deterministic rules on the control plane. No AI model, no key, no inference requests."
        : " A language model you configure plans the steps in this browser, on your own provider key."),
      locked ? h("span", { class: "hint" }, " Finish or cancel the bound run to switch.") : null);
  }

  async function show(next) {
    leaveMode?.();
    const cleanups = [];
    leaveMode = () => { for (const fn of cleanups.splice(0)) fn(); };
    mode = next;
    AgentMode.set(next);
    paintSwitch();
    if (next === "offline") {
      const p = offlinePanel({ api, me, loan, loanId, onRunsChanged: () => loadRuns(api, list, loanId) });
      cleanups.push(p.destroy);
      mount(body, section("Offline Automation", p.el));
      p.start();  // may open a confirmation dialog; the tab render must not wait on it
      return;
    }
    await renderAssisted({ api, me, loan, loanId, body, list, canRun, onCleanup: (fn) => cleanups.push(fn) });
  }

  const offSwitch = binding.onChange(paintSwitch);
  onCleanup(offSwitch);
  const run = binding.active;
  const boundMode = run && !run.cancelled ? (run.mode === "offline" ? "offline" : "ai") : null;
  await show(boundMode || await AgentMode.initial());
  return { refresh: async () => {} };
}

/** AI-assisted orchestration: the coordinator network runs in this tab on the provider the person configures. */
async function renderAssisted({ api, loan, loanId, body, list, canRun, onCleanup }) {
  const [{ attach, bootOnce, inferenceLabel, onEvent, publishedNetwork }, { Inspector }, { modelSetupPanel }] = await Promise.all([
    import("../../agent/console.js"), import("../../agent/inspector.js"), import("../../agent/model-setup.js")]);
  const controls = h("div", { class: "run-controls" });
  const mountSlot = h("div", { class: "assistant-slot" });
  const inspectorSlot = h("div");
  const netFacts = h("div");
  const modelSlot = h("div");

  mount(body,
    section("Coordinator network",
      h("p", {}, "The closing coordinator and its three specialists run in this browser tab, on the AI provider you configure. Every tool call goes through the control plane's capability gateway under a run you authorize; financial values come only from the deterministic arbiter, and approval stays with a separate person in Decide."),
      netFacts, modelSlot, controls,
      h("div", { class: "agent-grid" },
        h("div", { class: "agent-chat" }, mountSlot),
        h("div", { class: "agent-inspector" }, h("h3", {}, "Execution inspector"), inspectorSlot))));

  let network;
  try {
    network = await publishedNetwork();
  } catch (err) {
    mount(controls, h("p", { class: "notice notice-warn" }, `The coordinator network file could not be read (${err.message}). The workspace still works without it.`));
    return;
  }
  mount(netFacts, kv([
    ["Network", h("span", {}, mono(network.name), " · ", mono(network.digest.slice(0, 23) + "…", network.digest))],
    ["Published at", h("a", { href: `${network.origin}/agent-manifest.json`, target: "_blank", rel: "noopener" }, `${network.origin}/agent-manifest.json`)],
    ["Agents", network.agents.join(", ")],
    ["Partner networks", h("ul", { class: "plain" }, Object.entries(network.labels).map(([url, label]) => h("li", {}, `${label}: `, mono(url))))],
  ]));

  const giveBack = attach(mountSlot);
  onCleanup(giveBack);
  const booted = await bootOnce(api);
  if (!mountSlot.isConnected) return;
  if (booted) mount(modelSlot, modelSetupPanel({ engine: booted.engine, defaultModel: network.defaultModel }));

  const inspector = new Inspector({ api, runtime: booted, network });
  mount(inspectorSlot, inspector.el);
  if (booted) {
    for (const ev of booted.trace.events) inspector.onTrace(ev);
    for (const item of booted.mount.consentLog) inspector.onRecord(item);
  }
  const off = onEvent((m) => (m.kind === "trace" ? inspector.onTrace(m.event) : inspector.onRecord(m.item)));
  onCleanup(() => { off(); inspector.destroy(); });

  let shownState = null;
  async function pollRun() {
    const run = binding.active;
    if (!run || run.loanId !== loanId || run.mode === "offline") { inspector.setServerRun(null); return; }
    inspector.since = run.startedAt;
    try {
      const server = await api.agentRun(run.runId);
      inspector.setServerRun(server);
      if (ENDED_BY_PERSON.has(server.state) || ENDED_BY_POLICY.has(server.state)) {
        if (!run.cancelled) binding.release(server.state.toLowerCase(), { stopInference: ENDED_BY_PERSON.has(server.state) });
      }
      if (server.state !== shownState || server.steps_used !== inspector.shownSteps) {
        shownState = server.state;
        inspector.shownSteps = server.steps_used;
        loadRuns(api, list, loanId);
      }
    } catch (err) { /* shown as stale facts; next poll retries */ }
  }
  function paintControls() {
    const run = binding.active;
    if (run && run.loanId !== loanId && !run.cancelled) {
      mount(controls, h("p", { class: "notice notice-warn" }, "The coordinator in this tab is bound to a run on ",
        h("a", { href: `#/loans/${run.loanId}/agents` }, run.loanId), ". Finish or cancel it there before authorizing a run on this loan."));
      return;
    }
    if (run && run.loanId === loanId && !run.cancelled) {
      mount(controls, h("div", { class: "run-strip" },
        h("span", {}, "Bound to run ", h("a", { href: `#/agents/${run.runId}` }, mono(run.runId)), ` on ${run.externalRef || loanId}. Its credential is held in this tab's memory only.`),
        h("button", { class: "btn btn-sm", onclick: finish }, "Finish run"),
        h("button", { class: "btn btn-danger btn-sm", onclick: cancel }, "Cancel run")));
      return;
    }
    mount(controls, h("div", { class: "run-strip" },
      run?.cancelled && run.loanId === loanId ? h("span", { class: "hint" }, `Run ${run.runId} ended (${run.releasedReason}). The chat keeps its history; authorize a new run to continue.`) : null,
      canRun ? h("button", { class: "btn btn-primary", onclick: authorize, disabled: booted ? null : "" }, "Authorize coordinator run")
        : h("p", { class: "hint" }, "Only a closer can authorize a coordinator run."),
      booted ? null : h("span", { class: "t-block" }, "The agent runtime did not load in this browser.")));
  }

  async function authorize() {
    const run = await authorizeRun(api, {
      agentKind: "closing_coordinator", loanId, networkName: network.name, networkOrigin: network.origin, networkDigest: network.digest,
      objective: `Coordinate closing for ${loan.external_ref}`, inference: inferenceLabel(), consentOrigins: network.partners,
      notice: h("p", { class: "notice notice-info" }, "The coordinator may ask the simulated title and insurance sites (",
        network.partners.join(", "), ") for help. Each contact needs your consent on a card in the chat; those sites never receive this run's credential, your session or your AI provider key."),
    });
    if (!run) return;
    binding.bind(run, run.run_token, { externalRef: loan.external_ref, networkDigest: network.digest, mode: "ai" });
    toast("Coordinator run authorized. Ask it something in the chat.", "ok");
    loadRuns(api, list, loanId);
  }
  async function cancel() {
    const run = binding.active;
    binding.release("cancelled");
    const stopped = binding.active?.inferenceStopped || 0;
    try {
      await api.cancelAgentRun(run.runId, "cancelled from the Agents tab");
      toast(`Run cancelled. Its credential is revoked; no further tool call can run.${stopped ? ` Stopped ${stopped} model request in flight.` : ""}`, "ok");
    } catch (err) { toast(err.message, "block"); }
    pollRun(); loadRuns(api, list, loanId);
  }
  async function finish() {
    const run = binding.active;
    try { await api.transitionAgentRun(run.runId, "COMPLETED", "finished from the Agents tab"); toast("Run finished. Its credential is revoked.", "ok"); }
    catch (err) { toast(err.message, "block"); }
    binding.release("completed");
    pollRun(); loadRuns(api, list, loanId);
  }

  const offBinding = binding.onChange(() => { paintControls(); pollRun(); });
  onCleanup(offBinding);
  paintControls();
  await pollRun();
  const poll = setInterval(pollRun, 2000);
  onCleanup(() => clearInterval(poll));
}
