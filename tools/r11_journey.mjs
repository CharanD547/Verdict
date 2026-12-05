/** One consolidated 24-step journey over the final R11 build.
 * Read-only except for sign-in/out; the creation, upload, rejection and approval
 * mutations are recorded separately in var/r11/final/creation.json and
 * var/r11/decisions/*.json.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768/lab/r10/candidates";
const OUT = "var/r11/final";
const PORT = 9473;
mkdirSync(OUT, { recursive: true });
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-journey-profile`,
  "--no-first-run", "--hide-scrollbars", "about:blank",
], { stdio: "ignore" });
async function endpoint(path) {
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}${path}`); if (r.ok) return r.json(); } catch {}
    await sleep(200);
  }
  throw new Error("devtools not ready");
}
await endpoint("/json/version");
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 1; const waiting = new Map(); let problems = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); return; }
  if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description?.split("\n")[0] || m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 160));
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = seq++; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const steps = [];
async function check(n, label, url, predicate, wait = 1500) {
  problems = [];
  await send("Page.navigate", { url }); await sleep(wait);
  const state = JSON.parse(await ev(`JSON.stringify({url:location.href,h1:(document.querySelector('h1')||{}).innerText||'',tab:(document.querySelector('.tab[aria-current="page"]')||{}).innerText||'',sw:document.documentElement.scrollWidth,iw:innerWidth,app:!!document.querySelector('#app .app'),body:(document.body.innerText||'').replace(/\\s+/g,' ').slice(0,300)})`));
  const ok = !predicate || predicate(state);
  steps.push({ n, label, ok, ...state, problems: [...problems] });
  console.log(`${String(n).padStart(2, "0")} ${ok ? "PASS" : "FAIL"} ${label} — ${state.h1.slice(0, 70)}${problems.length ? ` :: ${problems[0]}` : ""}`);
}
async function clear() { await send("Network.clearBrowserCookies"); }
async function signin(candidate, tenant, subject, passphrase) {
  await clear();
  await send("Page.navigate", { url: `${BASE}/${candidate}/signin.html` }); await sleep(800);
  const ok = await ev(`(()=>{const s=(i,v)=>{const e=document.getElementById(i);if(!e)return false;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));return true};
    const a=s('tenant_id',${JSON.stringify(tenant)}),b=s('subject',${JSON.stringify(subject)}),c=s('passphrase',${JSON.stringify(passphrase)});
    if(!(a&&b&&c))return false;document.getElementById('signin-form').requestSubmit();return true})()`);
  await sleep(2300);
  return ok && (await ev("location.pathname")).includes("app.html");
}
try {
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await check(1, "C1 homepage", `${BASE}/c1/index.html`, (s) => s.sw === s.iw && /figures/i.test(s.h1));
  await check(2, "C2 homepage", `${BASE}/c2/index.html`, (s) => s.sw === s.iw && /released/i.test(s.h1));
  await check(3, "C1 access page", `${BASE}/c1/signin.html`, (s) => !!s.body && !s.app);
  await check(4, "C2 access page", `${BASE}/c2/signin.html`, (s) => !!s.body && !s.app);
  const closer = await signin("c1", "org-59dc5a55a3183ece", "closer-r11", "r11-closer-passphrase-01");
  steps.push({ n: 5, label: "closer sign-in", ok: closer });
  console.log(`05 ${closer ? "PASS" : "FAIL"} closer sign-in`);
  await check(6, "closer overview", `${BASE}/c1/app.html#/overview`, (s) => s.app && s.sw === s.iw && /closing files/i.test(s.body), 2000);
  await check(7, "portfolio", `${BASE}/c1/app.html#/loans`, (s) => s.app && /Portfolio|Loans/i.test(s.body), 1900);
  await check(8, "creation surface", `${BASE}/c1/app.html#/loans/new`, (s) => s.app && !!s.body && s.sw === s.iw, 1900);
  await check(9, "A examination", `${BASE}/c1/app.html#/loans/loan-358fe470a62abc67/examine`, (s) => s.app && /SYN-R11-0615-A/.test(s.h1), 1900);
  await check(10, "A documents", `${BASE}/c1/app.html#/loans/loan-358fe470a62abc67/documents`, (s) => s.app && /^Documents/.test(s.tab), 1900);
  await check(11, "A correction", `${BASE}/c1/app.html#/loans/loan-358fe470a62abc67/correction`, (s) => s.app && /^Correction/.test(s.tab), 1900);
  await check(12, "A history", `${BASE}/c1/app.html#/loans/loan-358fe470a62abc67/history`, (s) => s.app && /^History/.test(s.tab), 1900);
  await check(13, "B examination", `${BASE}/c1/app.html#/loans/loan-1268b6771c3a86ed/examine`, (s) => s.app && /SYN-R11-0615-B/.test(s.h1), 1900);
  await check(14, "B documents", `${BASE}/c1/app.html#/loans/loan-1268b6771c3a86ed/documents`, (s) => s.app && /^Documents/.test(s.tab), 1900);
  await check(15, "C examination", `${BASE}/c1/app.html#/loans/loan-50049070637ee59c/examine`, (s) => s.app && /SYN-R11-0615-C/.test(s.h1), 1900);
  await check(16, "C documents", `${BASE}/c1/app.html#/loans/loan-50049070637ee59c/documents`, (s) => s.app && /^Documents/.test(s.tab), 1900);
  await check(17, "tasks", `${BASE}/c1/app.html#/tasks`, (s) => s.app && /Tasks/i.test(s.h1), 1900);
  await check(18, "activity", `${BASE}/c1/app.html#/activity`, (s) => s.app && /Record|Activity/i.test(s.h1 + s.body), 1900);
  const approver = await signin("c1", "org-59dc5a55a3183ece", "approver-r11", "r11-approver-passphrase-01");
  steps.push({ n: 19, label: "approver sign-in", ok: approver });
  console.log(`19 ${approver ? "PASS" : "FAIL"} approver sign-in`);
  await check(20, "approval queue", `${BASE}/c2/app.html#/approvals`, (s) => s.app && /No proposal is waiting/i.test(s.h1), 1900);
  const admin = await signin("c1", "org-59dc5a55a3183ece", "admin-r11", "r11-admin-passphrase-01");
  steps.push({ n: 21, label: "admin sign-in", ok: admin });
  console.log(`21 ${admin ? "PASS" : "FAIL"} admin sign-in`);
  await check(22, "people and access", `${BASE}/c1/app.html#/settings`, (s) => s.app && /Who can act/i.test(s.h1), 1900);
  const empty = await signin("c1", "org-2b2658895c056116", "closer-empty", "r11-empty-passphrase-01");
  steps.push({ n: 23, label: "empty first-user office", ok: empty });
  console.log(`23 ${empty ? "PASS" : "FAIL"} empty first-user office`);
  await clear(); await sleep(400); await clear();
  await send("Page.navigate", { url: `${BASE}/c1/app.html?signedout=1#/overview` });
  await sleep(2400);
  const redirect = await ev("location.pathname.includes('signin.html')");
  steps.push({ n: 24, label: "signed-out redirect", ok: redirect, url: await ev("location.href") });
  console.log(`24 ${redirect ? "PASS" : "FAIL"} signed-out redirect`);
  const failed = steps.filter((step) => !step.ok);
  const consoleErrors = steps.flatMap((step) => step.problems || []);
  console.log(JSON.stringify({ pass: steps.length - failed.length, total: steps.length, failed: failed.map((f) => f.label), consoleErrors: consoleErrors.length, redirect }, null, 2));
  writeFileSync(`${OUT}/journey.json`, JSON.stringify({ steps, pass: steps.length - failed.length, consoleErrors }, null, 2) + "\n");
} finally { ws.close(); chrome.kill(); }
