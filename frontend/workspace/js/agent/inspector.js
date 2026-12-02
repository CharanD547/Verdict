// Execution inspector: what the browser runtime and the control plane actually recorded.
//
// Two sources only: the runtime's trace bus (agents, model calls, tool calls, partner
// discovery and runs, consent answers, confirmations) and the server's invocation records
// for the run. Model calls show metadata only (model, router, mock or verified, tool names,
// duration), never prompt text or reasoning.

import { h, mount, pill, mono, when, kv, who } from "../dom.js";

const SHOWN_KINDS = new Set(["agent", "model_call", "tool", "remote_fetch", "remote_call", "consent", "composition_limit", "composition_skip", "run"]);
const MAX_ROWS = 300;

export class Inspector {
  constructor({ api, runtime, network }) {
    this.api = api;
    this.runtime = runtime;
    this.network = network;
    this.rows = [];
    this.server = null;
    this.pending = { consent: false, dialog: false };
    this.stateEl = h("div", { class: "insp-state", role: "status", "aria-live": "polite" });
    this.factsEl = h("div");
    this.listEl = h("ol", { class: "timeline insp-timeline", "aria-label": "Execution events" });
    this.el = h("div", { class: "inspector" }, this.stateEl, this.factsEl,
      h("p", { class: "hint" }, "Each row comes from the browser runtime's trace or from the server's invocation record. Model calls show metadata only: no prompts and no reasoning."),
      this.listEl);
    this.tick = setInterval(() => this.paintState(), 1000);
  }

  destroy() { clearInterval(this.tick); }

  /** One runtime trace event. */
  onTrace(ev) {
    if (!SHOWN_KINDS.has(ev.kind)) return;
    if (ev.phase === "update") return;
    if (ev.kind === "run" && ev.phase !== "end" && ev.phase !== "start") return;
    this.rows.push({ source: "browser", at: ev.wall, ev });
    this.trim();
    this.paintList();
    this.paintState();
  }

  /** A consent answer or dialog decision from site.js. */
  onRecord(item) {
    this.rows.push({ source: "browser", at: item.at, record: item });
    this.trim();
    this.paintList();
  }

  setServerRun(run) {
    this.server = run;
    this.paintFacts();
    this.paintList();
    this.paintState();
  }

  trim() { if (this.rows.length > MAX_ROWS) this.rows.splice(0, this.rows.length - MAX_ROWS); }

  /** The run's state now: server terminal states first, then what the runtime is waiting on. */
  derivedState() {
    const run = this.server;
    if (run?.terminal) {
      const label = { COMPLETED: "Completed", CANCELLED: "Cancelled", BLOCKED: "Blocked by policy", FAILED: "Failed", STALE: "Stale: version changed" }[run.state] || run.state;
      return { key: run.state.toLowerCase(), label, detail: run.state_reason || "" };
    }
    const spans = this.runtime ? [...this.runtime.trace.spans.values()].filter((s) => s.status === "running") : [];
    const host = location.host;
    const partnerWrite = spans.find((s) => s.kind === "tool" && s.origin && s.origin !== host && /^website_/.test(s.tool || ""));
    if (document.querySelector("dialog.assistant-review[open], body > dialog[open]")) return { key: "waiting-human", label: "Waiting for you", detail: "Confirm or decline the action in the dialog." };
    if (document.querySelector("#ns-msgs .ns-consent .ns-consent-actions")) return { key: "waiting-human", label: "Waiting for you", detail: "Allow or decline contacting the partner site." };
    if (partnerWrite) return { key: "waiting-evidence", label: "Waiting for evidence", detail: `The partner's own window on ${partnerWrite.origin} is open.` };
    const model = spans.find((s) => s.kind === "model_call");
    const tool = spans.find((s) => s.kind === "tool" || s.kind === "remote_fetch");
    if (tool) return { key: "waiting-tool", label: "Waiting for tool", detail: tool.tool || tool.peerOrigin || "" };
    if (model) return { key: "waiting-model", label: "Waiting for model", detail: `${model.model || "model"} at ${model.routerHost || "router"}` };
    if (run?.state === "WAITING_FOR_HUMAN") return { key: "waiting-human", label: "Waiting for human approval", detail: "A proposal is in the Decide inbox. A separate approver decides." };
    if (run?.state === "WAITING_FOR_EVIDENCE") return { key: "waiting-evidence", label: "Waiting for evidence", detail: "A counterparty task is open." };
    if (spans.some((s) => s.kind === "run")) return { key: "running", label: "Running", detail: "" };
    return { key: "idle", label: run ? "Idle: ready for your next message" : "No run", detail: "" };
  }

  paintState() {
    const s = this.derivedState();
    const started = this.server ? Date.parse(this.server.created_at) : null;
    const elapsed = started ? Math.max(0, Math.round((Date.now() - started) / 1000)) : null;
    mount(this.stateEl, h("span", { class: `run-state run-${s.key}` }, s.label),
      s.detail ? h("span", { class: "hint" }, s.detail) : null,
      elapsed !== null ? h("span", { class: "hint" }, `Elapsed ${Math.floor(elapsed / 60)}m ${elapsed % 60}s`) : null);
    this.stateEl.dataset.state = s.key;
  }

  paintFacts() {
    const run = this.server;
    const n = this.network;
    if (!run) { mount(this.factsEl); return; }
    const o = run.outcome || {};
    mount(this.factsEl, kv([
      ["Run", mono(run.run_id)],
      ["Loan and version", `${run.loan_id} · started at v${run.loan_version_at_start}`],
      ["Network", `${n.name} · ${n.digest.slice(0, 19)}…`],
      ["Agents", n.agents.join(", ")],
      ["Partner origins", n.partners.join(", ")],
      ["Inference", run.inference?.provider ? `${run.inference.provider} · ${run.inference.model || "model not set"} · ${run.inference.mode || ""}` : "Not reported"],
      ["Server state", pill(run.state)],
      ["Steps", `${run.steps_used} of ${run.max_steps} gateway calls`],
      ["Correlation", mono(run.correlation_id || "—")],
      ["Authorized by", who(run.authorized_by)],
      ["Final references", [o.proposals_created?.length ? `Proposals ${o.proposals_created.join(", ")}` : "",
        o.tasks_created?.length ? `Tasks ${o.tasks_created.join(", ")}` : "",
        o.submissions?.length ? `Submissions ${o.submissions.join(", ")}` : ""].filter(Boolean).join(" · ") || "—"],
    ]));
  }

  /** Rows of the shown run only: the runtime's trace spans every run since the page loaded. */
  paintList() {
    const since = this.since ?? (this.server ? Date.parse(this.server.created_at) : 0);
    const items = this.rows.filter((row) => row.at >= since);
    for (const inv of this.server?.invocations || []) {
      items.push({ source: "server", at: Date.parse(inv.created_at), inv });
    }
    items.sort((a, b) => a.at - b.at);
    mount(this.listEl, items.length ? items.map((row) => this.row(row)) : h("li", { class: "empty-inline" }, "Nothing has run yet."));
  }

  row(row) {
    const time = new Date(row.at).toLocaleTimeString();
    if (row.inv) {
      const i = row.inv;
      return h("li", { class: `tl tl-${i.status.toLowerCase()} insp-server` },
        h("div", { class: "tl-head" }, h("span", { class: "src src-server" }, "server"), h("span", { class: "tl-seq" }, `#${i.seq}`),
          h("code", {}, i.tool), pill(i.status), i.error_code ? h("code", { class: "t-block" }, i.error_code) : null,
          h("span", { class: "hint" }, `${i.agent_name} · ${i.duration_ms} ms · v${i.loan_version ?? "—"} · ${time}`)),
        h("details", {}, h("summary", {}, "Inputs and result"),
          h("pre", { class: "json" }, JSON.stringify(i.arguments, null, 2)), h("pre", { class: "json" }, JSON.stringify(i.result, null, 2)),
          i.audit_event_id ? h("p", { class: "hint" }, "Audit event ", mono(i.audit_event_id)) : null));
    }
    if (row.record) {
      const r = row.record;
      const label = r.kind === "consent" ? `Consent for ${r.peerLabel || r.peerOrigin}: ${r.decision}` : `Confirmation (${r.action}): ${r.decision}`;
      return h("li", { class: `tl tl-${r.decision === "declined" || r.decision === "decline" ? "refused" : "succeeded"}` },
        h("div", { class: "tl-head" }, h("span", { class: "src" }, "browser"), h("strong", {}, label), h("span", { class: "hint" }, time)),
        r.requestText ? h("p", { class: "hint" }, `Request shown on the card: “${r.requestText}”`) : null);
    }
    const ev = row.ev;
    const ms = ev.durationMs !== undefined ? ` · ${Math.round(ev.durationMs)} ms` : "";
    const failed = ev.status === "error";
    const cls = `tl ${failed ? "tl-failed" : ev.phase === "end" ? "tl-succeeded" : "tl-pending"}`;
    const head = (...parts) => h("div", { class: "tl-head" }, h("span", { class: "src" }, "browser"), ...parts, h("span", { class: "hint" }, `${time}${ms}`));
    switch (ev.kind) {
      case "run":
        return h("li", { class: cls }, head(h("strong", {}, ev.phase === "start" ? "Turn started" : failed ? "Turn failed" : "Turn finished")),
          failed ? h("p", { class: "t-block" }, ev.error) : null);
      case "agent":
        return h("li", { class: cls }, head(h("strong", {}, `${ev.phase === "start" ? "Agent started" : failed ? "Agent failed" : "Agent finished"}: ${ev.agent}`),
          h("span", { class: "hint" }, `${ev.network} on ${ev.origin}`)), failed ? h("p", { class: "t-block" }, ev.error) : null);
      case "model_call": {
        const kind = ev.phase === "start" ? "" : ev.mock ? "mock / scripted (not a model)" : ev.verifiedReal ? `verified model reply (${ev.respModel})` : "unverified reply";
        return h("li", { class: cls }, head(h("strong", {}, ev.phase === "start" ? "Model call" : "Model reply"), h("code", {}, ev.model || "?"),
          h("span", { class: "hint" }, `router ${ev.routerHost || "?"}${kind ? ` · ${kind}` : ""}`)),
          ev.phase === "end" && !failed ? h("p", { class: "hint" }, ev.toolCalls?.length ? `Requested tools: ${ev.toolCalls.join(", ")}` : `Text reply (${ev.contentChars} characters)`) : null,
          failed ? h("p", { class: "t-block" }, ev.error) : null);
      }
      case "tool":
        return h("li", { class: cls }, head(h("strong", {}, ev.phase === "start" ? "Tool call" : failed ? "Tool error" : "Tool result"), h("code", {}, ev.tool),
          h("span", { class: "hint" }, `${ev.toolKind || ""} on ${ev.origin || ""}`)),
          h("details", {}, h("summary", {}, ev.phase === "start" ? "Inputs" : "Result"),
            h("pre", { class: "json" }, ev.phase === "start" ? JSON.stringify(ev.args ?? {}, null, 2) : (ev.error || ev.resultPreview || ""))));
      case "remote_fetch":
        return h("li", { class: cls }, head(h("strong", {}, ev.phase === "start" ? "Partner discovery" : failed ? "Partner discovery refused" : "Partner network resolved"),
          h("span", { class: "hint" }, ev.peerOrigin)),
          ev.phase === "start" ? h("p", { class: "hint" }, ev.url) : failed ? h("p", { class: "t-block" }, ev.error)
            : h("p", { class: "hint" }, `${ev.brand || ""} · network ${ev.network} · manifest ${ev.fetchedUrls?.manifest || ""} · definition ${ev.fetchedUrls?.hocon || ""}`));
      case "remote_call":
        return h("li", { class: cls }, head(h("strong", {}, ev.phase === "start" ? "Partner network running in this browser" : failed ? "Partner network failed" : "Partner replied"),
          h("span", { class: "hint" }, `${ev.network || ""} from ${ev.peerOrigin}`)),
          h("p", { class: failed ? "t-block" : "hint" }, ev.phase === "start" ? `Request: “${(ev.requestPayload?.user_message?.text || "").slice(0, 140)}”` : (ev.error || (ev.responsePreview || "").slice(0, 300))));
      case "consent":
        return h("li", { class: "tl tl-refused" }, head(h("strong", {}, `Partner not contacted: ${ev.peerOrigin}`), h("span", { class: "hint" }, ev.decision)));
      default:
        return h("li", { class: "tl tl-refused" }, head(h("strong", {}, ev.kind.replace(/_/g, " ")), h("span", { class: "hint" }, ev.reason || ev.message || "")));
    }
  }
}
