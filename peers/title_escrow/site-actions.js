// Registers Keystone's page operations with the agent runtime, for Keystone's own
// staff using the assistant on this page. Each wraps the page object or the store, so the
// assistant and the page's buttons share one set of rules.
import { App } from "./js/portal.js";
import { PortalStore } from "./js/store.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "list_fee_requests",
      description: "Read the fee revision requests assigned to Keystone and whether someone is signed in. Call it before answering about requests, and again in each turn that needs it.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });
    actions.register({
      name: "get_fee_revision",
      description: "Read what Keystone's invoice would submit for one request: the permitted fields and their values. Changes nothing. Use a task_id from website_list_fee_requests.",
      effect: "read",
      inputSchema: SiteActions.taskSchema(),
      execute: async (args) => {
        const ready = await PortalStore.prepare(args.task_id);
        return ready.ok ? { ok: true, task_id: ready.task.task_id, loan_ref: ready.task.loan_ref, fields: ready.fields } : ready;
      },
    });
    actions.register({
      name: "submit_fee_revision",
      description: "Submit Keystone's fee revision for one request to the lender's control plane, under Keystone's identity. Call website_get_fee_revision first. The browser asks the user to confirm. Returns the submission receipt.",
      effect: "irreversible",
      inputSchema: SiteActions.taskSchema(),
      execute: (args) => App.page.submitEvidence(args),
    });
  }

  static taskSchema() {
    return {
      type: "object",
      additionalProperties: false,
      required: ["task_id"],
      properties: { task_id: { type: "string", minLength: 1, maxLength: 80, description: "The lender's task id." } },
    };
  }
}

export const registerActions = SiteActions.registerActions;
