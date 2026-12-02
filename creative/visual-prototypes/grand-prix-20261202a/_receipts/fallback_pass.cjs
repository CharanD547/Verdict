"use strict";
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..");
const candidate = process.argv[2];
const round = process.argv[3] || "round-1";
const baseUrl = process.env.GP_URL || "http://127.0.0.1:4173";
if (!candidate) throw new Error("usage: node fallback_pass.cjs <candidate> [round]");
const OUT = path.join(ROOT, "_receipts", round, "fallback", candidate);
fs.mkdirSync(OUT, { recursive: true });
let id = 0;
const pending = new Map();
let socket;
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); socket.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function evaluate(expression) { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result && r.result.value; }
async function shot(name) { const r = await send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false }); fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.data, "base64")); }
async function main() {
  const targets = await fetch("http://127.0.0.1:9222/json/list").then((r) => r.json());
  const page = targets.find((t) => t.type === "page");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  socket.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result || {}); } });
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const url = `${baseUrl}/${candidate}/index.html`;
  const snapshot = `(() => ({noJS:document.documentElement.classList.contains('no-js'),js:document.documentElement.classList.contains('js'),h1:document.querySelector('h1')?.textContent.trim(),images:document.images.length,broken:[...document.images].filter(i=>i.complete&&!i.naturalWidth).length,visibleFirstImage:(()=>{const i=document.querySelector('.render-stage img');return i?getComputedStyle(i).opacity:null})(),canvas:document.querySelector('canvas')?!document.querySelector('canvas').hidden:null,stateSwitchDisplay:getComputedStyle(document.querySelector('.state-switch')).display,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,workspace:!!document.querySelector('#workspace'),reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches}))()`;
  await send("Emulation.setScriptExecutionDisabled", { value: true });
  await send("Page.navigate", { url }); await sleep(150);
  const noJS = await evaluate(snapshot); await shot("no-js");
  await send("Emulation.setScriptExecutionDisabled", { value: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await send("Page.navigate", { url }); await sleep(250);
  const reducedMotion = await evaluate(snapshot);
  const transition = await evaluate(`(() => {const b=document.querySelector('.state-switch button[data-state="2"],.state-switch button:nth-child(3)');b.click();const i=document.querySelector('.render-stage img.active');return {reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,transitionDuration:getComputedStyle(i).transitionDuration,animations:document.getAnimations().length};})()`);
  await shot("reduced-motion");
  const result = { candidate, url, noJS, reducedMotion, transition, screenshots: ["no-js.png", "reduced-motion.png"], note: "Structural fallback checks; no full WCAG or visual acceptance claim." };
  fs.writeFileSync(path.join(OUT, "fallback-pass.json"), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2)); socket.close();
}
main().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
