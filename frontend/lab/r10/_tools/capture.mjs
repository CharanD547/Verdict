/**
 * Round 10 identity captures.
 *
 * Headless Chrome over CDP; signs in once against the same-origin sandbox, then
 * captures each identity's homepage, dashboard and loan investigation at exact
 * device metrics. Writes PNGs plus a machine record per identity.
 *
 *   node frontend/lab/r10/_tools/capture.mjs --tenant org-... \
 *     --subject closer-account --passphrase ... --loan loan-...
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, item, index, all) => {
    if (item.startsWith("--")) acc.push([item.slice(2), all[index + 1]]);
    return acc;
  }, []),
);
const BASE = args.base || "http://127.0.0.1:8768";
const OUT = args.out || "frontend/lab/r10";
const PORT = Number(args.port || 9417);
const CHROME = args.chrome || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const LOAN = args.loan || "";
const IDS = args.only ? [args.only] : ["v01", "v02", "v03", "v04"];
const SIZES = { desktop: [1440, 900], wide: [1280, 800], tablet: [768, 1024], mobile: [390, 844] };

mkdirSync(`${OUT}/shots`, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r10-capture-profile`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "--hide-scrollbars",
  "about:blank",
], { stdio: "ignore" });

async function endpoint(path) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}${path}`);
      if (response.ok) return response.json();
    } catch { /* still starting */ }
    await sleep(250);
  }
  throw new Error("devtools endpoint never became ready");
}

await endpoint("/json/version");
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

let nextId = 1;
const pending = new Map();
let problems = [];
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
    return;
  }
  if (message.method === "Runtime.exceptionThrown") {
    problems.push(message.params.exceptionDetails.exception?.description?.split("\n")[0] || "exception");
  }
  if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
    problems.push("console: " + message.params.args.map((arg) => arg.value ?? arg.description).join(" ").slice(0, 140));
  }
};

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

async function goto(url, wait = 900) {
  await send("Page.navigate", { url });
  await sleep(wait);
}

const record = {};

async function capture(identity, label, width, height, url, note = "") {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  problems = [];
  await goto(url, 1300);
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const file = `${OUT}/${identity}/shots/${label}.png`;
  writeFileSync(file, Buffer.from(shot.data, "base64"));
  const state = await evaluate(`JSON.stringify({sw: document.documentElement.scrollWidth, iw: innerWidth, title: document.title, h1: (document.querySelector('main h1, .page-head h1')||{}).textContent||''})`);
  const parsed = JSON.parse(state);
  if (parsed.sw > parsed.iw) {
    parsed.offenders = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map(el => el.tagName + '.' + (el.className || '').toString().split(' ').slice(0, 2).join('.') + ' r=' + Math.round(el.getBoundingClientRect().right)))`));
    console.log("  offenders", JSON.stringify(parsed.offenders));
  }
  record[identity] ||= [];
  record[identity].push({ label, width, height, file, scrollWidth: parsed.sw, innerWidth: parsed.iw, title: parsed.title, h1: parsed.h1.trim().slice(0, 80), consoleProblems: problems.slice(0, 4), note });
  console.log(`${identity} ${label} ${width}x${height} sw=${parsed.sw} err=${problems.length} ${parsed.h1.trim().slice(0, 48)}`);
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await goto(`${BASE}/lab/r10/v01/signin.html`, 900);
  if (args.tenant && args.subject && args.passphrase) {
    await evaluate(`(() => {
      const set = (id, value) => { const el = document.getElementById(id); el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set('tenant_id', ${JSON.stringify(args.tenant)});
      set('subject', ${JSON.stringify(args.subject)});
      set('passphrase', ${JSON.stringify(args.passphrase)});
      document.getElementById('signin-form').requestSubmit();
      return 'submitted';
    })()`);
    await sleep(1800);
    console.log("sign-in ->", await evaluate("location.pathname"));
  }

  for (const id of IDS) {
    for (const [label, [width, height]] of Object.entries(SIZES)) {
      await capture(id, `home-${label}`, width, height, `${BASE}/lab/r10/${id}/index.html`);
    }
  }
  for (const id of IDS) {
    for (const [label, [width, height]] of Object.entries(SIZES)) {
      await capture(id, `dashboard-${label}`, width, height, `${BASE}/lab/r10/${id}/app.html#/overview`);
    }
  }
  if (LOAN) {
    for (const id of IDS) {
      for (const [label, [width, height]] of Object.entries(SIZES)) {
        await capture(id, `investigation-${label}`, width, height, `${BASE}/lab/r10/${id}/app.html#/loans/${LOAN}`);
      }
    }
  }
  for (const id of IDS) {
    await capture(id, "loans-desktop", 1440, 900, `${BASE}/lab/r10/${id}/app.html#/loans`);
    await capture(id, "loannew-desktop", 1440, 900, `${BASE}/lab/r10/${id}/app.html#/loans/new`);
    await capture(id, "approvals-desktop", 1440, 900, `${BASE}/lab/r10/${id}/app.html#/approvals`);
    await capture(id, "signin-desktop", 1440, 900, `${BASE}/lab/r10/${id}/signin.html`);
    await capture(id, "signin-mobile", 390, 844, `${BASE}/lab/r10/${id}/signin.html`);
  }
} finally {
  writeFileSync(`${OUT}/captures.json`, JSON.stringify(record, null, 2));
  console.log("wrote", `${OUT}/captures.json`);
  ws.close();
  chrome.kill();
}
