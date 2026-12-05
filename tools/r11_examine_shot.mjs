/** Recapture the examination surfaces after moving the finding primitives to ws.css. */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768/lab/r10/candidates";
const PORT = 9481;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-examine-profile`,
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
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${BASE}/c2/signin.html` }); await sleep(900);
  await ev(`(()=>{const set=(i,v)=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('tenant_id','org-59dc5a55a3183ece');set('subject','closer-r11');set('passphrase','r11-closer-passphrase-01');document.getElementById('signin-form').requestSubmit();return true})()`);
  await sleep(2200);
  for (const [w, h] of [[1440, 900], [1280, 800], [390, 844]]) {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${BASE}/c2/app.html#/loans/loan-358fe470a62abc67/examine` });
    await sleep(1900);
    const state = JSON.parse(await ev(`JSON.stringify({sw:document.documentElement.scrollWidth,iw:innerWidth,h1:(document.querySelector('h1')||{}).innerText||'',finding:(document.querySelector('.finding')||{}).innerText||''})`));
    const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(`var/r11/final/c2-examine-${w}x${h}.png`, Buffer.from(png.data, "base64"));
    console.log(`c2-examine-${w}x${h}`, state.sw, state.iw, state.h1, state.finding.slice(0, 80));
  }
} finally { ws.close(); chrome.kill(); }
