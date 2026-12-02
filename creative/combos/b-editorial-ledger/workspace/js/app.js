import * as store from "./store.js";
import { esc } from "./money.js";
import * as portfolio from "./views/portfolio.js";
import * as loanView from "./views/loan.js";
import * as approvals from "./views/approvals.js";
import * as audit from "./views/audit.js";
import * as tasks from "./views/tasks.js";
import * as counterparty from "./views/counterparty.js";

const root = document.getElementById("app");
const THEME_KEY = "b-theme";

function theme() { return document.documentElement.dataset.theme === "dark" ? "dark" : "light"; }
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch { /* ignore */ }
  paintChrome(); route();
}

function paintChrome() {
  const pend = store.pendingCount();
  const NAV = [["portfolio", "Portfolio", ""], ["approvals", "Approvals", pend ? `<span class="badge fig" aria-label="${pend} pending">${pend} pending</span>` : ""],
    ["tasks", "Tasks", ""], ["audit", "Audit", ""], ["counterparty", "Counterparties", ""]];
  const cur = (location.hash.replace(/^#\//, "").split("/")[0] || "portfolio");
  const section = cur === "loan" ? "portfolio" : cur;
  document.getElementById("sections").innerHTML = NAV.map(([k, label, badge]) => `<a href="#/${k}" ${section === k ? 'aria-current="page"' : ""}>${label}${badge}</a>`).join("");
  const me = store.actor();
  document.getElementById("controls").innerHTML = `
    <label class="ctl"><span class="label">Acting as</span>
      <select id="actor" aria-label="Acting as">${store.people().map((p) => `<option value="${p.id}" ${p.id === me.id ? "selected" : ""}>${esc(p.name)} · ${p.role}</option>`).join("")}</select></label>
    <button class="btn" id="theme" type="button" aria-pressed="${theme() === "dark"}">${theme() === "dark" ? "Light" : "Dark"}<span class="long"> edition</span></button>
    ${store.hasLocalChanges() ? '<button class="btn" id="reset" type="button">Reset<span class="long"> demo</span></button>' : ""}
    <a class="btn" id="replay" aria-label="Replay intro" href="../index.html?replay=1&amp;return=${encodeURIComponent(location.pathname + location.search + location.hash)}">Replay<span class="long"> intro</span></a>`;
  document.getElementById("actor").onchange = (e) => store.setActor(e.target.value);
  document.getElementById("theme").onclick = () => setTheme(theme() === "dark" ? "light" : "dark");
  document.getElementById("reset")?.addEventListener("click", () => store.resetDemo());
  document.getElementById("replay").onclick = () => { try { sessionStorage.setItem("b-return", location.pathname + location.search + location.hash); } catch { /* ignore */ } };
}

async function route() {
  const parts = location.hash.replace(/^#\//, "").split("/").filter(Boolean);
  const [a, b, c] = parts;
  paintChrome();
  document.title = "The Closing Engine · Workspace";
  try {
    if (!a || a === "portfolio") portfolio.render(root);
    else if (a === "loan") await loanView.render(root, b, c);
    else if (a === "approvals") b ? await approvals.renderDecide(root, b) : approvals.render(root);
    else if (a === "audit") await audit.render(root, b || "loan-demo-001");
    else if (a === "tasks") tasks.render(root);
    else if (a === "counterparty") counterparty.render(root);
    else root.innerHTML = `<p class="empty">Not found. <a href="#/portfolio">Portfolio</a></p>`;
  } catch (err) { console.error(err); root.innerHTML = `<p class="empty neg">Could not render this view: ${esc(err.message)}</p>`; }
  document.body.dataset.ready = "1";
}

let last = "";
window.addEventListener("hashchange", () => { const k = location.hash; if (k !== last) window.scrollTo(0, 0); last = k; route(); });
let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { const cv = document.querySelector("canvas.plate"); if (cv) loanView.paintPlate(cv); }, 150); });

store.init().then(() => { store.onChange(route); route(); }).catch((e) => {
  root.innerHTML = `<p class="empty neg">Could not load fixtures (${esc(e.message)}). Serve this folder over http, e.g. <span class="mono">python -m http.server 8102</span>.</p>`; });
