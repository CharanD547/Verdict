// The one human-authorized agent run the browser network acts under.
//
// The run credential lives only in this module's memory: never in storage, the URL, the
// network definition, a partner request or an invocation record. Website actions call the
// control plane's capability gateway with it; the gateway enforces scope, permission and
// expected version, and records every call. Cancelling revokes the credential server-side.

import { Api, apiBase, newKey } from "../api.js";
import { Inference } from "./inference.js";

const TERMINAL = new Set(["COMPLETED", "FAILED", "CANCELLED", "BLOCKED", "STALE"]);
const listeners = new Set();
let active = null; // { runId, runToken, loanId, externalRef, networkDigest, startedAt, cancelled }
let trace = null;
const api = new Api({ base: apiBase() });

export const binding = {
  get active() { return active ? { ...active, runToken: undefined } : null; },

  bind(run, token, extra = {}) {
    active = { runId: run.run_id, runToken: token, loanId: run.loan_id, startedAt: Date.now(), cancelled: false, ...extra };
    Inference.allow();
    emit();
  },

  /**
   * End the tab's hold on the run and drop its credential. A person ending the run also stops
   * the model request in flight; a run the policy ended may still explain why, without tools.
   */
  release(reason = "released", { stopInference = true } = {}) {
    if (!active) return;
    const stopped = stopInference
      ? Inference.stop(`The agent run was ${reason}, so its model request was stopped. Send a new message to continue without it.`)
      : 0;
    active = { ...active, runToken: null, cancelled: true, releasedReason: reason, inferenceStopped: stopped };
    emit();
  },

  clear() { active = null; emit(); },

  setTrace(bus) { trace = bus; },

  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  /**
   * The agent whose tool call is running: the parent agent span of the newest running
   * `website_<tool>` span in the runtime's own trace. Attribution only, never authority.
   */
  callingAgent(tool) {
    if (!trace) return "browser-network";
    const spans = [...trace.spans.values()];
    const call = spans.filter((s) => s.kind === "tool" && s.status === "running" && s.tool === `website_${tool}`).pop();
    const agent = call && trace.spans.get(call.parent);
    return (agent && agent.agent) || "browser-network";
  },

  /**
   * Run one gateway capability for the bound run and turn the server receipt into an
   * action result. Refusals come back as {ok:false, reason} and never throw.
   */
  /**
   * Advance an Offline Automation run with the bound credential. The engine runs server-side
   * through the same gateway; this call carries no model, key or prompt.
   */
  async advance(body = {}) {
    if (!active || !active.runToken) throw new Error("No offline automation run is bound in this tab.");
    try {
      const out = await api.advanceAutomation(active.runId, active.runToken, body);
      if (TERMINAL.has(out.run_state)) binding.release(out.run_state.toLowerCase(), { stopInference: false });
      else emit();
      return out;
    } catch (err) {
      if (err.status === 401) binding.release("credential revoked", { stopInference: false });
      throw err;
    }
  },

  async invoke(tool, args, context = {}) {
    if (!active || !active.runToken) {
      return { ok: false, reason: active?.cancelled
        ? "This agent run was cancelled or released. Nothing ran. Authorize a new run in the Agents tab."
        : "No agent run is authorized. Nothing ran. The user must authorize a coordinator run in the Agents tab first." };
    }
    const key = String(context.requestId || newKey("act")).replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 120);
    try {
      const receipt = await api.invokeCapability(active.runId, active.runToken,
        { tool, agent: binding.callingAgent(tool), arguments: args }, key);
      emit();
      const ok = receipt.status === "SUCCEEDED";
      const out = { ok, status: receipt.status, invocation_id: receipt.invocation_id, seq: receipt.seq,
        loan_version: receipt.loan_version, run_state: receipt.run_state, result: receipt.result };
      if (!ok) {
        out.error_code = receipt.error_code;
        out.reason = receipt.result?.message || receipt.error_code || "Refused by the control plane. Nothing changed.";
      }
      return out;
    } catch (err) {
      emit();
      if (err.status === 401) {
        binding.release("credential revoked", { stopInference: false });
        return { ok: false, reason: "The run credential is no longer valid (the run was cancelled, finished or expired). Nothing ran." };
      }
      if (err.code === "RUN_TERMINAL") {
        binding.release(err.details?.state || "terminal", { stopInference: false });
        return { ok: false, reason: `The run is ${err.details?.state || "finished"}. Nothing ran.` };
      }
      return { ok: false, reason: `${err.code || err.kind}: ${err.message}` };
    }
  },
};

function emit() {
  for (const fn of listeners) {
    try { fn(binding.active); } catch (e) { console.error(e); }
  }
}
