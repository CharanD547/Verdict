// Registers the Closing Workspace's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action is one capability of the control plane's gateway, the same capability the
// REST API and the MCP server use. Schemas come from the gateway itself (GET
// /v1/capabilities), so no rule, amount or validation is copied here. The loan is the
// one the human authorized the run for; the model cannot name another.
import { apiBase } from "./js/api.js";
import { binding } from "./js/agent/binding.js";

/**
 * Describes the gateway's coordinator capabilities as actions the agents can call.
 */
class SiteActions {
  /**
   * The capabilities offered, in manifest order, with their runtime effect. "irreversible"
   * actions open the site's confirmation dialog before anything is sent.
   */
  static EFFECTS = {
    get_loan_summary: "read",
    list_open_findings: "read",
    list_evidence: "read",
    get_evidence_field: "read",
    calculate_closing_compliance: "write",
    prepare_evidence_request: "read",
    create_counterparty_task: "irreversible",
    list_loan_tasks: "read",
    preview_financial_correction: "read",
    create_correction_proposal: "irreversible",
    get_proposal_status: "read",
    verify_audit_receipt: "read",
  };

  /**
   * When to call each action, added to the gateway's description for the model.
   */
  static WHEN = {
    get_loan_summary: " Call it first in every turn: other calls need its version.",
    calculate_closing_compliance: " Pass expected_version from website_get_loan_summary in this turn.",
    prepare_evidence_request: " Sends nothing.",
    create_counterparty_task: " Use assignee_principal_id and finding_id from website_prepare_evidence_request. The browser asks the user to confirm.",
    preview_financial_correction: " Call it before website_create_correction_proposal and use its suggested_ops and expected_version unchanged.",
    create_correction_proposal: " The browser asks the user to confirm. The proposal then waits for a separate human approver.",
  };

  /**
   * Register every coordinator capability with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static async registerActions(actions) {
    const response = await fetch(`${apiBase()}/v1/capabilities?agent_kind=closing_coordinator`,
      { cache: "no-store", credentials: "omit" });
    if (!response.ok) {
      throw new Error(`The control plane did not list its capabilities (HTTP ${response.status}).`);
    }
    const { items } = await response.json();
    const byName = new Map(items.map((cap) => [cap.name, cap]));
    for (const [name, effect] of Object.entries(SiteActions.EFFECTS)) {
      const cap = byName.get(name);
      if (!cap) {
        throw new Error(`The control plane does not offer ${name}.`);
      }
      actions.register(SiteActions.definition(cap, effect));
    }
  }

  /**
   * Turn one gateway capability into a runtime action definition.
   *
   * :param cap: The capability as GET /v1/capabilities describes it.
   * :param effect: read, write or irreversible.
   * :return: The action definition.
   */
  static definition(cap, effect) {
    const schema = ActionSchema.from(cap.input_schema);
    const injectsLoan = Object.hasOwn(schema.properties, "loan_id");
    if (injectsLoan) {
      delete schema.properties.loan_id;
      schema.required = (schema.required || []).filter((key) => key !== "loan_id");
    }
    const note = cap.classification === "write" ? " Server-recorded write." : " Read only.";
    return {
      name: cap.name,
      description: `${cap.description}${SiteActions.WHEN[cap.name] || ""}${note}`.slice(0, 1000),
      effect,
      inputSchema: schema,
      timeoutMs: Math.min(120000, Math.max(5000, Math.round((cap.timeout_seconds || 20) * 1000) + 5000)),
      execute: (args, context) => {
        const call = injectsLoan ? { ...args, loan_id: binding.active?.loanId } : args;
        return binding.invoke(cap.name, call, context);
      },
    };
  }
}

/**
 * Converts the gateway's JSON Schema (Pydantic output) to the runtime's bounded subset:
 * resolves $ref, collapses nullable anyOf, turns const into a one-value enum, and drops
 * keywords the runtime does not validate. It never widens what the gateway accepts: the
 * gateway validates every call again with its own model.
 */
class ActionSchema {
  static KEEP = ["type", "properties", "required", "items", "enum", "minimum", "maximum", "minLength", "maxLength",
    "minItems", "maxItems", "description"];

  static from(root) {
    return ActionSchema.convert(root, root.$defs || {}, 0);
  }

  static convert(node, defs, depth) {
    if (depth > 8) {
      throw new Error("Capability schema is too deep.");
    }
    let schema = node;
    if (schema.$ref) {
      schema = { ...defs[schema.$ref.split("/").pop()], ...ActionSchema.pick(schema, ["description"]) };
    }
    if (Array.isArray(schema.anyOf)) {
      const kept = schema.anyOf.filter((option) => option.type !== "null");
      if (kept.length !== 1) {
        throw new Error("Unsupported capability schema (union).");
      }
      const nullable = kept.length < schema.anyOf.length;
      schema = { ...ActionSchema.convert(kept[0], defs, depth + 1), ...ActionSchema.pick(schema, ["description"]) };
      if (nullable) {
        schema.description = `${schema.description || ""} Omit it when there is none; null is not accepted.`.trim();
      }
    }
    if (Object.hasOwn(schema, "const")) {
      schema = { ...schema, enum: [schema.const] };
    }
    const out = ActionSchema.pick(schema, ActionSchema.KEEP);
    if (!out.type && out.enum) {
      out.type = typeof out.enum[0] === "number" ? "number" : "string";
    }
    if (out.type === "object") {
      const properties = {};
      for (const [key, value] of Object.entries(schema.properties || {})) {
        properties[key] = ActionSchema.convert(value, defs, depth + 1);
      }
      out.properties = properties;
      out.additionalProperties = false;
      if (out.required) {
        out.required = out.required.filter((key) => Object.hasOwn(properties, key));
      }
    }
    if (out.type === "array") {
      out.items = ActionSchema.convert(schema.items || {}, defs, depth + 1);
    }
    return out;
  }

  static pick(source, keys) {
    const out = {};
    for (const key of keys) {
      if (source[key] !== undefined) {
        out[key] = source[key];
      }
    }
    return out;
  }
}

export { ActionSchema, SiteActions };

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
