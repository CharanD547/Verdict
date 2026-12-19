// Regression: a loan.read permission denial on the workspace dashboard must replace loan data with
// a curated, accessible "access restricted" state that points to an administrator. The raw server
// error is never rendered, authorization stays server-side, and a genuine 404 is not a denial.

import assert from "node:assert/strict";
import test from "node:test";

// ---- minimal DOM: enough for dom.js/states.js/dashboard.js to build and mount real nodes ----------
class Node {}
class TextNode extends Node {
  constructor(text) { super(); this.nodeType = 3; this.parent = null; this._text = String(text); }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }
  get isConnected() { return !!this.parent?.isConnected; }
  remove() { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.parent = null; } }
}
class Element extends Node {
  constructor(tag) {
    super();
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this.attributes = {};
    this._listeners = {};
    this._className = "";
    this.dataset = {};
    this.style = { setProperty(k, v) { this[k] = v; } };
    this.hidden = false;
    this.value = "";
    this._rooted = false;
    const classes = () => new Set(this._className.split(/\s+/).filter(Boolean));
    const sync = () => { this._className = [...classes()].join(" "); this.attributes.class = this._className; };
    this.classList = {
      add: (...n) => { const s = classes(); n.forEach((x) => s.add(x)); this._className = [...s].join(" "); this.attributes.class = this._className; },
      remove: (...n) => { const s = classes(); n.forEach((x) => s.delete(x)); this._className = [...s].join(" "); this.attributes.class = this._className; },
      contains: (x) => classes().has(x),
      toggle: (x, force) => { const s = classes(); const on = force === undefined ? !s.has(x) : !!force; on ? s.add(x) : s.delete(x); sync(); return on; },
    };
  }
  get className() { return this._className; }
  set className(v) { this._className = String(v ?? ""); this.attributes.class = this._className; }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === "class") this._className = String(v); if (k === "value") this.value = String(v); if (k === "hidden") this.hidden = true; }
  getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; }
  removeAttribute(k) { delete this.attributes[k]; }
  addEventListener(k, fn) { (this._listeners[k] ||= []).push(fn); }
  dispatchEvent(ev) { for (const fn of this._listeners[ev.type] || []) fn(ev); }
  showModal() { this.open = true; }
  close(val) { this.open = false; if (val !== undefined) this.returnValue = val; this.dispatchEvent({ type: "close" }); }
  append(...nodes) {
    for (const n of nodes.flat(Infinity)) {
      if (n === null || n === undefined || n === false) continue;
      if (n instanceof Node) { n.remove(); n.parent = this; this.children.push(n); }
      else this.append(new TextNode(n));
    }
  }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.children.find((c) => c instanceof Element) || null; }
  get textContent() { return this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; if (v !== "" && v !== null && v !== undefined) this.append(new TextNode(v)); }
  get isConnected() { return this._rooted || !!this.parent?.isConnected; }
  remove() { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.parent = null; } }
  querySelector(selector) {
    const matches = (el) => {
      if (selector.startsWith(".")) return el.classList.contains(selector.slice(1));
      if (selector.startsWith("#")) return el.getAttribute("id") === selector.slice(1);
      return el.tagName === selector.toUpperCase();
    };
    const walk = (el) => {
      for (const c of el.children) {
        if (!(c instanceof Element)) continue;
        if (matches(c)) return c;
        const found = walk(c);
        if (found) return found;
      }
      return null;
    };
    return walk(this);
  }
  querySelectorAll() { return []; }
  focus() {}
  scrollIntoView() {}
  closest(sel) {
    let cur = this;
    while (cur) { if (cur.tagName === sel.toUpperCase()) return cur; cur = cur.parent; }
    return null;
  }
}

const body = new Element("body");
body._rooted = true;
const root = new Element("html");
root._rooted = true;
root.dataset = {};
globalThis.document = {
  title: "",
  body,
  documentElement: root,
  createElement: (tag) => new Element(tag),
  createTextNode: (text) => new TextNode(text),
  getElementById: () => null,
  querySelector: () => null,
  addEventListener() {},
  removeEventListener() {},
};
globalThis.Node = Node;
globalThis.Element = Element;
globalThis.HTMLElement = Element;
globalThis.location = { hash: "", search: "", pathname: "/workspace/", origin: "http://127.0.0.1:8100", assign() {} };
globalThis.history = { replaceState() {} };
globalThis.window = { addEventListener() {} };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.ResizeObserver = class { observe() {} };
// Dashboard imports app.js, whose module scope starts app.init(). Keep it suspended at its first
// fetch so importing the view has no shell side effects in Node.
globalThis.fetch = () => new Promise(() => {});

// Capture the dashboard/Freshness intervals so no timer keeps the test process alive.
const realSetInterval = globalThis.setInterval;
const realClearInterval = globalThis.clearInterval;
const intervals = [];
globalThis.setInterval = (fn, ms, ...args) => {
  if (ms === 5000 || ms === 20000) {
    const rec = { fn, ms, cleared: false };
    intervals.push(rec);
    return rec;
  }
  return realSetInterval(fn, ms, ...args);
};
globalThis.clearInterval = (id) => {
  if (id && typeof id === "object" && "fn" in id) { id.cleared = true; return; }
  return realClearInterval(id);
};

const { Api, ApiError } = await import("../../frontend/workspace/js/api.js");
const { dashboardAccessDeniedGuidance, formatErrorGuidance } = await import("../../frontend/workspace/js/views/ledger-model.js");
const { render } = await import("../../frontend/workspace/js/views/dashboard.js");

async function flushMicrotasks(turns = 12) {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
}
function freshOutlet() {
  intervals.length = 0;
  const outlet = document.createElement("main");
  body.append(outlet);
  return outlet;
}
function allElements(node) {
  const found = [];
  const walk = (el) => { for (const c of el.children) if (c instanceof Element) { found.push(c); walk(c); } };
  walk(node);
  return found;
}
function autoRefresh() {
  const rec = intervals.find((r) => r.ms === 20000 && !r.cleared);
  assert.ok(rec, "the dashboard schedules a 20-second refresh");
  return rec.fn;
}
const me = { role: "org_admin", principal_id: "principal:admin@ses-abc", actions: ["loan.read", "artifact.upload"], loan_scope: ["*"] };
const DENIED = () => new ApiError({ kind: "forbidden", status: 403, code: "FORBIDDEN",
  message: "secret denial details from the server", correlationId: "cid-secret",
  details: { action: "loan.read", principal: "principal:admin@ses-abc" } });
const dashboardData = {
  loan_count: 1, held_count: 1, pending_approvals: [], total_cure_shortfall_minor: 49500,
  required_cures: [{ loan_id: "loan-42", version: 2, external_ref: "SYN-SECRET-0042", required_cure_minor: 49500, cure_credit_minor: 0, cure_shortfall_minor: 49500 }],
  outstanding_tasks: [], open_findings: [], recent_events: [{ event_type: "HELD", loan_id: "loan-42", loan_version: 2, actor_ref: "principal:closer@ses-abc", occurred_at: new Date().toISOString() }],
  agent_runs: [], by_readiness: { HELD: 1 }, open_blocking_finding_count: 1,
};
const queueData = { items: [], has_more_loans: false };

test("denial guidance is static, readable, and points to an administrator", () => {
  const g = dashboardAccessDeniedGuidance();
  assert.equal(g.variant, "denied");
  assert.match(g.title, /access is restricted/i);
  assert.match(g.message, /permission to view loans/i);
  assert.match(g.hint, /administrator/i);
  const f = formatErrorGuidance(DENIED());
  assert.equal(f.variant, "denied");
  assert.equal(f.retryLabel, null);
  assert.equal(JSON.stringify(f).includes("secret denial"), false);
  assert.equal(JSON.stringify(f).includes("proposal.create"), false);
  assert.match(f.hint, /administrator/i);
});

test("ApiError treats 403 and masked loan 404 as denial, but a plain 404 is not a denial", async () => {
  assert.equal(DENIED().permissionDenied, true);
  assert.equal(new ApiError({ kind: "not_found", status: 404 }).permissionDenied, false);
  assert.equal(new ApiError({ kind: "not_found", status: 404, maskedLoan: true }).permissionDenied, true);

  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    const masked = String(url).includes("/v1/loans/");
    return {
      ok: false, status: 404, statusText: "Not Found",
      headers: { get: () => null },
      text: async () => JSON.stringify(masked
        ? { code: "NOT_FOUND", message: "loan not found" }
        : { code: "NOT_FOUND", message: "route missing" }),
    };
  };
  const api = new Api({ base: "" });
  await assert.rejects(api.loan("loan-42"), (err) => err.permissionDenied === true);
  await assert.rejects(api.dashboard(), (err) => err.permissionDenied === false);
  assert.equal(calls.length, 2);
  globalThis.fetch = () => new Promise(() => {});
});

test("a dashboard permission denial replaces data with curated guidance and stops polling", async () => {
  const outlet = freshOutlet();
  let deniedCb = 0;
  let clearedCb = 0;
  const api = {
    dashboard: async () => { throw DENIED(); },
    queue: async () => queueData,
    portfolio: async () => ({ items: [], has_more_loans: false }),
  };
  await render({ api, me, outlet, onCleanup: () => {}, onPermissionDenied: () => { deniedCb += 1; }, onClearBadges: () => { clearedCb += 1; } });
  const text = outlet.textContent;
  assert.match(text, /Loan access is restricted/);
  assert.match(text, /Contact an administrator/);
  for (const leaked of ["secret denial", "cid-secret", "FORBIDDEN", "SYN-SECRET-0042", "loan-42", "proposal.create"]) {
    assert.equal(text.includes(leaked), false, `denied state must not render ${leaked}`);
  }
  const alert = allElements(outlet).find((el) => el.getAttribute("role") === "alert");
  assert.ok(alert, "a role=alert state is rendered");
  assert.equal(deniedCb, 1);
  assert.equal(document.title, "Closing Control");
  assert.equal(intervals.filter((r) => r.ms === 20000).every((r) => r.cleared), true);
  assert.equal(intervals.filter((r) => r.ms === 5000).every((r) => r.cleared), true);
  await flushMicrotasks();
  assert.equal(outlet.textContent.includes("secret denial"), false);
});

test("an authorized dashboard still renders server data, then clears it on a later denial", async () => {
  const outlet = freshOutlet();
  let denied = false;
  const api = {
    dashboard: async () => { if (denied) throw DENIED(); return dashboardData; },
    queue: async () => queueData,
    portfolio: async () => ({ items: [{ loan_id: "loan-42", external_ref: "SYN-SECRET-0042", allowed_actions: ["UPLOAD_ARTIFACT"] }], has_more_loans: false }),
  };
  let deniedCb = 0;
  await render({ api, me, outlet, onCleanup: () => {}, onPermissionDenied: () => { deniedCb += 1; } });
  assert.match(outlet.textContent, /SYN-SECRET-0042/);
  assert.equal(allElements(outlet).some((el) => el.getAttribute("role") === "alert"), false);

  denied = true;
  await autoRefresh()();
  await flushMicrotasks();
  assert.match(outlet.textContent, /Loan access is restricted/);
  assert.equal(outlet.textContent.includes("SYN-SECRET-0042"), false);
  assert.equal(deniedCb, 1);
  assert.equal(intervals.filter((r) => r.ms === 20000).every((r) => r.cleared), true);
});
