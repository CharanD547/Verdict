/** Prove the counterparty acceptance loop in both compositions.
 * Creates nothing: uses the two invitations already recorded in
 * var/r11/final/counterparty-tasks.json, accepts each through the public
 * invitation form, submits the permitted insurance fields and screenshots
 * the validated receipt. Run after tools/r11_final_pages.mjs.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768/lab/r10/candidates";
const allTasks = JSON.parse(readFileSync("var/r11/final/counterparty-tasks.json", "utf8"));
const tasks = process.env.ONLY ? allTasks.filter((task) => task.candidate === process.env.ONLY) : allTasks;
const PORT = 9479;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-counterparty-profile`,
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
const results = [];
try {
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  for (const task of tasks) {
    await send("Network.clearBrowserCookies");
    await send("Page.navigate", { url: `${BASE}/${task.candidate}/signin.html?tab=invite&code=${encodeURIComponent(task.code)}` });
    await sleep(1000);
    await ev(`(()=>{const p=document.getElementById('new_passphrase');p.value='r11-counterparty-passphrase-01';p.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('invite-form').requestSubmit();return true})()`);
    await sleep(2600);
    const accepted = JSON.parse(await ev(`JSON.stringify({url:location.href,path:location.pathname,hash:location.hash,h1:(document.querySelector('h1')||{}).innerText||'',peer:!!document.querySelector('.peer'),body:(document.body.innerText||'').replace(/\\s+/g,' ').slice(0,220)})`));
    const landed = accepted.path.includes("app.html") && accepted.hash.includes(`/task/${task.task_id}`);
    if (landed) {
      await ev(`(()=>{const set=(n,v)=>{const e=document.querySelector('[name="'+n+'"]');if(!e)return false;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true};set('binder_status','BOUND');set('coverage_amount_minor','450000');set('annual_premium_minor','1850');set('effective_date','2026-12-01');document.querySelector('[data-task-form]').requestSubmit();return true})()`);
      await sleep(3000);
    }
    const submitted = JSON.parse(await ev(`JSON.stringify({url:location.href,h1:(document.querySelector('h1')||{}).innerText||'',body:(document.body.innerText||'').replace(/\\s+/g,' ').slice(0,500),peer:!!document.querySelector('.peer'),sw:document.documentElement.scrollWidth,iw:innerWidth})`));
    const captured = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(`var/r11/final/${task.candidate}-counterparty.png`, Buffer.from(captured.data, "base64"));
    await send("Page.reload"); await sleep(2600);
    const reloaded = JSON.parse(await ev(`JSON.stringify({url:location.href,h1:(document.querySelector('h1')||{}).innerText||'',body:(document.body.innerText||'').replace(/\s+/g,' ').slice(0,700),sw:document.documentElement.scrollWidth,iw:innerWidth})`));
    const reloadedShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(`var/r11/final/${task.candidate}-counterparty-reload.png`, Buffer.from(reloadedShot.data, "base64"));
    const validated = /received and validated|Evidence accepted/i.test(submitted.body);
    const receiptHeld = /BOUND/.test(reloaded.body) && /450,000/.test(reloaded.body);
    const result = { ...task, code: undefined, landed, acceptedH1: accepted.h1, acceptedURL: accepted.url, validated, receiptHeld, submittedH1: submitted.h1, submittedURL: submitted.url, overflow: submitted.sw !== submitted.iw || reloaded.sw !== reloaded.iw, body: submitted.body, reloadBody: reloaded.body };
    results.push(result);
    console.log(task.candidate, { landed, acceptedH1: accepted.h1, validated, receiptHeld, url: submitted.url, overflow: result.overflow });
  }
  writeFileSync(`var/r11/final/counterparty${process.env.ONLY ? `-${process.env.ONLY}` : ""}.json`, JSON.stringify(results, null, 2) + "\n");
  console.log("pass", results.filter((r) => r.landed && r.validated && r.receiptHeld && !r.overflow).length, "/", results.length);
} finally { ws.close(); chrome.kill(); }
