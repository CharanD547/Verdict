/** Approver acceptance for Round 11.
 *
 * Signs in as the R11 approver, rejects proposal A in the instrument
 * composition, approves proposal B in the ledger composition, and reads the
 * server's own proposal/loan state back. Writes var/r11/decisions/reject.json.
 *
 *   node tools/r11_decision.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768";
const OUT = "var/r11/decisions";
const PORT = 9451;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const pending = JSON.parse(readFileSync("/tmp/r11-pending.json", "utf8"));
const [A, B] = pending;
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-approver-profile`,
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
  const found = await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false; el.click(); return true})()`);
  if (!found) throw new Error(`no element ${selector}`);
}
async function waitFor(expression, timeout = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await evaluate(expression)) return true;
    await sleep(150);
  }
  return false;
}
const api = (path) => evaluate(`fetch(${JSON.stringify(path)},{credentials:'same-origin',headers:{'X-Verdict-Request':'1'}}).then(r=>r.json())`);

const record = { at: new Date().toISOString(), tenant: "org-59dc5a55a3183ece", proposals: pending, steps: [] };

try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await goto(`${BASE}/lab/r10/candidates/c1/signin.html`, 700);
  await evaluate(`(()=>{
    const set=(id,v)=>{const el=document.getElementById(id);el.focus();el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))};
    set('tenant_id','org-59dc5a55a3183ece'); set('subject','approver-r11'); set('passphrase','r11-approver-passphrase-01');
    document.getElementById('signin-form').requestSubmit(); return true;
  })()`);
  await sleep(2200);
  record.signed_in = (await evaluate("location.pathname")).includes("app.html");

  // ── instrument: reject A ────────────────────────────────────────────────
  await goto(`${BASE}/lab/r10/candidates/c1/app.html#/approvals`, 2000);
  const queueA = await evaluate(`JSON.stringify([...document.querySelectorAll('[data-select]')].map(b=>b.dataset.select))`);
  record.steps.push({ step: "instrument-queue", pending: JSON.parse(queueA) });
  await click(`[data-select="${A.proposal_id}"]`);
  await waitFor("!!document.querySelector('[data-reject]:not([disabled])')", 8000);
  const beforeA = await api(`/v1/loans/${A.loan_id}`);
  record.steps.push({ step: "instrument-before", version: beforeA.version, credit: beforeA.snapshot?.cure_credit_minor, readiness: beforeA.readiness });
  await shot("c1-approval-before");

  await click("[data-reject]");
  await waitFor("!!document.querySelector('.sheet [data-confirm]')", 4000);
  await shot("c1-reject-confirm");
  await evaluate(`(()=>{const s=document.querySelector('.sheet select[name="reason"]'); if(s){s.value='EVIDENCE_INSUFFICIENT';s.dispatchEvent(new Event('change',{bubbles:true}))} return true})()`);
  await click(".sheet [data-confirm]");
  await waitFor("!document.querySelector('.sheet')", 12000);
  await sleep(1800);
  const afterA = await api(`/v1/loans/${A.loan_id}`);
  const propA = await api(`/v1/proposals/${A.proposal_id}`);
  record.steps.push({
    step: "instrument-reject", proposal_status: propA.status,
    version_before: beforeA.version, version_after: afterA.version,
    credit_before: beforeA.snapshot?.cure_credit_minor, credit_after: afterA.snapshot?.cure_credit_minor,
    flash: await evaluate("(document.getElementById('appr-flash')||{}).innerText||''"),
    remaining: await evaluate("document.querySelectorAll('[data-select]').length"),
    console: problems.slice(0, 5),
  });
  await shot("c1-rejected");

  // ── ledger: approve B ───────────────────────────────────────────────────
  await goto(`${BASE}/lab/r10/candidates/c2/app.html#/approvals`, 2000);
  await click(`[data-select="${B.proposal_id}"]`);
  await waitFor("!!document.querySelector('[data-approve]:not([disabled])')", 8000);
  const beforeB = await api(`/v1/loans/${B.loan_id}`);
  await shot("c2-approval-before");
  await click("[data-approve]");
  await waitFor("!!document.querySelector('.sheet [data-confirm]')", 4000);
  await shot("c2-approve-confirm");
  await click(".sheet [data-confirm]");
  await waitFor("!document.querySelector('.sheet')", 12000);
  await sleep(1200);
  let afterB = await api(`/v1/loans/${B.loan_id}`);
  for (let i = 0; i < 24 && afterB.version <= beforeB.version; i += 1) {
    await sleep(500);
    afterB = await api(`/v1/loans/${B.loan_id}`);
  }
  const propB = await api(`/v1/proposals/${B.proposal_id}`);
  record.steps.push({
    step: "ledger-approve", proposal_status: propB.status,
    version_before: beforeB.version, version_after: afterB.version,
    credit_before: beforeB.snapshot?.cure_credit_minor, credit_after: afterB.snapshot?.cure_credit_minor,
    readiness: afterB.readiness,
    flash: await evaluate("(document.getElementById('appr-flash')||{}).innerText||''"),
    console: problems.slice(0, 5),
  });
  await shot("c2-approved");
  record.console_problems = problems.slice(0, 10);
} finally {
  writeFileSync(`${OUT}/reject.json`, JSON.stringify(record, null, 2) + "\n");
  console.log(JSON.stringify(record, null, 2));
  ws.close(); chrome.kill();
}
