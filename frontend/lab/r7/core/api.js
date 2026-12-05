// Same-origin client for the documented workspace API. The browser holds only
// the server's HTTP-only cookie; nothing about identity is stored here.
const BASE = "/v1";

export class ApiError extends Error {
  constructor(status, payload) {
    super(payload?.message || `Request failed (${status})`);
    this.status = status;
    this.code = payload?.code || (status === 401 ? "UNAUTHENTICATED" : null);
    this.correlation = payload?.correlation_id || null;
    this.details = payload?.details || null;
  }
}

let lastRequestId = 0;

async function call(method, path, { body, idempotency } = {}) {
  const headers = { Accept: "application/json" };
  if (method !== "GET") headers["X-Verdict-Request"] = "1";
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotency) headers["Idempotency-Key"] = idempotency;
  if (method !== "GET") lastRequestId += 1;

  let response;
  try {
    response = await fetch(BASE + path, {
      method,
      credentials: "same-origin",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    const offline = new ApiError(0, {
      code: "WORKSPACE_UNAVAILABLE",
      message: "The local workspace is not reachable on this origin.",
    });
    offline.cause = error;
    throw offline;
  }

  const text = await response.text();
  let payload = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = { raw: text }; }
  }
  if (!response.ok) throw new ApiError(response.status, payload);
  return payload;
}

export const api = {
  probe: () => call("GET", "/me"),
  me: () => call("GET", "/me"),
  organization: () => call("GET", "/organization"),
  login: (body) => call("POST", "/session/login", { body }),
  logout: () => call("POST", "/session/logout", { body: {} }),
  acceptInvitation: (body) => call("POST", "/invitations/accept", { body }),
  dashboard: () => call("GET", "/dashboard"),
  loans: ({ q = "", readiness = "", limit = 12, cursor = "" } = {}) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (readiness) query.set("readiness", readiness);
    if (cursor) query.set("cursor", cursor);
    query.set("limit", String(limit));
    return call("GET", `/loans?${query.toString()}`);
  },
  loan: (id) => call("GET", `/loans/${id}`),
  createLoan: (body) => call("POST", "/loans", { body, idempotency: key("loan") }),
  evaluations: (id) => call("GET", `/loans/${id}/evaluations`),
  evaluation: (evaluationId) => call("GET", `/evaluations/${evaluationId}`),
  evaluate: (id, body) => call("POST", `/loans/${id}/evaluations`, { body, idempotency: key("eval") }),
  uploadArtifact: (id, body) => call("POST", `/loans/${id}/artifacts`, { body, idempotency: key("artifact") }),
  requestTask: (id, body) => call("POST", `/loans/${id}/counterparty-invitations`, { body, idempotency: key("task") }),
  taskKind: (kind) => call("GET", `/task-kinds/${kind}`),
  assignedTasks: () => call("GET", "/assigned-tasks"),
  loanStatus: (id) => call("GET", `/loans/${id}/status`),
  correctionPreview: (id) => call("GET", `/loans/${id}/correction-preview`),
  proposals: (id) => call("GET", `/loans/${id}/proposals`),
  createProposal: (id, body) => call("POST", `/loans/${id}/proposals`, { body, idempotency: key("proposal") }),
  proposal: (proposalId) => call("GET", `/proposals/${proposalId}`),
  decide: (proposalId, body) => call("POST", `/proposals/${proposalId}/decisions`, { body, idempotency: key("decision") }),
  approvals: () => call("GET", "/approvals"),
  tasks: (id) => call("GET", `/loans/${id}/tasks`),
  task: (taskId) => call("GET", `/tasks/${taskId}`),
  submitTask: (taskId, body) => call("POST", `/tasks/${taskId}/submissions`, { body, idempotency: key("submission") }),
  audit: (id) => call("GET", `/loans/${id}/audit`),
  verifyAudit: (id) => call("GET", `/loans/${id}/audit/verify`),
  members: () => call("GET", "/organization/members"),
  inviteMember: (body) => call("POST", "/organization/invitations", { body }),
  patchMember: (principalId, body) => call("PATCH", `/organization/members/${principalId}`, { body }),
  resetMember: (principalId) => call("POST", `/organization/members/${principalId}/reset`, { body: {} }),
  queue: ({ readiness = "", mine = false, limit = 8 } = {}) => {
    const query = new URLSearchParams({ limit: String(limit) });
    if (readiness) query.set("readiness", readiness);
    if (mine) query.set("mine", "true");
    return call("GET", `/queue?${query.toString()}`);
  },
};

export function key(prefix) {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${lastRequestId}-${random}`;
}
