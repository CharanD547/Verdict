// Isolated sandbox session: one synthetic tenant per browser tab session. Tokens live in
// sessionStorage only (never localStorage, URLs or logs) and expire server-side after 24 hours.

const KEY = "mortgage.workspace.session.v1";

export const ROLE_LABEL = {
  org_admin: "Administrator", closer: "Closer", approver: "Approver", auditor: "Auditor",
  title_peer: "Title & escrow (simulated)", insurance_peer: "Insurance (simulated)",
};

export const session = {
  data: null,
  listeners: new Set(),

  restore() {
    try {
      const raw = sessionStorage.getItem(KEY);
      const d = raw ? JSON.parse(raw) : null;
      if (d && new Date(d.expires_at).getTime() > Date.now()) this.data = d;
      else sessionStorage.removeItem(KEY);
    } catch { this.data = null; }
    return this.data;
  },

  start(created) {
    const humans = created.identities.filter((i) => i.token);
    const first = humans.find((i) => i.base_id === "closer-ana") || humans[0];
    this.data = { mode: "demo", session_id: created.session_id, tenant_id: created.tenant_id, expires_at: created.expires_at,
      identities: humans, active: first.principal_id };
    this.save();
  },

  /** Workspace mode: the HttpOnly cookie is the session, so nothing is written to storage. */
  startWorkspace(me, expiresAt) {
    this.data = { mode: "workspace", tenant_id: me.tenant_id, expires_at: expiresAt || null,
      identities: [me], active: me.principal_id };
    for (const fn of this.listeners) fn(this.data);
  },

  get workspace() { return this.data?.mode === "workspace"; },

  save() {
    sessionStorage.setItem(KEY, JSON.stringify(this.data));
    for (const fn of this.listeners) fn(this.data);
  },

  end() {
    this.data = null;
    sessionStorage.removeItem(KEY);
    for (const fn of this.listeners) fn(null);
  },

  get active() { return this.data?.identities.find((i) => i.principal_id === this.data.active) || null; },
  token() { return session.active?.token || null; },
  use(principalId) { if (this.data) { this.data.active = principalId; this.save(); } },
  byBase(base) { return this.data?.identities.find((i) => i.base_id === base) || null; },
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
};
