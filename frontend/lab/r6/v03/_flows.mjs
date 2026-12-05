/* V03 interaction flows, driven in real headless Chrome over CDP.
 *
 *   node frontend/lab/r6/v03/_flows.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:8765";
const PORT = 9334;
const profile = join(tmpdir(), "v03-flows-" + Date.now());
const OUT = new URL("./shots/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("no devtools");
}

class Session {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.events = []; ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && this.pending.has(m.id)) { const p = this.pending.get(m.id); this.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } else if (m.method) this.events.push(m); }); }
  send(method, params = {}) { const id = ++this.id; this.ws.send(JSON.stringify({ id, method, params })); return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject })); }
}

const ws = new WebSocket(await wsUrl());
await new Promise((resolve, reject) => { ws.addEventListener("open", resolve); ws.addEventListener("error", reject); });
const s = new Session(ws);
await s.send("Page.enable"); await s.send("Runtime.enable"); await s.send("Log.enable");
await s.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

async function evaluate(expression) {
  const result = await s.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || "evaluate failed");
  return result.result.value;
}

async function open(route) {
  await s.send("Page.navigate", { url: BASE + route });
  await sleep(1200);
  await evaluate("new Promise(r => { const t = setInterval(() => { if (!document.querySelector('#view[aria-busy=\"true\"]') && document.querySelector('#view, .pub')) { clearInterval(t); r(true); } }, 60); setTimeout(() => r(false), 4000); })");
  await sleep(250);
}

const clickByText = (text, selector = "button, a") =>
  evaluate(`(() => { const n = [...document.querySelectorAll(${JSON.stringify(selector)})].find(x => x.textContent.trim().toLowerCase().includes(${JSON.stringify(text.toLowerCase())})); if (!n) return 'missing'; n.click(); return 'clicked'; })()`);

const bodyText = () => evaluate("document.body.innerText");

const results = [];
function check(name, condition, evidence) {
  results.push({ name, pass: Boolean(condition), evidence: String(evidence).slice(0, 220) });
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${condition ? "" : " :: " + String(evidence).slice(0, 140)}`);
}

/* 1 — portfolio search filters to one synthetic case */
await open("/lab/r6/v03/app.html#/loans");
await evaluate(`(() => { const i = document.querySelector('input[type=search]'); i.value = 'Okafor'; i.dispatchEvent(new Event('input', {bubbles:true})); })()`);
await clickByText("Search");
await sleep(700);
let text = await bodyText();
check("search filters portfolio to SYN-2026-0142", text.includes("SYN-2026-0142") && !text.includes("SYN-2026-0188"), text.slice(0, 160));

/* 2 — empty state */
await open("/lab/r6/v03/app.html#/loans?q=zzz-no-match");
text = await bodyText();
check("empty state explains what to do", text.includes("Nothing matches this view") && text.includes("Clear filters"), text.slice(0, 160));

/* 3 — create-loan validation */
await open("/lab/r6/v03/app.html#/loans/new");
await evaluate(`(() => {
  const set = (name, value) => { const n = document.querySelector('[name=\"' + name + '\"]'); n.value = value; n.dispatchEvent(new Event('input', {bubbles:true})); };
  set('external_ref', 'ABC-1'); set('borrower_name', 'Test'); set('amount', '250000'); set('rate', '6.1');
})()`);
await clickByText("Create loan");
await sleep(800);
text = await bodyText();
check("invalid external_ref produces an inline refusal", text.includes("must start with SYN-"), text.slice(0, 200));

/* 4 — stale proposal after a concurrent save */
await open("/lab/r6/v03/app.html#/loans/loan_0142/proposal");
await clickByText("Simulate concurrent save");
await sleep(800);
await clickByText("Lock proposal");
await sleep(900);
text = await bodyText();
check("stale proposal is rejected with a rebase path", /Stale proposal|stale/i.test(text) && text.includes("Rebase on v"), text.slice(0, 240));

/* 5 — separation of duties */
await open("/lab/r6/v03/app.html#/loans/loan_0188/approval");
text = await bodyText();
check("closer cannot decide their own proposal", text.includes("Separation of duties"), text.slice(0, 200));

/* 6 — role switch to approver, then approve */
await evaluate(`(() => { const sel = document.querySelector('#role-select'); sel.value = 'approver'; sel.dispatchEvent(new Event('change', {bubbles:true})); })()`);
await sleep(1200);
await open("/lab/r6/v03/app.html#/loans/loan_0142/approval");
text = await bodyText();
const canApprove = text.includes("Approve") && !text.includes("Separation of duties");
check("approver sees the approval action", canApprove, text.slice(0, 200));
if (canApprove) {
  await clickByText("Approve", "button");
  await sleep(400);
  await evaluate(`(() => { const b = [...document.querySelectorAll('dialog button')].find(x => x.textContent.trim() === 'Approve'); b && b.click(); })()`);
  await sleep(1200);
  text = await bodyText();
  check("approval records readiness but keeps release false", text.includes("Independent approval recorded") && text.includes("release_allowed is false"), text.slice(0, 240));
} else {
  check("approval records readiness but keeps release false", false, "approval action unavailable");
}

/* 7 — audit verify and tamper */
await evaluate(`(() => { const sel = document.querySelector('#role-select'); sel.value = 'closer'; sel.dispatchEvent(new Event('change', {bubbles:true})); })()`);
await sleep(900);
await open("/lab/r6/v03/app.html#/loans/loan_0142/audit");
await clickByText("Verify chain");
await sleep(800);
text = await bodyText();
check("audit chain verifies", text.includes("Chain verified"), text.slice(0, 180));
await clickByText("Simulate tamper");
await sleep(1200);
await clickByText("Verify chain");
await sleep(800);
text = await bodyText();
check("tamper is detected as a broken chain", text.includes("Chain broken"), text.slice(0, 220));

/* 8 — agent unknown outcome */
await open("/lab/r6/v03/app.html#/loans/loan_0142/agent");
await clickByText("Simulate unknown outcome");
await sleep(900);
text = await bodyText();
check("unknown invocation outcome blocks a blind retry", text.includes("INVOCATION_OUTCOME_UNKNOWN") && text.includes("before retrying"), text.slice(0, 240));

/* 9 — upload ingest failure */
await open("/lab/r6/v03/app.html#/loans/loan_0203/upload");
await evaluate(`(() => { const c = document.querySelector('#fail-upload'); c.click(); const i = document.querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File(['{}'], 'CD-test.json', {type:'application/json'})); i.files = dt.files; })()`);
await clickByText("Upload and parse");
await sleep(1400);
text = await bodyText();
check("ingest failure is reported with a retry", text.includes("Upload rejected"), text.slice(0, 200));

/* 10 — expired session */
await open("/lab/r6/v03/app.html#/settings");
await clickByText("Expire this session");
await sleep(1000);
text = await bodyText();
check("expired session shows a reauthentication wall", text.includes("Your session expired") && text.includes("Sign in again"), text.slice(0, 200));

/* 11 — mobile navigation and keyboard dialog */
await s.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await open("/lab/r6/v03/app.html#/overview");
const navVisibleBefore = await evaluate("getComputedStyle(document.querySelector('#sidebar')).display");
await evaluate("document.querySelector('#nav-toggle').click()");
await sleep(300);
const navVisibleAfter = await evaluate("getComputedStyle(document.querySelector('#sidebar')).display");
check("mobile navigation toggles", navVisibleBefore === "none" && navVisibleAfter !== "none", `${navVisibleBefore} -> ${navVisibleAfter}`);

const summary = { checked_at: new Date().toISOString(), total: results.length, passed: results.filter((r) => r.pass).length, results };
writeFileSync(join(OUT, "flows-report.json"), JSON.stringify(summary, null, 2));
console.log(`\nFLOWS ${summary.passed}/${summary.total} passed`);
ws.close(); chrome.kill();
setTimeout(() => rmSync(profile, { recursive: true, force: true }), 400);
process.exit(summary.passed === summary.total ? 0 : 1);
