/** Final delivery captures: sign-in, workspace, portfolio, flagship, documents
 * and administration at 1440x900, 1280x800, 768x1024 and 390x844. */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768/lab/r10/candidates";
const OUT = "var/r11/final";
const PORT = 9457;
mkdirSync(OUT, { recursive: true });
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-final-profile`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
  "--autoplay-policy=no-user-gesture-required", "about:blank",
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
const pending = new Map();
let problems = [];
ws.onmessage = (event) => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id); pending.delete(m.id);
    if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
    return;
  }
  if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description?.split("\n")[0] || m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 180));
};
function send(method, params = {}) {
  const id = seq++;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const sizes = [[1440, 900], [1280, 800], [768, 1024], [390, 844]];
const record = [];
async function capture(candidate, route, label, width, height) {
  problems = [];
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${BASE}/${candidate}/${route}` });
  await sleep(route.includes("app.html") ? 1900 : 1100);
  if (route.includes("app.html#/overview")) {
    await evaluate("sessionStorage.setItem('verdict-intro','1');sessionStorage.setItem('verdict-intro-c2','1');'ok'");
  }
  const state = JSON.parse(await evaluate(`JSON.stringify({
    url: location.href,
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    h1: (document.querySelector('h1')||{}).innerText||'',
    h1font: (()=>{const el=document.querySelector('h1');if(!el)return'';const s=getComputedStyle(el);return s.fontSize+' / '+s.lineHeight})(),
    empty: !!(document.querySelector('.first, .empty, [data-empty]')),
    app: !!document.querySelector('#app .app'),
    body: (document.body.innerText||'').replace(/\\s+/g,' ').slice(0,180)
  })`));
  const name = `${candidate}-${label}-${width}x${height}`;
  const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(png.data, "base64"));
  const errors = [...problems];
  record.push({ name, width, height, ...state, problems: errors });
  console.log(`${name} sw=${state.sw}/${state.iw} h1=${state.h1font} app=${state.app} empty=${state.empty} err=${errors.length}${errors.length ? " :: " + errors[0] : ""}`);
}
async function clearSession() { await send("Network.clearBrowserCookies"); }
async function signin(candidate, tenant, subject, passphrase) {
  await clearSession();
  await send("Page.navigate", { url: `${BASE}/${candidate}/signin.html` });
  await sleep(900);
  await evaluate(`(()=>{const set=(id,v)=>{const el=document.getElementById(id);if(!el)return false;el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));return true};
    set('tenant_id',${JSON.stringify(tenant)});set('subject',${JSON.stringify(subject)});set('passphrase',${JSON.stringify(passphrase)});
    document.getElementById('signin-form').requestSubmit();return true})()`);
  await sleep(2300);
  return (await evaluate("location.pathname")).includes("app.html");
}
try {
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  for (const candidate of ["c1", "c2"]) {
    for (const [w, h] of sizes) await capture(candidate, "signin.html", "signin", w, h);
  }
  const closer = await signin("c1", "org-59dc5a55a3183ece", "closer-r11", "r11-closer-passphrase-01");
  record.push({ step: "closer-signed-in", closer });
  for (const candidate of ["c1", "c2"]) {
    for (const [w, h] of sizes) await capture(candidate, "app.html#/overview", "overview", w, h);
    for (const [route, label] of [
      ["app.html#/loans", "portfolio"],
      ["app.html#/loans/new", "newloan"],
      ["app.html#/loans/loan-358fe470a62abc67/examine", "examine"],
      ["app.html#/loans/loan-358fe470a62abc67/documents", "documents"],
      ["app.html#/loans/loan-358fe470a62abc67/correction", "correction"],
      ["app.html#/tasks", "tasks"],
      ["app.html#/activity", "activity"],
      ["app.html#/settings", "settings"],
    ]) for (const [w, h] of sizes) await capture(candidate, route, label, w, h);
  }
  const empty = await signin("c1", "org-2b2658895c056116", "closer-empty", "r11-empty-passphrase-01");
  record.push({ step: "empty-signed-in", empty });
  for (const candidate of ["c1", "c2"]) {
    for (const [w, h] of sizes) await capture(candidate, "app.html#/overview", "empty", w, h);
  }
  const approver = await signin("c1", "org-59dc5a55a3183ece", "approver-r11", "r11-approver-passphrase-01");
  record.push({ step: "approver-signed-in", approver });
  for (const candidate of ["c1", "c2"]) {
    for (const [w, h] of sizes) await capture(candidate, "app.html#/approvals", "approvals", w, h);
    for (const [w, h] of sizes) await capture(candidate, "app.html#/overview", "approver", w, h);
  }
  const admin = await signin("c1", "org-59dc5a55a3183ece", "admin-r11", "r11-admin-passphrase-01");
  record.push({ step: "admin-signed-in", admin });
  for (const candidate of ["c1", "c2"]) {
    for (const [w, h] of sizes) await capture(candidate, "app.html#/settings", "admin", w, h);
    for (const [w, h] of sizes) await capture(candidate, "app.html#/overview", "adminoverview", w, h);
  }
} finally {
  writeFileSync(`${OUT}/pages.json`, JSON.stringify(record, null, 2));
  ws.close(); chrome.kill();
}
