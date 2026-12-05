/** Exercise the creation form and the document intake against the server.
 * Creates one additional synthetic case in the disposable R11 organisation. */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768/lab/r10/candidates";
const OUT = "var/r11/final";
const PORT = 9467;
mkdirSync(OUT, { recursive: true });
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-create-profile`,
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
let seq = 1; const waiting = new Map(); const problems = [];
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
async function shot(name) {
  const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(png.data, "base64"));
}
async function waitFor(expression, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { if (await ev(expression)) return true; await sleep(200); }
  return false;
}
const record = {};
try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${BASE}/c1/signin.html` }); await sleep(700);
  await ev(`(()=>{const s=(i,v)=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};
    s('tenant_id','org-59dc5a55a3183ece');s('subject','closer-r11');s('passphrase','r11-closer-passphrase-01');
    document.getElementById('signin-form').requestSubmit();return 1})()`);
  await sleep(2100);
  await send("Page.navigate", { url: `${BASE}/c1/app.html#/loans/new` }); await sleep(1800);
  record.form = await ev("!!document.querySelector('[data-loan-form]')");
  await ev(`(()=>{const s=(i,v)=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};
    s('reference','SYN-R11-0615-C');s('principal','412000.00');s('rate','6.875');s('payment','2706.90');
    s('term','360');s('closing','2026-12-18');s('issued','2026-11-20');s('apr','7.1163');s('financeCharge','562686.28');
    document.querySelector('[data-create]').click();return 1})()`);
  const created = await waitFor("!!document.querySelector('.sheet')", 12000);
  record.created = created;
  record.sheet = await ev("(document.querySelector('.sheet')||{}).innerText||''");
  await shot("c3-created");
  if (created) await ev("document.querySelector('.sheet [data-confirm]').click()");
  await sleep(1800);
  record.hash = await ev("location.hash");
  const id = (record.hash.match(/loans\/(loan-[a-z0-9]+)/) || [])[1];
  record.loan_id = id;
  if (id) {
    record.loan_v1 = await ev(`fetch('/v1/loans/${id}',{credentials:'same-origin',headers:{'X-Verdict-Request':'1'}}).then(r=>r.json()).then(d=>({version:d.version,status:d.readiness,ref:d.external_ref}))`);
    await send("Page.navigate", { url: `${BASE}/c1/app.html#/loans/${id}/documents` }); await sleep(1800);
    record.sample_button = await ev("!!document.querySelector('[data-sample]')");
    await ev("document.querySelector('[data-sample]').click()");
    await waitFor("!document.querySelector('[data-upload-submit]').disabled", 8000);
    record.sample_loaded = await ev("document.getElementById('upload-status').innerText");
    await ev("document.querySelector('[data-upload-submit]').click()");
    await sleep(3000);
    record.upload_status = await ev("document.getElementById('upload-status').innerText");
    await shot("c3-documents");
    let fresh = null;
    for (let i = 0; i < 20; i += 1) {
      await sleep(1500);
      fresh = await ev(`fetch('/v1/loans/${id}',{credentials:'same-origin',headers:{'X-Verdict-Request':'1'}}).then(r=>r.json()).then(d=>({version:d.version,cd:d.snapshot?.disclosures?.cd?.revision||0,status:d.readiness}))`);
      if (fresh.cd > 0) break;
    }
    record.after_upload = fresh;
    record.findings = await ev(`fetch('/v1/loans/${id}',{credentials:'same-origin',headers:{'X-Verdict-Request':'1'}}).then(r=>r.json()).then(d=>({findings:(d.latest_evaluation?.findings||[]).map(f=>({rule:f.rule_id,status:f.status,shortfall:f.intermediates?.shortfall_minor??null}))}))`);
  }
  record.problems = problems.slice(0, 5);
  console.log(JSON.stringify(record, null, 2));
} finally {
  writeFileSync(`${OUT}/creation.json`, JSON.stringify(record, null, 2) + "\n");
  ws.close(); chrome.kill();
}
