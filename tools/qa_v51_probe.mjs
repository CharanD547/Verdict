/** V5.1 QA probe: sign in against a running preview and capture every changed
 * screen at desktop and mobile, recording console errors, failed requests and
 * horizontal overflow. Read-only: it navigates and screenshots only.
 *
 *   node tools/qa_v51_probe.mjs --base http://127.0.0.1:8121 \
 *     --tenant org-... --subject closer-account --passphrase ... \
 *     --loan loan-... --out var/qa-cycle/shots
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, item, index, all) => {
  if (item.startsWith("--")) acc.push([item.slice(2), all[index + 1]]);
  return acc;
}, []));
const BASE = (args.base || "http://127.0.0.1:8121").replace(/\/$/, "");
const PORT = Number(args.port || 9437);
const OUT = args.out || "var/qa-cycle/shots";
const CHROME = args.chrome || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const LOAN = args.loan || "";
const PROFILE = `${process.cwd().replaceAll("\\", "/")}/var/qa-cycle/chrome-profile`;
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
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

let id = 1;
const pending = new Map();
let problems = [];
let failed = [];
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    return;
  }
  if (message.method === "Runtime.exceptionThrown") {
    problems.push(message.params.exceptionDetails.exception?.description?.split("\n")[0] || message.params.exceptionDetails.text);
  }
  if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
    problems.push("console: " + message.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
  }
  if (message.method === "Network.loadingFailed") failed.push(`${message.params.requestId}: ${message.params.errorText}`);
  if (message.method === "Network.responseReceived" && message.params.response.status >= 400) {
    failed.push(`${message.params.response.status} ${message.params.response.url}`);
  }
};
function send(method, params = {}) {
  const next = id++;
  return new Promise((resolve, reject) => {
    pending.set(next, { resolve, reject });
    ws.send(JSON.stringify({ id: next, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function goto(url, wait = 1400) {
  await send("Page.navigate", { url });
  await sleep(wait);
}
const record = [];

async function visit(name, width, height, url) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  problems = []; failed = [];
  await goto(url);
  await sleep(500);
  const state = JSON.parse(await evaluate(`JSON.stringify({
    ready: document.documentElement.dataset.wsReady || '',
    title: document.title,
    h1: (document.querySelector('#view h1') || {}).textContent || '',
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    text: (document.querySelector('#view') || document.body).innerText.replace(/\\s+/g, ' ').slice(0, 900)
  })`));
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}-${width}x${height}.png`, Buffer.from(shot.data, "base64"));
  if (state.sw > state.iw + 1) {
    state.offenders = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('#view *')]
      .filter(el => el.getBoundingClientRect().right > innerWidth + 1)
      .slice(0, 6).map(el => el.tagName + '.' + String(el.className).split(' ').slice(0,2).join('.')
        + ' right=' + Math.round(el.getBoundingClientRect().right)))`));
  }
  record.push({ name, width, height, url, ...state, problems: problems.slice(0, 8), failed: failed.slice(0, 8) });
  console.log(`${name} ${width}x${height} h1="${state.h1.trim().slice(0, 50)}" sw=${state.sw}/${state.iw} err=${problems.length} failed=${failed.length}`);
  if (problems.length) console.log("  ", problems.slice(0, 4).join(" || "));
  if (state.offenders) console.log("  overflow", JSON.stringify(state.offenders));
}

const VIEWPORTS = [[1440, 900], [390, 844]];
async function both(name, hash) {
  for (const [w, h] of VIEWPORTS) await visit(name, w, h, `${BASE}/app.html${hash}`);
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await goto(`${BASE}/signin.html?tab=signin`, 900);
  await evaluate(`(() => {
    const set = (id, value) => { const el = document.getElementById(id); el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('tenant_id', ${JSON.stringify(args.tenant || "")});
    set('subject', ${JSON.stringify(args.subject || "")});
    set('passphrase', ${JSON.stringify(args.passphrase || "")});
    document.getElementById('signin-form').requestSubmit();
    return 'submitted';
  })()`);
  await sleep(2600);
  const landed = await evaluate("location.pathname + location.hash");
  console.log("after sign-in:", landed);
  if (!landed.includes("app.html")) throw new Error(`sign-in did not land in the workspace: ${landed}`);

  await both("overview", "#/overview");
  await both("loans", "#/loans");
  await both("tasks", "#/tasks");
  await both("approvals", "#/approvals");
  if (LOAN) {
    await both("examine", `#/loans/${LOAN}/examine`);
    await both("documents", `#/loans/${LOAN}/documents`);
    await both("requests", `#/loans/${LOAN}/requests`);
    await both("correction", `#/loans/${LOAN}/correction`);
    await both("history", `#/loans/${LOAN}/history`);
  }
} finally {
  writeFileSync(`${OUT}/probe.json`, JSON.stringify(record, null, 2));
  console.log("wrote", `${OUT}/probe.json`);
  ws.close();
  chrome.kill();
}
