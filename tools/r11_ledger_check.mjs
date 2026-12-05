/** Verify the ledger approval surface after the shared decision primitives were
 * added: select the pending R11 proposal, capture the document, approve it, and
 * read the server state back. */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768";
const OUT = "var/r11/decisions";
const PORT = 9453;
const PROPOSAL = "prop-19a901475003e8c7";
const LOAN = "loan-358fe470a62abc67";
mkdirSync(OUT, { recursive: true });
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-approver-profile2`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank",
], { stdio: "ignore" });
async function endpoint(path) {
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}${path}`); if (r.ok) return r.json(); } catch {}
    await sleep(250);
  }
  throw new Error("devtools endpoint never became ready");
}
await endpoint("/json/version");
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let seq = 1;
const waiting = new Map();
let problems = [];
ws.onmessage = (event) => {
  const m = JSON.parse(event.data);
  if (m.id && waiting.has(m.id)) {
    const { resolve, reject } = waiting.get(m.id); waiting.delete(m.id);
    if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
    return;
  }
  if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description?.split("\n")[0] || m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 160));
};
function send(method, params = {}) {
  const id = seq++;
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function goto(url, wait = 1200) { await send("Page.navigate", { url }); await sleep(wait); }
async function shot(name) {
  const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(png.data, "base64"));
}
async function click(selector) {
  const ok = await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return false;el.click();return true})()`);
  if (!ok) throw new Error(`no ${selector}`);
}
async function waitFor(expression, timeout = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await evaluate(expression)) return true;
    await sleep(150);
  }
  return false;
}
const api = (path) => evaluate(`fetch(${JSON.stringify(path)},{credentials:'same-origin',headers:{'X-Verdict-Request':'1'}}).then(r=>r.json())`);
const record = {};
try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto(`${BASE}/lab/r10/candidates/c1/signin.html`, 700);
  await evaluate(`(()=>{const set=(id,v)=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))};set('tenant_id','org-59dc5a55a3183ece');set('subject','approver-r11');set('passphrase','r11-approver-passphrase-01');document.getElementById('signin-form').requestSubmit();return true})()`);
  await sleep(2200);
  record.signed_in = (await evaluate("location.pathname")).includes("app.html");
  await goto(`${BASE}/lab/r10/candidates/c2/app.html#/approvals`, 2000);
  await click(`[data-select="${PROPOSAL}"]`);
  await waitFor("!!document.querySelector('.dec')", 8000);
  await sleep(500);
  record.before = await api(`/v1/loans/${LOAN}`);
  record.queue = await evaluate("JSON.stringify([...document.querySelectorAll('[data-select]')].map(b=>({id:b.dataset.select,text:b.innerText.replace(/\\s+/g,' ')})))");
  record.layout = JSON.parse(await evaluate(`JSON.stringify({
    queue: (()=>{const q=document.querySelector('.appr-queue--l');const r=document.querySelector('.appr-item');return q?{grid:getComputedStyle(q).display,row:getComputedStyle(r).display,cols:getComputedStyle(r).gridTemplateColumns,w:Math.round(r.getBoundingClientRect().width)}:null})(),
    dec: (()=>{const d=document.querySelector('.dec');return d?{w:Math.round(d.getBoundingClientRect().width),h:Math.round(d.getBoundingClientRect().height),body:getComputedStyle(document.querySelector('.dec__body')).display}:null})(),
    overflow: document.documentElement.scrollWidth > innerWidth
  })`));
  await shot("c2-approval-fixed");
  await click("[data-approve]");
  await waitFor("!!document.querySelector('.sheet [data-confirm]')", 4000);
  await sheetShot();
  await click(".sheet [data-confirm]");
  await waitFor("!document.querySelector('.sheet')", 12000);
  await sleep(1500);
  let after = await api(`/v1/loans/${LOAN}`);
  for (let i = 0; i < 20 && after.version <= record.before.version; i += 1) { await sleep(500); after = await api(`/v1/loans/${LOAN}`); }
  const prop = await api(`/v1/proposals/${PROPOSAL}`);
  record.after = { proposal: prop.status, version: after.version, credit: after.snapshot?.cure_credit_minor, readiness: after.readiness };
  record.toast = await evaluate("(document.querySelector('.toast')||{}).innerText||''");
  record.problems = problems.slice(0, 6);
  await shot("c2-approved-fixed");
  console.log(JSON.stringify(record, null, 2));
} finally {
  writeFileSync(`${OUT}/ledger.json`, JSON.stringify(record, null, 2) + "\n");
  ws.close(); chrome.kill();
}

async function sheetShot() {
  const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/c2-approve-confirm-fixed.png`, Buffer.from(png.data, "base64"));
}
