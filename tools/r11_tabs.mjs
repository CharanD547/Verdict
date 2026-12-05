/** Measure the case tab strip to find why History is clipped at desktop widths. */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768/lab/r10/candidates";
const PORT = 9461;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-tabs-profile`,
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
let seq = 1; const waiting = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); } };
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = seq++; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${BASE}/c1/signin.html` }); await sleep(700);
  await ev(`(()=>{const s=(i,v)=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};
    s('tenant_id','org-59dc5a55a3183ece');s('subject','closer-r11');s('passphrase','r11-closer-passphrase-01');
    document.getElementById('signin-form').requestSubmit();return 1})()`);
  await sleep(2100);
  for (const candidate of ["c1", "c2"]) {
    await send("Page.navigate", { url: `${BASE}/${candidate}/app.html#/loans/loan-358fe470a62abc67/examine` });
    await sleep(1800);
    const data = await ev(`JSON.stringify({
      viewport: innerWidth,
      tabs: [...document.querySelectorAll('.tabs')].map(t=>{const r=t.getBoundingClientRect();const cs=getComputedStyle(t);return {
        w:Math.round(r.width), h:Math.round(r.height), sw:t.scrollWidth, cw:t.clientWidth,
        display:cs.display, gridColumn:cs.gridColumn, maxWidth:cs.maxWidth, overflow:cs.overflowX,
        parent:t.parentElement.className,
        children:[...t.children].map(c=>{const q=c.getBoundingClientRect();return {text:c.textContent.trim(),x:Math.round(q.x),w:Math.round(q.w)}})
      }}),
      body: document.querySelector('#inv-body')?.getBoundingClientRect().width
    })`);
    console.log(candidate, data);
  }
} finally { ws.close(); chrome.kill(); }
