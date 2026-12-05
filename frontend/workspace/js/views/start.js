import { h, mount, toast } from "../dom.js";
import { session } from "../session.js";
import { errorState } from "../states.js";

// Two entry paths: a persistent workspace (cookie session, invitation-only) and the local synthetic sandbox
// (demo tokens, one person acting as several identities). Which one exists is decided by the server.
export async function render({ api, outlet, go, query, refreshMe, onCleanup }) {
  document.body.classList.add("is-start");
  onCleanup(() => document.body.classList.remove("is-start"));
  mount(outlet, h("div", { class: "start" }, h("div", { class: "start-copy" }, h("p", { class: "state-loading" }, "Checking this deployment…"))));
  // The shell already probed the deployment; start.js only re-probes if that has not happened yet.
  const known = document.documentElement.dataset.deployment;
  const demo = known ? known === "demo" : await api.demoMode().catch(() => false);
  if (demo) demoStart(); else workspaceStart();

  function shell(eyebrow, title, lede, body, facts) {
    mount(outlet, h("div", { class: "start" },
      h("div", { class: "start-art", "aria-hidden": "true" }),
      h("div", { class: "start-copy" },
        h("p", { class: "eyebrow" }, eyebrow),
        h("h1", { class: "display" }, title),
        h("p", { class: "lede" }, lede),
        query.get("expired") ? h("p", { class: "notice notice-warn", role: "alert" }, "Your previous session ended. Sign in to continue.") : null,
        body,
        h("ul", { class: "start-facts" }, facts.map(([lead, text]) => h("li", {}, h("strong", {}, lead), " ", text))))));
  }

  // ---- persistent workspace -------------------------------------------------
  function workspaceStart() {
    const out = h("div", { "aria-live": "polite" });
    const tenant = input("text", "organization id (e.g. org_…)", "organization");
    const subject = input("text", "your user id or email", "username");
    const passphrase = input("password", "your passphrase", "current-password");
    const signIn = h("button", { class: "btn btn-primary", type: "submit" }, "Sign in");
    const form = h("form", { class: "auth-form", onsubmit: (e) => { e.preventDefault(); submit(signIn, signInSubmit); } },
      h("div", { class: "field" }, h("label", { for: tenant.id }, "Organization"), tenant,
        h("p", { class: "hint" }, "The identifier your administrator was given when the workspace was created.")),
      h("div", { class: "field" }, h("label", { for: subject.id }, "User ID"), subject),
      h("div", { class: "field" }, h("label", { for: passphrase.id }, "Passphrase"), passphrase),
      h("div", { class: "form-actions" }, signIn), out);

    const code = input("text", "invite_…", "one-time-code");
    const newPass = h("input", { class: "input", id: "invite-passphrase", type: "password", required: true, minlength: "15",
      autocomplete: "new-password" });
    const acceptOut = h("div", { "aria-live": "polite" });
    const accept = h("button", { class: "btn", type: "submit" }, "Accept invitation and create my account");
    const acceptForm = h("form", { class: "auth-form", onsubmit: (e) => { e.preventDefault(); submit(accept, acceptSubmit, acceptOut); } },
      h("div", { class: "field" }, h("label", { for: code.id }, "Invitation code"), code),
      h("div", { class: "field" }, h("label", { for: newPass.id }, "Choose a passphrase"), newPass,
        h("p", { class: "hint" }, "At least 15 characters. Only a salted hash is stored; the code works once.")),
      h("div", { class: "form-actions" }, accept), acceptOut,
      h("p", { class: "hint" }, "Your administrator creates the invitation. It expires, and it names the role you get."));

    shell("Persistent synthetic closing workspace",
      ["Every closing number ", h("em", {}, "verified"), " before anyone signs off."],
      "Sign in to your organization. Documents are processed by the server, the deterministic arbiter recomputes every figure, and a separate human approver commits each change. Nothing is ever released to funding.",
      h("div", { class: "start-actions" }, h("div", { class: "stack", style: { width: "100%" } },
        h("section", { class: "panel" }, h("h2", { class: "panel-title" }, "Sign in"), form),
        h("details", { class: "panel" }, h("summary", {}, "First time here? Use an invitation code"),
          h("div", { class: "stack" }, acceptForm)))),
      [["Synthetic.", "No real borrower, payment, disclosure delivery or underwriting decision exists here."],
       ["Role-separated.", "A closer uploads and proposes; a different person approves. Neither can release funds."],
       ["Server record.", "Receipts come from the server; closing the browser does not lose them."]]);

    async function submit(button, fn, target = out) {
      button.disabled = true;
      mount(target);
      try { await fn(); } catch (err) { mount(target, h("p", { class: "t-block", role: "alert" }, authMessage(err))); }
      finally { button.disabled = false; }
    }

    async function signInSubmit() {
      await api.login({ tenant_id: tenant.value.trim(), subject: subject.value.trim(), passphrase: passphrase.value });
      await enter();
    }

    async function acceptSubmit() {
      const view = await api.acceptInvitation({ invitation_code: code.value.trim(), passphrase: newPass.value });
      await enter(view.expires_at, "Your account is ready.");
    }

    async function enter(expiresAt, message) {
      const me = await api.sessionMe();
      session.startWorkspace(me, expiresAt);
      await refreshMe();
      if (message) toast(message, "ok");
      mount(out);
      const next = query.get("next");
      const home = me.role === "org_admin" && message ? "#/team?welcome=1" : "#/dashboard";
      go(next?.startsWith("#/") && !next.startsWith("#/start") ? next : home);
    }
  }

  // ---- local sandbox (demo mode only) --------------------------------------
  function demoStart() {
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
          h("a", { class: "btn btn-ghost", href: "/dossier/", onclick: (e) => {
            e.preventDefault();
            const next = location.pathname + location.search + location.hash;
            location.assign(`/dossier/?next=${encodeURIComponent(next)}`);
          } }, "Watch the Verdict intro")),
        status,
        h("ul", { class: "start-facts" },
          h("li", {}, h("strong", {}, "Isolated."), " Your session gets a private tenant with its own four fixture loans and role identities. Other sessions cannot see or change it."),
          h("li", {}, h("strong", {}, "Synthetic."), " No real borrower, bank account, payment, disclosure delivery or underwriting decision exists here."),
          h("li", {}, h("strong", {}, "Role switching is not identity proof."), " It is a sandbox convenience so one person can play closer, approver, auditor and counterparties.")))));
  }
}

function input(type, placeholder, autocomplete) {
  const id = `auth-${Math.random().toString(36).slice(2, 8)}`;
  return h("input", { class: "input", id, type, placeholder, required: true, autocomplete, spellcheck: "false" });
}

function authMessage(err) {
  if (err.kind === "network") return "The workspace API is unreachable.";
  if (err.status === 401) return "That organization, user ID or passphrase did not match. Check the invitation was accepted.";
  if (err.status === 403 && err.code === "BROWSER_ORIGIN_REQUIRED") return "Sign in on the workspace's own address, not through another site.";
  if (err.status === 429) return "Too many attempts. Wait a minute and try again.";
  if (err.status === 404) return err.message || "That invitation or organization was not found.";
  if (err.status === 409 || err.status === 410) return err.message || "That invitation was already used, revoked or expired. Ask for a new one.";
  if (err.status === 422) return "The passphrase must be at least 15 characters and the invitation code must be complete.";
  return err.message || "Sign-in failed.";
}
