/** Round 11 runtime probe: sign in through the candidate form, open every
 * workspace route in both compositions, and report page state, console errors,
 * failed requests, overflow and a screenshot for visual inspection.
 *
 *   node tools/r11_probe.mjs --tenant org-... --subject closer-account --passphrase ...
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, item, index, all) => {
  if (item.startsWith("--")) acc.push([item.slice(2), all[index + 1]]);
  return acc;
}, []));
const BASE = args.base || "http://127.0.0.1:8768";
const PORT = Number(args.port || 9431);
const OUT = args.out || "/tmp/r11-probe";
const CHROME = args.chrome || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const LOAN = args.loan || "";
const COMP = args.comp || "c1";
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-probe-profile`,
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
async function goto(url, wait = 1300) {
  await send("Page.navigate", { url });
  await sleep(wait);
}
const record = [];
async function pageShot(name, width, height, url, wait = 900) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  problems = []; failed = [];
  await goto(url, wait);
  const state = JSON.parse(await evaluate(`JSON.stringify({
    title: document.title, h1: (document.querySelector('#panel-title, h1') || {}).textContent || '',
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    body: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 260)
  })`));
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}-${width}x${height}.png`, Buffer.from(shot.data, "base64"));
  record.push({ name, width, height, ...state, problems: problems.slice(0, 5), failed: failed.slice(0, 5) });
  console.log(`${name} ${width}x${height} h1="${state.h1.trim().slice(0, 40)}" sw=${state.sw}/${state.iw} err=${problems.length}`);
}
async function visit(name, width, height, url) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  problems = []; failed = [];
  await goto(url);
  const state = JSON.parse(await evaluate(`JSON.stringify({
    ready: document.documentElement.dataset.wsReady || '',
    title: document.title,
    h1: (document.querySelector('#view h1') || {}).textContent || '',
    sw: document.documentElement.scrollWidth, iw: innerWidth, vw: (document.querySelector('#view')||document.body).scrollWidth,
    text: (document.querySelector('#view') || document.body).innerText.replace(/\\s+/g, ' ').slice(0, 700),
    nav: [...document.querySelectorAll('[data-nav]')].map(a => a.textContent.trim()).join('|')
  })`));
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}-${width}x${height}.png`, Buffer.from(shot.data, "base64"));
  if (state.sw > state.iw + 1) {
    state.offenders = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('#view *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map(el => el.tagName + '.' + String(el.className).split(' ').slice(0, 2).join('.') + ' right=' + Math.round(el.getBoundingClientRect().right)))`));
  }
  record.push({ name, width, height, ...state, problems: problems.slice(0, 6), failed: failed.slice(0, 6) });
  console.log(`${name} ${width}x${height} h1="${state.h1.trim().slice(0, 50)}" sw=${state.sw}/${state.iw} err=${problems.length} failed=${failed.length}`);
  if (problems.length) console.log("  ", problems.slice(0, 4).join(" || "));
  if (state.offenders) console.log("  overflow", JSON.stringify(state.offenders));
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  for (const candidate of ["c1", "c2"]) {
    await pageShot(`${candidate}-signin`, 1440, 900, `${BASE}/lab/r10/candidates/${candidate}/signin.html?tab=signin`);
    await pageShot(`${candidate}-signin-mobile`, 390, 844, `${BASE}/lab/r10/candidates/${candidate}/signin.html?tab=signin`);
    await pageShot(`${candidate}-invite`, 1440, 900, `${BASE}/lab/r10/candidates/${candidate}/signin.html?tab=invite`);
  }

  await goto(`${BASE}/lab/r10/candidates/${COMP}/signin.html`, 800);
  if (args.tenant && args.subject && args.passphrase) {
    await evaluate(`(() => {
      const set = (id, value) => { const el = document.getElementById(id); el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set('tenant_id', ${JSON.stringify(args.tenant)});
      set('subject', ${JSON.stringify(args.subject)});
      set('passphrase', ${JSON.stringify(args.passphrase)});
      document.getElementById('signin-form').requestSubmit();
      return 'submitted';
    })()`);
    await sleep(2200);
    console.log("after sign-in:", await evaluate("location.pathname + location.hash"));
  }

  const root = `${BASE}/lab/r10/candidates`;
  for (const candidate of ["c1", "c2"]) {
    await visit(`${candidate}-overview`, 1440, 900, `${root}/${candidate}/app.html#/overview`);
    await visit(`${candidate}-overview-mobile`, 390, 844, `${root}/${candidate}/app.html#/overview`);
  }
  if (LOAN) {
    const routes = ["examine", "documents", "requests", "correction", "history"];
    for (const candidate of ["c1", "c2"]) {
      for (const route of routes) {
        await visit(`${candidate}-${route}`, 1440, 900, `${root}/${candidate}/app.html#/loans/${LOAN}/${route}`);
      }
      await visit(`${candidate}-examine-mobile`, 390, 844, `${root}/${candidate}/app.html#/loans/${LOAN}/examine`);
      await visit(`${candidate}-examine-tablet`, 768, 1024, `${root}/${candidate}/app.html#/loans/${LOAN}/examine`);
    }
  }
  for (const candidate of ["c1", "c2"]) {
    await visit(`${candidate}-portfolio`, 1440, 900, `${root}/${candidate}/app.html#/loans`);
    await visit(`${candidate}-newloan`, 1440, 900, `${root}/${candidate}/app.html#/loans/new`);
    await visit(`${candidate}-activity`, 1440, 900, `${root}/${candidate}/app.html#/activity`);
    await visit(`${candidate}-settings`, 1440, 900, `${root}/${candidate}/app.html#/settings`);
    await visit(`${candidate}-approvals`, 1440, 900, `${root}/${candidate}/app.html#/approvals`);
  }
} finally {
  writeFileSync(`${OUT}/probe.json`, JSON.stringify(record, null, 2));
  console.log("wrote", `${OUT}/probe.json`);
  ws.close();
  chrome.kill();
}
