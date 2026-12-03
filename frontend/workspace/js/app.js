// Workspace shell: hash router, identity switcher, connectivity, and per-route lifecycle.

import { Api } from "./api.js";
import { h, mount, announce, who } from "./dom.js";
import { session, ROLE_LABEL } from "./session.js";
import { errorState, loading } from "./states.js";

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
};

const NAV = {
  closer: [["dashboard", "Dashboard"], ["portfolio", "Portfolio"], ["ledger", "Calibrated Ledger"], ["approvals", "Approvals"], ["agents", "Agent runs"], ["audit", "Audit"]],
  approver: [["dashboard", "Dashboard"], ["portfolio", "Portfolio"], ["ledger", "Calibrated Ledger"], ["approvals", "Approval inbox"], ["audit", "Audit"]],
  auditor: [["dashboard", "Dashboard"], ["portfolio", "Portfolio"], ["ledger", "Calibrated Ledger"], ["audit", "Audit explorer"], ["agents", "Agent runs"]],
  title_peer: [["counterparty", "Task inbox"], ["agents", "Agent runs"]],
  insurance_peer: [["counterparty", "Task inbox"], ["agents", "Agent runs"]],
};

const NAV_GROUP = { dashboard: "Operate", portfolio: "Operate", approvals: "Operate", counterparty: "Operate", ledger: "Verify", audit: "Verify", agents: "Verify" };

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

/** Explicit replay: the film plays on the homepage, then returns to the current workspace page. */
export function replayIntro(event) {
  event?.preventDefault();
  const next = location.pathname + location.search + location.hash;
  location.assign(`/v3-performance/?next=${encodeURIComponent(next)}`);
}

const app = {
  me: null,
  seq: 0,
  cleanups: [],
  online: true,

  async init() {
    this.dropIntroMarker();
    session.restore();
    this.shell();
    window.addEventListener("hashchange", () => this.route());
    window.addEventListener("offline", () => this.ping());
    window.addEventListener("online", () => this.ping());
    session.onChange(() => this.paintHeader());
    setInterval(() => this.ping(), 15000);
    this.ping();
    await this.route();
  },

  /** The film plays on the public homepage only. Workspace URLs, deep links and refreshes open
   * directly; the film hands back with ?intro=1, which is removed so a refresh stays here. */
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
    const env = h("span", { class: "envtag", title: "All data is synthetic. No funding, payment, disclosure delivery or underwriting action is possible." },
      "Synthetic sandbox");
    let ident = null;
    if (s && active) {
      const sel = h("select", { id: "identity", class: "select", "aria-label": "Act as identity",
        onchange: (e) => { session.use(e.target.value); this.me = null; announce(`Now acting as ${session.active.display_name}`); this.route(true); } },
        Object.entries(groupBy(s.identities, (i) => i.role)).map(([role, list]) =>
          h("optgroup", { label: ROLE_LABEL[role] || role }, list.map((i) =>
            h("option", { value: i.principal_id, selected: i.principal_id === s.active }, i.display_name)))));
      ident = h("div", { class: "identity" },
        h("label", { for: "identity", class: "identity-label" }, "Acting as"), sel,
        h("button", { class: "btn btn-ghost btn-sm", onclick: () => { if (confirm("End this sandbox session? Its data stays on the server until it expires, but this tab forgets the tokens.")) { session.end(); go("#/start"); } } }, "End session"));
    }
    const replay = h("a", { class: "btn btn-ghost btn-sm replay-intro", id: "replay-intro", href: "/v3-performance/",
      title: "Play the Closing Engine film, then return to this page", onclick: replayIntro }, "Replay intro");
    mount(this.header, brand, env, h("div", { class: "spacer" }), replay, ident);
  },

  paintNav(current) {
    const role = this.me?.role;
    const items = NAV[role] || [];
    const groups = {};
    for (const item of items) (groups[NAV_GROUP[item[0]] || "Operate"] ||= []).push(item);
    this.badges = {};
    const link = ([name, label]) => {
      const badge = h("span", { class: "nav-badge", hidden: true });
      this.badges[name] = badge;
      return h("li", {}, h("a", { href: `#/${name}`, class: "navlink", "aria-current": current === name ? "page" : null }, h("span", {}, label), badge));
    };
    mount(this.nav, Object.entries(groups).map(([group, list]) => h("div", { class: "navgroup" },
      h("p", { class: "navgroup-label" }, group), h("ul", {}, list.map(link)))),
    this.me ? h("div", { class: "navfoot" },
      h("p", {}, h("strong", {}, ROLE_LABEL[this.me.role] || this.me.role)),
      h("p", { class: "hint" }, who(this.me.principal_id), " · ", this.me.organization_id),
      h("p", { class: "hint" }, "Session expires ", new Date(session.data.expires_at).toLocaleString())) : null);
    document.body.classList.toggle("no-nav", !items.length);
    if (items.length && !this.me?.peer) this.paintBadges();
  },

  /** Counts beside nav items, from the same scoped dashboard read model. Failures just leave them hidden. */
  async paintBadges() {
    const badges = this.badges;
    try {
      const d = await api.dashboard();
      if (badges !== this.badges) return;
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
    } catch { /* badges are optional */ }
  },

  async route(force = false) {
    const seq = ++this.seq;
    for (const fn of this.cleanups.splice(0)) { try { fn(); } catch { /* ignore */ } }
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
        onCleanup: (fn) => (current() ? this.cleanups.push(fn) : fn()), refreshMe: async () => { this.me = await api.me(); },
      });
      if (!current()) return;
      const heading = slot.querySelector("h1");
      document.title = `${heading ? (heading.firstChild?.textContent || heading.textContent).trim() : "Workspace"} · Closing Control`;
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
