// Registers Harborline's page operations with the agent runtime, for Harborline's own
// staff using the assistant on this page. Each wraps the page object or the store, so the
// assistant and the page's buttons share one set of rules.
import { App } from "./js/portal.js";
import { PortalStore } from "./js/store.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "list_binder_requests",
      description: "Read the binder requests assigned to Harborline and whether someone is signed in. Call it before answering about requests, and again in each turn that needs it.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });
    actions.register({
      name: "get_binder_evidence",
      description: "Read what Harborline's policy record would submit for one request: the permitted fields and their values. Changes nothing. Use a task_id from website_list_binder_requests.",
      effect: "read",
      inputSchema: SiteActions.taskSchema(),
      execute: async (args) => {
        const ready = await PortalStore.prepare(args.task_id);
        return ready.ok ? { ok: true, task_id: ready.task.task_id, loan_ref: ready.task.loan_ref, fields: ready.fields } : ready;
      },
    });
    actions.register({
      name: "submit_binder_evidence",
      description: "Submit Harborline's binder evidence for one request to the lender's control plane, under Harborline's identity. Call website_get_binder_evidence first. The browser asks the user to confirm. Returns the submission receipt.",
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
