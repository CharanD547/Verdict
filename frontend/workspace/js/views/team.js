import { h, mount, section, table, titleCase, when, dialog, field, toast, kv, mono } from "../dom.js";
import { errorState, loading, isPermissionDenial, settledFailClosed } from "../states.js";
import { ROLE_LABEL } from "../session.js";
import { copyText } from "../clipboard.js";

// Administrator onboarding: members, invitation codes, roles. The organization itself is provisioned by the
// operator CLI (mortgage.organizations); people join by redeeming a code, never by self-registration.
const ROLES = [["closer", "Closer"], ["approver", "Approver"], ["auditor", "Auditor"]];

export async function render({ api, me, outlet, query, go, onCleanup, onPermissionDenied, registerDenialHandler }) {
  const body = h("div", { class: "stack" });
  const ctrl = new AbortController();
  let disposed = false;
  let denied = false;
  function failClosed(err) {
    if (disposed || denied) return;
    denied = true;
    ctrl.abort();
    onPermissionDenied?.();
    if (outlet.isConnected) document.title = "Closing Control";
    mount(body, errorState(err));
  }
  onCleanup?.(() => { disposed = true; ctrl.abort(); if (outlet.isConnected) document.title = "Closing Control"; });
  mount(outlet, h("div", { class: "page" },
    h("div", { class: "page-head" },
      h("div", {}, h("p", { class: "eyebrow" }, "Organization"), h("h1", {}, "Team and invitations"),
        h("p", { class: "lede-sm" }, "Roles decide what a person can do: a closer prepares and proposes, an approver decides, an auditor only reads. Nobody here can release funds.")),
      h("a", { class: "btn", href: "#/portfolio" }, "Open portfolio")),
    body));
  registerDenialHandler?.(failClosed);
  if (disposed || denied) return;

  if (me.role !== "org_admin") {
    mount(body, h("div", { class: "state state-denied" }, h("h2", {}, "Administrators only"),
      h("p", {}, "Only an organization administrator can invite staff or change roles.")));
    return;
  }

  mount(body, loading("Loading team"));
  const res = await settledFailClosed([api.organization(), api.members()], { signal: ctrl.signal, onDenied: failClosed });
  if (res.status === "denied") { failClosed(res.error); return; }
  if (res.status === "aborted" || disposed || denied || !body.isConnected) return;
  if (res.status === "rejected") { mount(body, errorState(res.error, () => go(location.hash))); return; }
  const [org, members] = res.values;

  const form = inviteForm();
  mount(body,
    query.get("welcome") ? section("You are the administrator", onboarding()) : null,
    section("Invite someone", form),
    section(`Members · ${members.items.length}`,
      table({ caption: "Organization members", columns: [
        { label: "Name", render: (m) => h("span", {}, h("strong", {}, m.display_name), m.task_scope_id ? h("span", { class: "sub" }, " · task-scoped") : null) },
        { label: "Role", render: (m) => h("span", {}, ROLE_LABEL[m.role] || titleCase(m.role)) },
        { label: "Registered", render: (m) => m.registered ? "Yes" : h("span", { class: "t-warn" }, "Invitation outstanding") },
        { label: "Active", render: (m) => m.active ? "Yes" : h("span", { class: "t-muted" }, "No") },
        { label: "Identity", tech: true, render: (m) => mono(m.principal_id) },
      ], rows: members.items, empty: "No members yet." })),
    h("details", { class: "panel" }, h("summary", {}, "Organization details"),
      kv([["Name", org.name], ["Organization ID", mono(org.tenant_id)], ["Created", when(org.created_at)]])));

  function onboarding() {
    return h("ol", { class: "steps" },
      step("01", "Invite a closer", "They create and upload the Loan Estimate and Closing Disclosure, run the checks and propose corrections."),
      step("02", "Invite a different approver", "Approval is independent: the person who proposes a correction can never approve it, so a second person must exist."),
      step("03", "Create the first loan", "A closer signs in and creates a synthetic loan, then uploads its documents."));
  }

  function step(n, title, text) {
    return h("li", { class: "step" }, h("span", { class: "step-n mono" }, n), h("h3", {}, title), h("p", { class: "hint" }, text));
  }

  function inviteForm() {
    const subject = h("input", { class: "input", required: true, maxlength: "100", placeholder: "name@example.com", autocomplete: "off" });
    const name = h("input", { class: "input", required: true, maxlength: "100", placeholder: "Alex Kim" });
    const role = h("select", { class: "select" }, ROLES.map(([v, l]) => h("option", { value: v }, l)));
    const btn = h("button", { class: "btn btn-primary", type: "submit" }, "Create invitation");
    return h("form", { class: "form-grid", onsubmit: async (e) => {
      e.preventDefault();
      if (disposed || denied || ctrl.signal.aborted) return;
      btn.disabled = true;
      try {
        const inv = await api.inviteStaff({ subject: subject.value.trim(), display_name: name.value.trim(), role: role.value });
        if (disposed || denied || ctrl.signal.aborted) return;
        await showCode(inv, { signal: ctrl.signal });
        if (disposed || denied || ctrl.signal.aborted) return;
        subject.value = ""; name.value = "";
        go(location.hash);   // re-render so the new member appears as “invitation outstanding”
      } catch (err) {
        if (isPermissionDenial(err)) { failClosed(err); return; }
        if (!disposed && !denied && !ctrl.signal.aborted) {
          toast(err.code === "SUBJECT_EXISTS" ? "That user ID already exists in this organization." : err.message, "block");
        }
      } finally { btn.disabled = false; }
    } },
    field({ label: "User ID or email", id: "inv-subject", input: subject, hint: "Who they sign in as. It is lowercased and unique in this organization." }),
    field({ label: "Display name", id: "inv-name", input: name }),
    field({ label: "Role", id: "inv-role", input: role, hint: "A closer prepares; an approver decides; an auditor reads." }),
    h("div", { class: "form-actions" }, btn));
  }
}

/** Invitation codes are shown once: the server stores only a hash. */
export function showCode(invitation, { signal = null } = {}) {
  if (signal?.aborted) return Promise.resolve("cancel");
  const code = h("input", { class: "input mono invite-code", readonly: true, value: invitation.invitation_code,
    "aria-label": "Invitation code", onclick: (e) => e.target.select() });
  const copy = h("button", { type: "button", class: "btn", onclick: async () => {
    if (signal?.aborted) return;
    if (await copyText(invitation.invitation_code, code)) { copy.textContent = "Copied"; return; }
    code.focus(); code.select();
    copy.textContent = "Copy failed";
    toast("Copy failed. The code is selected — press Ctrl+C to copy it.", "block");
  } }, "Copy code");
  return dialog({ title: "Invitation code", signal, body: h("div", { class: "stack" },
    h("p", {}, "Send this to the person you invited. It works once, expires ", when(invitation.expires_at), ", and gives them the role you chose."),
    code,
    h("div", { class: "form-actions" }, copy),
    invitation.login_subject ? kv([["User ID for signing in again", mono(invitation.login_subject)]]) : null,
    h("p", { class: "hint" }, "They open the workspace, choose “First time here? Use an invitation code”, and pick their own passphrase. Keep both parts: the user ID is what they sign in with next time.")),
  actions: [{ label: "Done", value: "done", submit: true }] });
}
