import { loadSession, store, systemFromUrl, themeFromUrl, applySystem, applyTheme, signOut } from "./state.js";
import { qs, qsa, esc, openDialog, errorPanel } from "./components.js";
import { titleCase } from "./format.js";
import { destinations } from "./permissions.js";
import { attachViewport, viewport } from "./viewport.js";
import { wireRetry, updateCounts } from "./ui.js";
import { viewOverview } from "./screens/overview.js";
import { viewLoans } from "./screens/loans.js";
import { viewLoanNew } from "./screens/loan-new.js";
import { viewLoan } from "./screens/loan.js";
import { viewTasks } from "./screens/tasks.js";
import { viewApprovals } from "./screens/approvals.js";
import { viewActivity } from "./screens/activity.js";
import { viewSettings } from "./screens/settings.js";
import { viewTask } from "./screens/task.js";

// Guards against overlapping hash navigations; the routed view itself lives in viewport.js.
let routing = false;

function modeChip() {
  if (store.mode === "live") return `<span class="chip" title="Same-origin session cookie">Connected · 127.0.0.1</span>`;
  if (store.mode === "unavailable") return `<span class="chip chip--offline">Workspace unavailable</span>`;
  return `<span class="chip chip--fixture">Not signed in</span>`;
}

function shell(active) {
  const me = store.me;
  const org = store.organization?.name || me?.organization_id || "Workspace";
  return `
  <header class="topbar">
    <a class="brand" href="#/overview"><span class="brand__mark">Verdict</span><span class="brand__rule"></span><span class="brand__tag">Closing integrity</span></a>
    <div class="topbar__org"><span>${esc(org)}</span><span>${esc(titleCase(me?.role || ""))}</span></div>
    <div class="topbar__right">
      ${modeChip()}
      <div class="topbar__user">
        <span class="avatar" aria-hidden="true">${esc((me?.display_name || "?").split(" ").map((w) => w[0]).slice(0, 2).join(""))}</span>
        <span>${esc(me?.display_name || "Signed in")}</span>
      </div>
      <button class="button button--sm button--ghost" data-signout>Sign out</button>
    </div>
  </header>
  <div class="layout">
    <nav class="rail" aria-label="Workspace">
      <span class="rail__label">Workspace</span>
      ${destinations().map(([id, label]) => `<a href="#/${id}" ${active === id ? 'aria-current="page"' : ""}>${esc(label)}<span class="rail__count" data-count="${id}"></span></a>`).join("")}
      <div class="rail__foot">Synthetic local workspace.<br>No funds are released.</div>
    </nav>
    <main class="main" id="view" tabindex="-1"></main>
  </div>`;
}

function mountShell(active) {
  document.body.insertAdjacentHTML("afterbegin", shell(active));
  attachViewport(qs("#view"));
  qs("[data-signout]").addEventListener("click", () => {
    openDialog({
      title: "Sign out of this workspace?",
      body: "<p>The server revokes this browser session. Any unsent form data in this tab is discarded.</p>",
      confirmLabel: "Sign out",
      tone: "danger",
      onConfirm: async () => {
        await signOut();
        location.href = "signin.html?signedout=1";
      },
    });
  });
}

function parseRoute() {
  const hash = location.hash.replace(/^#\/?/, "");
  const parts = hash.split("/").filter(Boolean);
  if (!parts.length) return { name: "overview", parts: [] };
  if (parts[0] === "loans" && parts[1] === "new") return { name: "loanNew", parts };
  if (parts[0] === "task") return { name: "task", id: parts[1] || null, parts };
  if (parts[0] === "loans" && parts.length >= 2) return { name: "loan", id: parts[1], tab: parts[2] || "summary", parts };
  if (["overview", "loans", "tasks", "approvals", "activity", "settings"].includes(parts[0])) {
    return { name: parts[0], parts };
  }
  return { name: "overview", parts };
}

async function route() {
  if (routing) return;
  routing = true;
  const current = parseRoute();
  qsa('.rail a').forEach((link) => {
    const id = link.getAttribute("href").replace("#/", "");
    if (id === current.name || (current.name === "loan" && id === "loans")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  try {
    switch (current.name) {
      case "overview": await viewOverview(); break;
      case "loans": await viewLoans(); break;
      case "loanNew": await viewLoanNew(); break;
      case "loan": await viewLoan(current.id, current.tab); break;
      case "tasks": await viewTasks(); break;
      case "approvals": await viewApprovals(); break;
      case "activity": await viewActivity(); break;
      case "settings": await viewSettings(); break;
      case "task": await viewTask(current.id); break;
      default: await viewOverview();
    }
  } catch (error) {
    console.error(error);
    if (document.querySelector("#view")) {
      viewport.innerHTML = errorPanel(error, { retry: "Reload" });
      wireRetry(() => route());
    }
  } finally {
    routing = false;
    updateCounts();
  }
}

async function boot() {
  const explicitTheme = themeFromUrl();
  applySystem(systemFromUrl() || store.system, { keepTheme: Boolean(explicitTheme) });
  if (explicitTheme) applyTheme(explicitTheme);
  const me = await loadSession();
  if (!me) {
    if (store.mode === "signed-out") {
      location.replace(`signin.html?next=${encodeURIComponent(location.hash || "#/overview")}`);
      return;
    }
    document.body.insertAdjacentHTML("afterbegin", `<header class="topbar"><span class="brand__mark">Verdict</span><span class="chip chip--offline">Workspace unavailable</span></header>`);
    document.body.insertAdjacentHTML("beforeend", `<main class="main">${errorPanel(store.lastError, { retry: "Retry" })}</main>`);
    wireRetry(() => location.reload());
    return;
  }
  mountShell("overview");
  window.addEventListener("hashchange", route);
  if (store.me?.peer && !location.hash.startsWith("#/task")) {
    history.replaceState(null, "", "#/task");
  } else if (!location.hash) history.replaceState(null, "", "#/overview");
  await route();
}

export { boot };
