// Workspace shell: hash router, identity switcher, connectivity, and per-route lifecycle.

import { Api } from "./api.js";
import { h, mount, announce, who } from "./dom.js";
import { session, ROLE_LABEL } from "./session.js";
import { isPermissionDenial, errorState, loading } from "./states.js";

const VIEWS = {
  start: () => import("./views/start.js"),
  dashboard: () => import("./views/dashboard.js"),
  portfolio: () => import("./views/portfolio.js"),
  ledger: () => import("./views/ledger.js"),
  loan: () => import("./views/loan.js"),
  approvals: () => import("./views/approvals.js"),
  counterparty: () => import("./views/counterparty.js"),
  audit: () => import("./views/audit.js"),
  agents: () => import("./views/agents.js"),
  team: () => import("./views/team.js"),
  newloan: () => import("./views/newloan.js"),
};

// Plain names first. Items marked "tech" (the Calibrated Ledger, agent runs) appear only with technical details on.
const NAV = {
  closer: [["dashboard", "Home"], ["portfolio", "Loans"], ["approvals", "Approvals"], ["audit", "History"],
    ["ledger", "Calibrated Ledger", "tech"], ["agents", "AI agent runs", "tech"]],
  approver: [["dashboard", "Home"], ["portfolio", "Loans"], ["approvals", "To approve"], ["audit", "History"], ["ledger", "Calibrated Ledger", "tech"]],
  auditor: [["dashboard", "Home"], ["portfolio", "Loans"], ["audit", "History"], ["ledger", "Calibrated Ledger", "tech"], ["agents", "AI agent runs", "tech"]],
  org_admin: [["dashboard", "Home"], ["portfolio", "Loans"], ["team", "Team"], ["audit", "History"]],
  title_peer: [["counterparty", "Requests for you"], ["agents", "AI agent runs", "tech"]],
  insurance_peer: [["counterparty", "Requests for you"], ["agents", "AI agent runs", "tech"]],
};

const NAV_GROUP = { dashboard: "Work", portfolio: "Work", approvals: "Work", counterparty: "Work", audit: "Work", ledger: "Advanced", agents: "Advanced" };

// One line per role, shown under the role picker so a first-time user knows what each person does.
const ROLE_HELP = {
  closer: "Uploads documents, runs the checks and proposes fixes. Can't approve their own fixes.",
  approver: "Reviews fixes proposed by someone else and approves or rejects them.",
  auditor: "Reads everything and verifies the history. Can't change anything.",
  org_admin: "Invites staff and sets roles. Can't approve a fix or change a loan value.",
  title_peer: "Simulated title company: answers document requests from the lender.",
  insurance_peer: "Simulated insurer: answers insurance requests from the lender.",
};

const TECH_KEY = "verdict.showTechnical";
export function showTechnical() { return localStorage.getItem(TECH_KEY) === "1"; }
function applyTechnical(on) {
  document.body.classList.toggle("simple", !on);
  try { localStorage.setItem(TECH_KEY, on ? "1" : "0"); } catch { /* private mode */ }
}

export const api = new Api({ token: () => session.token(), onAuthLost: () => app.authLost() });

function parse() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  try {
    const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    return { name: parts[0] || "", parts: parts.slice(1), query: new URLSearchParams(query) };
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return { name: "invalid", parts: [], query: new URLSearchParams() };
  }
}

export function go(hash) { if (location.hash !== hash) location.hash = hash; else app.route(); }

/** Explicit replay: the Verdict dossier intro plays on the homepage, then returns to the current workspace page. */
export function replayIntro(event) {
  event?.preventDefault();
  const next = location.pathname + location.search + location.hash;
  location.assign(`/dossier/?next=${encodeURIComponent(next)}`);
}

export const app = {
  me: null,
  seq: 0,
  badgeSeq: 0,
  badgeCtrl: null,
  activeDeny: null,
  routeDeniedErr: null,
  routeDeniedLatched: false,
  cleanups: [],
  online: true,

  async init() {
    this.dropIntroMarker();
    applyTechnical(showTechnical());
    session.restore();
    await this.restoreWorkspace();
    // The shell needs to know which deployment it is before anyone signs in (no sandbox wording in a workspace).
    this.demo = await api.demoMode().catch(() => true);
    document.documentElement.dataset.deployment = this.demo ? "demo" : "workspace";
    this.shell();
    window.addEventListener("hashchange", () => this.route());
    window.addEventListener("offline", () => this.ping());
    window.addEventListener("online", () => this.ping());
    session.onChange(() => this.paintHeader());
    setInterval(() => this.ping(), 15000);
    this.ping();
    await this.route();
  },

  /** A workspace session lives only in the HttpOnly cookie, so a reload asks the server who it is. */
  async restoreWorkspace() {
    if (session.data) return;
    try {
      const me = await api.sessionMe();
      session.startWorkspace(me);
      this.me = me;
    } catch { /* signed out: the start screen offers sign-in */ }
  },

  async signOut() {
    try { await api.logout(); } catch { /* the cookie may already be gone */ }
    session.end();
    this.me = null;
    go("#/start");
  },

  /** The intro plays on the public homepage only. Workspace URLs, deep links and refreshes open
   * directly; older links handed back with ?intro=1, which is removed so a refresh stays here. */
  dropIntroMarker() {
    const query = new URLSearchParams(location.search);
    if (query.get("intro") !== "1") return;
    query.delete("intro");
    const search = query.toString();
    history.replaceState(null, "", location.pathname + (search ? `?${search}` : "") + location.hash);
  },

  shell() {
    this.header = h("header", { class: "topbar" });
    this.nav = h("nav", { class: "sidenav", "aria-label": "Workspace" });
    this.outlet = h("main", { id: "main", class: "main", tabindex: "-1" });
    this.banner = h("div", { class: "netbanner", role: "alert", hidden: true },
      h("span", {}, "Disconnected from the control plane API. Actions are disabled until the connection returns."),
      h("button", { type: "button", class: "btn btn-sm", onclick: () => this.ping() }, "Retry connection"));
    const shell = document.getElementById("app");
    mount(shell,
      h("a", { class: "skip", href: "#main", onclick: (e) => { e.preventDefault(); this.outlet.focus(); } }, "Skip to content"),
      this.header, this.banner, h("div", { class: "frame" }, this.nav, this.outlet));
    // Sticky offsets must follow the actual rows, including narrow/zoomed layouts.
    const chrome = new ResizeObserver(() => {
      shell.style.setProperty("--header-h", `${this.header.offsetHeight}px`);
      shell.style.setProperty("--connection-h", `${this.banner.offsetHeight}px`);
      shell.style.setProperty("--nav-h", `${this.nav.offsetHeight}px`);
    });
    for (const row of [this.header, this.banner, this.nav]) chrome.observe(row);
  },

  async ping() {
    try { await api.health(); this.setOnline(true); } catch { this.setOnline(false); }
  },
  setOnline(ok) {
    if (ok === this.online) return;
    this.online = ok;
    this.banner.hidden = ok;
    document.body.classList.toggle("is-offline", !ok);
    announce(ok ? "Reconnected to the control plane." : "Disconnected from the control plane.");
  },

  authLost() {
    if (parse().name !== "start") { session.end(); go("#/start?expired=1"); }
  },

  paintHeader() {
    const s = session.data;
    const active = session.active;
    const brand = h("a", { class: "brand", href: s ? "#/" : "#/start" },
      h("span", { class: "brand-mark", "aria-hidden": "true" }), h("span", { class: "brand-name" }, "Closing Control"),
      h("span", { class: "brand-sub" }, "Mortgage closing coordination"));
    const workspace = s?.mode === "workspace" || document.documentElement.dataset.deployment === "workspace";
    const env = h("span", { class: "envtag", title: "All data is synthetic. No funding, payment, disclosure delivery or underwriting action is possible." },
      workspace ? "Synthetic workspace" : "Synthetic sandbox");
    let ident = null;
    if (workspace && active) {
      ident = h("div", { class: "identity identity-signed-in" },
        h("div", { class: "identity-pick" },
          h("p", { class: "identity-label" }, "Signed in"),
          h("p", { class: "signed-in" }, h("strong", {}, active.display_name), " · ", ROLE_LABEL[active.role] || active.role),
          h("p", { class: "role-help" }, ROLE_HELP[active.role] || "")),
        h("button", { class: "btn btn-ghost btn-sm", onclick: () => this.signOut() }, "Sign out"));
    } else if (s && active) {
      const sel = h("select", { id: "identity", class: "select", "aria-label": "Act as identity",
        onchange: (e) => { session.use(e.target.value); this.me = null; announce(`Now acting as ${session.active.display_name}`); this.route(true); } },
        Object.entries(groupBy(s.identities, (i) => i.role)).map(([role, list]) =>
          h("optgroup", { label: ROLE_LABEL[role] || role }, list.map((i) =>
            h("option", { value: i.principal_id, selected: i.principal_id === s.active }, i.display_name)))));
      ident = h("div", { class: "identity" },
        h("div", { class: "identity-pick" },
          h("label", { for: "identity", class: "identity-label" }, "Acting as"), sel,
          h("p", { class: "role-help", id: "role-help" }, ROLE_HELP[active.role] || "")),
        h("button", { class: "btn btn-ghost btn-sm", onclick: () => { if (confirm("End this sandbox session? Its data stays on the server until it expires, but this tab forgets the tokens.")) { session.end(); go("#/start"); } } }, "End session"));
      sel.setAttribute("aria-describedby", "role-help");
    }
    const techBox = h("input", { type: "checkbox", id: "show-tech", checked: showTechnical(),
      onchange: (e) => { applyTechnical(e.target.checked); this.paintNav(parse().name === "loan" ? "portfolio" : parse().name); } });
    const techToggle = h("label", { class: "tech-toggle", for: "show-tech",
      title: "Show hashes, IDs, rule codes and advanced screens" }, techBox, h("span", {}, "Technical details"));
    const replay = h("a", { class: "btn btn-ghost btn-sm replay-intro", id: "replay-intro", href: "/dossier/",
      title: "Play the Verdict dossier intro, then return to this page", onclick: replayIntro }, "Replay intro");
    mount(this.header, brand, env, h("div", { class: "spacer" }), techToggle, replay, ident);
  },

  paintNav(current) {
    const role = this.me?.role;
    const items = NAV[role] || [];
    const groups = {};
    for (const item of items) (groups[NAV_GROUP[item[0]] || "Work"] ||= []).push(item);
    this.badges = {};
    const link = ([name, label, kind]) => {
      const badge = h("span", { class: "nav-badge", hidden: true });
      this.badges[name] = badge;
      return h("li", { class: kind === "tech" ? "tech" : null },
        h("a", { href: `#/${name}`, class: "navlink", "aria-current": current === name ? "page" : null }, h("span", {}, label), badge));
    };
    mount(this.nav, Object.entries(groups).map(([group, list]) => h("div", { class: `navgroup${list.every((i) => i[2] === "tech") ? " tech" : ""}` },
      h("p", { class: "navgroup-label" }, group), h("ul", {}, list.map(link)))),
    this.me ? h("div", { class: "navfoot" },
      h("p", {}, h("strong", {}, ROLE_LABEL[this.me.role] || this.me.role)),
      h("p", { class: "hint" }, who(this.me.principal_id), " · ", this.me.organization_id),
      h("p", { class: "hint" }, session.data.expires_at
        ? `Session expires ${new Date(session.data.expires_at).toLocaleString()}` : "Session ends when you sign out")) : null);
    document.body.classList.toggle("no-nav", !items.length);
    const canReadLoans = !Array.isArray(this.me?.actions) || this.me.actions.includes("loan.read");
    if (items.length && !this.me?.peer && canReadLoans && !this.routeDeniedErr && !this.routeDeniedLatched) this.paintBadges();
  },

  clearBadges() {
    this.badgeSeq += 1;
    this.badgeCtrl?.abort();
    this.badgeCtrl = null;
    for (const el of Object.values(this.badges || {})) {
      el.hidden = true;
      el.textContent = "";
      el.removeAttribute("aria-label");
    }
  },

  /** Counts beside nav items, from the same scoped dashboard read model. Failures just leave them hidden. */
  async paintBadges() {
    const badges = this.badges;
    const routeSeq = this.seq;
    const seq = ++this.badgeSeq;
    // Supersession invalidates counts, but every denial still applies to this route.
    const ctrl = this.badgeCtrl ??= new AbortController();
    try {
      const d = await api.dashboard({ signal: ctrl.signal });
      if (seq !== this.badgeSeq || routeSeq !== this.seq || badges !== this.badges || this.routeDeniedErr) return;
      const set = (name, n, tone, label) => {
        const el = badges[name];
        if (!el || !n) return;
        el.hidden = false;
        el.className = `nav-badge nav-badge-${tone}`;
        el.textContent = String(n);
        el.setAttribute("aria-label", label);
      };
      set("portfolio", d.held_count, "block", `${d.held_count} held`);
      set("approvals", d.pending_approvals.length, "warn", `${d.pending_approvals.length} pending`);
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (routeSeq !== this.seq || this.routeDeniedErr || this.routeDeniedLatched) return;
      if (isPermissionDenial(err)) {
        this.clearBadges();
        this.routeDeniedErr = err;
        this.activeDeny?.(err);
      }
    }
  },

  async route(force = false) {
    const seq = ++this.seq;
    this.activeDeny = null;
    this.routeDeniedErr = null;
    this.routeDeniedLatched = false;
    this.badgeSeq += 1;
    this.badgeCtrl?.abort();
    this.badgeCtrl = null;
    const scroller = document.getElementById("app");
    if (scroller) scroller.scrollTop = 0;   // a new route starts at the top, never mid-page under the header
    for (const fn of this.cleanups.splice(0)) { try { fn(); } catch { /* ignore */ } }
    document.title = "Closing Control";
    this.paintHeader();
    let r = parse();
    if (r.name === "loans") r.name = "loan";
    if (!session.data && r.name !== "start") {
      const next = Object.hasOwn(VIEWS, r.name) ? `?next=${encodeURIComponent(location.hash)}` : "";
      return go(`#/start${next}`);
    }
    if (session.data && (!this.me || force)) {
      mount(this.outlet, loading("Loading identity"));
      try { this.me = await api.me(); } catch (err) {
        if (seq === this.seq && err.kind !== "unauthenticated") mount(this.outlet, errorState(err, () => this.route(true)));
        return;
      }
      if (seq !== this.seq) return;
    }
    if (session.data && r.name === "start" && !r.query.get("expired")) r = { name: "", parts: [], query: r.query };
    if (this.me?.peer && r.name && !["counterparty", "agents", "start"].includes(r.name)) r.name = "";
    if (!r.name) {
      const home = this.me?.peer ? "counterparty" : "dashboard";
      history.replaceState(null, "", `#/${home}`);
      r = parse();
    }
    const loader = VIEWS[r.name];
    this.paintNav(r.name === "loan" ? "portfolio" : r.name === "ledger" ? "ledger" : r.name);
    if (!loader) {
      mount(this.outlet, h("div", { class: "state state-empty" }, h("h1", {}, "Page not found"), h("a", { href: "#/" }, "Back to workspace")));
      return;
    }
    const slot = h("div", { class: "route" }, loading());
    mount(this.outlet, slot);
    const current = () => slot.isConnected;
    try {
      const mod = await loader();
      if (!current()) return;
      await mod.render({
        api, me: this.me, params: r.parts, query: r.query, outlet: slot, go, online: () => this.online,
        onClearBadges: () => { if (current()) this.clearBadges(); },
        onPermissionDenied: () => { if (current()) { this.routeDeniedLatched = true; this.clearBadges(); } },
        registerDenialHandler: (fn) => {
          if (!current()) return;
          this.activeDeny = fn;
          if (this.routeDeniedErr) fn(this.routeDeniedErr);
        },
        onCleanup: (fn) => (current() ? this.cleanups.push(fn) : fn()), refreshMe: async () => { this.me = await api.me(); },
      });
      if (!current()) return;
      if (this.routeDeniedErr || this.routeDeniedLatched || slot.querySelector(".state-denied")) {
        document.title = "Closing Control";
      } else {
        const heading = slot.querySelector("h1");
        document.title = `${heading ? (heading.firstChild?.textContent || heading.textContent).trim() : "Workspace"} · Closing Control`;
      }
      this.outlet.focus({ preventScroll: true });
    } catch (err) {
      if (current()) mount(slot, errorState(err, () => this.route()));
    }
  },
};

function groupBy(list, fn) {
  return list.reduce((acc, x) => ((acc[fn(x)] ||= []).push(x), acc), {});
}

app.init();
