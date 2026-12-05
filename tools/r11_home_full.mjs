/** Capture the two final homepages as full-page PNG records. */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768/lab/r10/candidates";
const PORT = 9477;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-full-profile`,
  "--no-first-run", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", "about:blank",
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
  for (const candidate of ["c1", "c2"]) {
    await send("Page.navigate", { url: `${BASE}/${candidate}/index.html` }); await sleep(2600);
    await ev("sessionStorage.setItem('verdict-intro','seen');sessionStorage.setItem('verdict-intro-c2','seen');'ok'");
    const height = await ev("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)");
    const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1440, height, scale: 1 } });
    writeFileSync(`var/r11/final/${candidate}-home-full-final.png`, Buffer.from(png.data, "base64"));
    console.log(candidate, "full", 1440, height);
  }
} finally { ws.close(); chrome.kill(); }
