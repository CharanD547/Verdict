import { api, ApiError, key } from "../api.js";
import { store, saveDraft, clearDraft, applyTheme, applySystem, signOut } from "../state.js";
import {
  esc, qs, qsa, badge, spinner, skeleton, empty, field, select, toast, openDialog,
  tabs, wireTabs, errorPanel,
} from "../components.js";
import {
  money, percent, shortDate, dateTime, ago, titleCase, readinessLabel, toMinor, dollarsInput,
} from "../format.js";
import { viewport } from "../viewport.js";
import { wireRetry, updateCounts } from "../ui.js";
import { role, actions, can, canLoans, canTasks, canApprovals, canAudit, canOrg, canCreateLoan } from "../permissions.js";

async function viewSettings() {
  viewport.innerHTML = skeleton(3);
  const canManage = canOrg();
  let members = null;
  if (canManage) {
    try { members = await api.members(); } catch (error) { members = { error }; }
  }
  const organization = store.organization || {};
  viewport.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1><p>${esc(organization.name || "Organisation")} · ${esc(titleCase(role()))}</p></div></div>
    <div class="split">
      <div>
        <section class="card">
          <div class="card__head"><div><h2>Layout system</h2><p>One workspace, three compositions.</p></div></div>
          <div class="field"><label for="system">Layout</label>
            <select id="system">${[["a", "Institutional ledger · rail and rows"], ["b", "Precision platform · instrument bar and split panes"], ["c", "Architectural evidence · plate strip and plates"]].map(([id, label]) => `<option value="${id}" ${store.system === id ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>
            <p class="hint">Changes navigation, hierarchy, density and component shape. Behaviour and permissions are identical.</p></div>
          <div class="field"><label for="theme">Typography</label>
            <select id="theme">${["editorial", "architectural", "precision"].map((theme) => `<option value="${theme}" ${store.theme === theme ? "selected" : ""}>${esc(titleCase(theme))}</option>`).join("")}</select>
            <p class="hint">Type and colour only.</p></div>
        </section>
        <section class="card">
          <div class="card__head"><div><h2>Session</h2><p>Your browser holds an HTTP-only cookie; nothing about you is in local storage.</p></div></div>
          <div class="list-row"><div class="list-row__main"><strong>${esc(store.me?.display_name || "")}</strong><span>${esc(titleCase(role()))} · ${esc(store.me?.principal_id || "")}</span></div>${badge("Signed in", "ok")}</div>
          <div class="page-head__actions" style="margin-top:16px"><button class="button button--danger" data-signout>Sign out</button></div>
        </section>
      </div>
      <div>
        <section class="card">
          <div class="card__head"><div><h2>Members</h2><p>Staff accounts and roles.</p></div></div>
          ${!canManage ? `<div class="notice"><h3>Administrators only</h3><p>Your role cannot read the member directory. Ask an organisation administrator.</p></div>`
            : members?.error ? errorPanel(members.error, { retry: "Retry" })
            : `<table class="table table--compact"><thead><tr><th>Member</th><th>Role</th><th>State</th></tr></thead>
               <tbody>${(members?.items || []).map((member) => `<tr><td>${esc(member.display_name || member.subject)}<div class="small muted mono">${esc(member.subject || "")}</div></td>
                 <td>${esc(titleCase(member.role))}</td><td>${badge(member.active === false ? "Inactive" : "Active", member.active === false ? "danger" : "ok")}</td></tr>`).join("") || `<tr><td colspan="3" class="small muted">No members returned.</td></tr>`}</tbody></table>`}
        </section>
        ${canManage ? `<section class="card"><div class="card__head"><div><h2>Invite a teammate</h2><p>The code is shown once; deliver it yourself.</p></div></div>
          <div class="field"><label for="invite-subject">Subject</label><input id="invite-subject" placeholder="closer-two"></div>
          <div class="field"><label for="invite-name">Display name</label><input id="invite-name" placeholder="Synthetic Closer"></div>
          <div class="field"><label for="invite-role">Role</label><select id="invite-role"><option>closer</option><option>approver</option><option>auditor</option><option>org_admin</option></select></div>
          <button class="button button--primary" data-invite>Create invitation</button>
          <div id="invite-output" role="status" aria-live="polite" style="margin-top:14px"></div></section>` : ""}
      </div>
    </div>`;

  qs("#theme").addEventListener("change", (event) => applyTheme(event.target.value));
  qs("#system").addEventListener("change", (event) => applySystem(event.target.value));
  qs("[data-signout]")?.addEventListener("click", () => openDialog({
    title: "Sign out?", body: "<p>The server revokes this session.</p>", confirmLabel: "Sign out", tone: "danger",
    onConfirm: async () => { await signOut(); location.href = "signin.html?signedout=1"; },
  }));
  qs("[data-invite]")?.addEventListener("click", async () => {
    const output = qs("#invite-output");
    output.innerHTML = spinner("Creating invitation");
    try {
      const result = await api.inviteMember({
        subject: qs("#invite-subject").value.trim(),
        display_name: qs("#invite-name").value.trim(),
        role: qs("#invite-role").value,
      });
      output.innerHTML = `<div class="notice notice--ok"><h3>Invitation created</h3>
        <p>Give this code to the member through a trusted channel. It is single-use and expires.</p>
        <p class="mono" style="font-size:1rem">${esc(result.invitation_code || "")}</p>
        <p class="small muted">Tenant ${esc(result.tenant_id || "")} · subject ${esc(result.subject || qs("#invite-subject").value)}</p></div>`;
    } catch (error) {
      output.innerHTML = errorPanel(error);
    }
  });
}

export { viewSettings };
