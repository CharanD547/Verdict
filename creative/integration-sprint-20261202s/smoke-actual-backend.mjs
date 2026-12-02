// Read-only smoke against an explicitly selected real synthetic backend; creates an isolated synthetic session only.
// Never prints session/token/tenant/principal identifiers and never approves, proposes, evaluates, uploads, pays, delivers, or funds.
import assert from "node:assert/strict";

const rawBase = process.env.MORTGAGE_API || "http://127.0.0.1:8000";
const base = rawBase.replace(/\/+$/, "");
const u = new URL(base);
if (u.username || u.password) throw new Error("API URL must not contain credentials.");
const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
if (!(host === "localhost" || host === "127.0.0.1" || host === "::1")) throw new Error("MORTGAGE_API must be loopback/local.");
if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("MORTGAGE_API must be HTTP(S).");
if (u.search || u.hash) throw new Error("MORTGAGE_API must not contain query/fragment.");
const loan = "loan-demo-001";

async function json(path, { token, method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "omit", cache: "no-store", redirect: "error" });
  const text = await response.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { throw new Error(`Invalid JSON from ${path}`); } }
  if (!response.ok) { const error = new Error(`HTTP ${response.status} ${path}`); error.status = response.status; throw error; }
  return data;
}

const health = await json("/healthz");
assert.equal(health.status, "alive");
const ready = await json("/readyz");
assert.equal(ready.status, "ready");
let worker = { status: "unavailable" };
try { worker = await json("/healthz/worker"); } catch { /* independent blocker; no claim worker is healthy */ }
const created = await json("/v1/demo/sessions", { method: "POST", body: {} });
assert.ok(created.session_id && Array.isArray(created.identities));
assert.notEqual(created.synthetic, false);
const human = created.identities.find((i) => i.token && i.base_id === "closer-ana") || created.identities.find((i) => i.token);
assert.ok(human?.token && human.kind === "human");
const token = human.token; // in-memory only
const me = await json("/v1/me", { token });
assert.equal(me.kind, "human");
const portfolio = await json("/v1/portfolio", { token });
assert.ok(Array.isArray(portfolio.items));
assert.notEqual(portfolio.release_allowed, true);
const loanView = await json(`/v1/loans/${encodeURIComponent(loan)}`, { token });
assert.equal(loanView.loan_id, loan);
assert.equal(loanView.release_allowed, false);
assert.notEqual(loanView.funding_available, true);
assert.notEqual(loanView.demo_mode, false);
let cure = { status: "not_checked" };
try {
  const preview = await json(`/v1/loans/${encodeURIComponent(loan)}/correction-preview`, { token });
  assert.ok(!/"(?:release_allowed|funding_available)"\s*:\s*true/.test(JSON.stringify(preview)));
  cure = { status: "available", expected_version: preview.expected_version, suggested_op_count: Array.isArray(preview.suggested_ops) ? preview.suggested_ops.length : null };
} catch (error) {
  if (error.status !== 422) throw error;
  cure = { status: "warn_current_evaluation_required", no_synthetic_fallback: true };
}
const proposals = await json(`/v1/loans/${encodeURIComponent(loan)}/proposals`, { token });
assert.ok(Array.isArray(proposals.items));
assert.ok(proposals.items.every((p) => p.release_allowed !== true && p.funding_available !== true));
const audit = await json(`/v1/loans/${encodeURIComponent(loan)}/audit/verify`, { token });
assert.notEqual(audit.valid, false);

console.log(JSON.stringify({
  kind: "REAL_BACKEND_READ_ONLY_SMOKE_PASS",
  real_synthetic_backend: true,
  not_isolated_fixture: true,
  production: false,
  health: health.status,
  ready: ready.status,
  worker_status: worker.status || "see-server",
  session_created: true,
  no_identifiers_or_tokens_printed: true,
  me_kind: me.kind,
  portfolio_items: portfolio.items.length,
  portfolio_release_allowed: portfolio.release_allowed === false ? false : "not-asserted",
  loan_release_allowed: false,
  loan_demo_mode: loanView.demo_mode === true,
  readiness: loanView.readiness || "see-server",
  cure,
  pending_review_count: proposals.items.filter((p) => p.status === "PENDING_REVIEW").length,
  no_local_approve_reject: true,
  audit_valid: audit.valid === true ? true : "see-server",
  funding: "NEVER AVAILABLE"
}, null, 2));
