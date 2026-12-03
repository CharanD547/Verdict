import { h, mount, toast } from "../dom.js";
import { session } from "../session.js";
import { errorState } from "../states.js";

export async function render({ api, outlet, go, query, refreshMe, onCleanup }) {
  document.body.classList.add("is-start");
  onCleanup(() => document.body.classList.remove("is-start"));
  const status = h("div", { class: "start-status", "aria-live": "polite" });
  const btn = h("button", { class: "btn btn-primary btn-lg", onclick: start }, "Start an isolated session");

  async function start() {
    btn.disabled = true;
    btn.textContent = "Creating your sandbox…";
    mount(status);
    try {
      const created = await api.createSession();
      session.start(created);
      await refreshMe();
      toast("Sandbox ready: four synthetic loans, seven role identities.", "ok");
      const next = query.get("next");
      go(next?.startsWith("#/") && !next.startsWith("#/start") ? next : "#/dashboard");
    } catch (err) {
      btn.disabled = false;
      btn.textContent = "Start an isolated session";
      mount(status, errorState(err, start));
    }
  }

  mount(outlet, h("div", { class: "start" },
    h("div", { class: "start-art", "aria-hidden": "true" }),
    h("div", { class: "start-copy" },
      h("p", { class: "eyebrow" }, "Agentic mortgage closing coordination"),
      h("h1", { class: "display" }, "Every closing number ", h("em", {}, "verified"), " before anyone signs off."),
      h("p", { class: "lede" },
        "A deterministic compliance arbiter recomputes APR, finance charge and TRID tolerance cures. Agents coordinate evidence with title and insurance ",
        "counterparties, propose corrections and wait. Only a separate human approver can commit a change, and nothing is ever released."),
      query.get("expired") ? h("p", { class: "notice notice-warn", role: "alert" }, "Your previous session ended. Start a new one to continue.") : null,
      h("div", { class: "start-actions" }, btn,
        h("a", { class: "btn btn-ghost", href: "/v3-performance/", onclick: (e) => {
          e.preventDefault();
          const next = location.pathname + location.search + location.hash;
          location.assign(`/v3-performance/?next=${encodeURIComponent(next)}`);
        } }, "Watch the 60-second film")),
      status,
      h("ul", { class: "start-facts" },
        h("li", {}, h("strong", {}, "Isolated."), " Your session gets a private tenant with its own four fixture loans and role identities. Other sessions cannot see or change it."),
        h("li", {}, h("strong", {}, "Synthetic."), " No real borrower, bank account, payment, disclosure delivery or underwriting decision exists here."),
        h("li", {}, h("strong", {}, "Role switching is not identity proof."), " It is a sandbox convenience so one person can play closer, approver, auditor and counterparties.")))));
}
