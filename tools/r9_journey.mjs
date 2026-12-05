/**
 * Round 9 browser acceptance: the complete customer journey through visible controls.
 *
 * One sequential run over Chrome DevTools Protocol. Each step opens the role's own
 * profile, drives the form with CDP mouse events and real text insertion, asserts on
 * visible text, and saves evidence under var/r9-acceptance/step-NN/.
 *
 *   node tools/r9_journey.mjs --fresh   # wipe browser profiles and evidence, new run
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768";
const APP = `${BASE}/lab/r7`;
const OUT = "var/r9-acceptance";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PASS = "harborline-passphrase-01";
const ORG = readFileSync("var/r9-workspace/tenant.txt", "utf8").trim();
const ADMIN = JSON.parse(readFileSync("var/r9-workspace/admin.json", "utf8"));
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, item, i, all) => {
  if (item.startsWith("--")) acc.push([item.slice(2), all[i + 1]]);
  return acc;
}, []));

if (args.fresh) {
  rmSync(OUT, { recursive: true, force: true });
  rmSync("var/r9-profiles", { recursive: true, force: true });
  rmSync("var/r9-workspace/staff-invitations.json", { force: true });
  rmSync("var/r9-workspace/counterparty.json", { force: true });
  rmSync("var/r9-workspace/loan-id.txt", { force: true });
}
mkdirSync(OUT, { recursive: true });

let steps = [];
const record = (step, data) => {
  const entry = { step, at: new Date().toISOString(), ...data };
  steps = steps.filter((s) => s.step !== step);
  steps.push(entry);
  steps.sort((a, b) => a.step - b.step);
  writeFileSync(`${OUT}/steps.json`, JSON.stringify(steps, null, 2));
  console.log(`STEP ${step} ${entry.status} ${entry.note || ""}`);
};
let cursor = 0;

function launch(profile, port) {
  return spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${port}`,
    `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r9-profiles/${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "about:blank",
  ], { stdio: "ignore" });
}

async function endpoint(port) {
  for (let i = 0; i < 80; i += 1) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
      if (r.ok) return (await r.json()).webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("devtools never ready");
}

const REQUESTS = [];
const PROBLEMS = [];

async function open(profile, port) {
  const proc = launch(profile, port);
  const ws = new WebSocket(await endpoint(port));
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      return m.error ? rej(new Error(m.error.message)) : res(m.result);
    }
    if (m.method === "Network.responseReceived") {
      const url = m.params.response.url;
      if (url.includes("/v1/")) REQUESTS.push({ method: m.params.response.requestHeadersText ? "?" : "", path: url.replace(BASE, ""), status: m.params.response.status });
    }
    if (m.method === "Runtime.exceptionThrown") PROBLEMS.push((m.params.exceptionDetails.exception?.description || "exception").split("\n")[0]);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") PROBLEMS.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = id++;
    pending.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ""}`);
    return r.result.value;
  };
  const viewport = (w, h) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const goto = async (url, wait = 1200) => { await send("Page.navigate", { url }); await sleep(wait); };
  const text = () => evaluate("document.body.innerText");
  const url = () => evaluate("location.href");

  const rect = (target) => evaluate(`(() => {
    const t = ${JSON.stringify(target)};
    let el = null;
    try { el = document.querySelector(t); } catch {}
    if (!el) {
      const nodes = [...document.querySelectorAll('button, a, [role=button], [role=tab], input, select, textarea, summary')];
      const low = t.trim().toLowerCase();
      el = nodes.find(n => ((n.innerText || n.value || n.getAttribute('aria-label') || '').trim().toLowerCase()) === low)
        || nodes.find(n => ((n.innerText || n.getAttribute('aria-label') || '').trim().toLowerCase()).includes(low));
    }
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName, text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 80) };
  })()`);

  const click = async (target, wait = 500) => {
    let r = null;
    for (let attempt = 0; attempt < 14 && !r; attempt += 1) {
      r = await rect(target);
      if (!r) await sleep(300);
    }
    if (!r) throw new Error(`no element: ${target}`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await sleep(wait);
    return r;
  };

  const type = async (selector, value) => {
    const r = await rect(selector);
    if (!r) throw new Error(`no field: ${selector}`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) { el.focus(); el.select?.(); } })()`);
    await send("Input.insertText", { text: value });
    await sleep(120);
  };

  const select = async (selector, label) => {
    await click(selector);
    await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      const opt = [...el.options].find(o => (o.textContent || '').trim().toLowerCase() === ${JSON.stringify(String(label).toLowerCase())})
        || [...el.options].find(o => (o.textContent || '').trim().toLowerCase().includes(${JSON.stringify(String(label).toLowerCase())}));
      if (opt) { el.value = opt.value; el.dispatchEvent(new Event('change', { bubbles: true })); }
    })()`);
    await sleep(200);
  };

  const waitText = async (needle, timeout = 12000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const body = await text();
      if (String(body).toLowerCase().includes(String(needle).toLowerCase())) return body;
      await sleep(400);
    }
    throw new Error(`text not seen: ${needle}`);
  };

  const shot = async (file, w = 1440, h = 900) => {
    await viewport(w, h);
    await sleep(450);
    const data = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    mkdirSync(file.replace(/\/[^/]+$/, ""), { recursive: true });
    writeFileSync(file, Buffer.from(data.data, "base64"));
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await viewport(1440, 900);
  return { send, evaluate, goto, click, type, select, text, url, shot, viewport, waitText,
    close: () => { Promise.resolve(send("Browser.close")).catch(() => {}).finally(() => setTimeout(() => proc.kill(), 350)); } };
}

async function ensureSignedIn(s, subject, passphrase = PASS) {
  await s.goto(`${APP}/app.html#/overview`, 1800);
  if (/app\.html/.test(await s.url())) return "already signed in";
  await s.goto(`${APP}/signin.html`, 1600);
  await s.type("#tenant_id", ORG);
  await s.type("#subject", subject);
  await s.type("#passphrase", passphrase);
  await s.click('#signin-form button[type="submit"]', 2600);
  return (await s.url()).includes("app.html") ? "signed in" : `still at ${await s.url()}`;
}

async function acceptInvitation(s, code) {
  await s.goto(`${APP}/signin.html`, 1600);
  await s.click("#tab-invite", 300);
  await s.type("#invitation_code", code);
  await s.type("#new_passphrase", PASS);
  await s.click('#invite-form button[type="submit"]', 3000);
  return s.url();
}

function folder(n) {
  const dir = `${OUT}/step-${String(n).padStart(2, "0")}`;
  mkdirSync(dir, { recursive: true });
  return dir;
}

function evidencePath(n) { return folder(n); }

async function step(n, name, fn) {
  const dir = folder(n);
  const before = REQUESTS.length;
  try {
    const result = await fn(dir);
    record(n, {
      name,
      status: result.status || "passed",
      note: result.note || "",
      asserted: (result.asserted || "").slice(0, 600),
      url: result.url || "",
      mechanism: result.mechanism || "CDP mouse (Input.dispatchMouseEvent) + real text insertion",
      requests: REQUESTS.slice(before).slice(-12),
      captures: result.captures || [],
    });
    return result;
  } catch (error) {
    record(n, {
      name,
      status: "failed",
      note: String(error.message).slice(0, 300),
      requests: REQUESTS.slice(before).slice(-12),
    });
    throw error;
  }
}

export { open, step, evidencePath, record, ORG, ADMIN, PASS, APP, BASE, OUT, steps };
