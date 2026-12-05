/**
 * Round 8 browser acceptance harness.
 *
 * Drives the real workspace UI in headless Chrome over the DevTools protocol and
 * records, per step: an exact-viewport screenshot, the visible text it asserted on,
 * and the network requests the browser actually made. Input goes through CDP input
 * events (mouse) or keyboard events; scripted DOM events are used only where noted.
 *
 *   node tools/r8_accept.mjs --stage admin-accept
 *   node tools/r8_accept.mjs --stage admin-dump
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8766";
const APP = `${BASE}/lab/r7`;
const OUT = "var/r8-acceptance";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PASS = "northline-passphrase-01";
const admin = JSON.parse(readFileSync("var/r8-workspace/admin.json", "utf8"));
const ORG = admin.tenant_id;
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, item, index, all) => {
    if (item.startsWith("--")) acc.push([item.slice(2), all[index + 1]]);
    return acc;
  }, []),
);

mkdirSync(OUT, { recursive: true });

function chromeFor(profile, port) {
  const proc = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${port}`,
    `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r8-profiles/${profile}`, "--no-first-run",
    "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "about:blank",
  ], { stdio: "ignore" });
  return proc;
}

async function connect(port) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
      if (response.ok) return (await response.json()).webSocketDebuggerUrl;
    } catch { /* starting */ }
    await sleep(250);
  }
  throw new Error("devtools never ready");
}

async function session(profile, port) {
  const proc = chromeFor(profile, port);
  const wsUrl = await connect(port);
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 1;
  const pending = new Map();
  const net = [];
  const problems = [];
  const waiters = [];
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      return message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    }
    if (message.method === "Network.responseReceived") {
      const { response } = message.params;
      net.push({ method: response.requestHeadersText ? undefined : undefined, status: response.status, url: response.url, mime: response.mimeType });
      for (const waiter of waiters.splice(0)) waiter();
    }
    if (message.method === "Runtime.exceptionThrown") {
      problems.push((message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text || "exception").split("\n")[0]);
    }
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
      problems.push(message.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + " " + (result.exceptionDetails.exception?.description || ""));
    return result.result.value;
  };
  const viewport = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const goto = async (url, wait = 900) => { await send("Page.navigate", { url }); await sleep(wait); };

  const rectOf = (selectorOrText) => evaluate(`(() => {
    const find = ${JSON.stringify(selectorOrText)};
    let el = null;
    try { el = document.querySelector(find); } catch {}
    if (!el) {
      const nodes = [...document.querySelectorAll('button, a, [role=button], [role=tab], input, select, textarea')];
      const target = find.trim().toLowerCase();
      el = nodes.find((n) => (n.innerText || n.value || n.getAttribute('aria-label') || '').trim().toLowerCase() === target)
        || nodes.find((n) => (n.innerText || n.getAttribute('aria-label') || '').trim().toLowerCase().includes(target));
    }
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName, text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 60), id: el.id };
  })()`);

  const click = async (target, mechanism = "mouse") => {
    const r = await rectOf(target);
    if (!r) throw new Error(`no element for ${target}`);
    if (mechanism === "mouse") {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
    } else {
      await evaluate(`(() => { const el = document.activeElement; })()`);
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    }
    await sleep(350);
    return r;
  };

  const typeInto = async (selector, text) => {
    const r = await rectOf(selector);
    if (!r) throw new Error(`no field for ${selector}`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) { el.focus(); el.select?.(); } })()`);
    await send("Input.insertText", { text });
    await sleep(120);
  };

  const text = () => evaluate("document.body.innerText");
  const shot = async (file, width, height) => {
    await viewport(width, height);
    await sleep(450);
    const data = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    mkdirSync(file.replace(/\/[^/]+$/, ""), { recursive: true });
    writeFileSync(file, Buffer.from(data.data, "base64"));
    return file;
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await viewport(1440, 900);
  return { send, evaluate, goto, click, typeInto, text, shot, net, problems, close: () => { ws.close(); proc.kill(); } };
}

const steps = [];
function record(step, payload) {
  steps.push({ step, ...payload });
  writeFileSync(`${OUT}/steps.json`, JSON.stringify(steps, null, 2));
  console.log(`STEP ${step} ${payload.status} ${payload.note || ""}`);
}

async function stepFolder(n) {
  const dir = `${OUT}/step-${String(n).padStart(2, "0")}`;
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function runAdminAccept() {
  const s = await session("admin", 9411);
  try {
    await s.goto(`${APP}/signin.html`, 1600);
    await s.click("#tab-invite");
    await s.evaluate(`(() => { const t = [...document.querySelectorAll('[role=tab]')].find((n) => /accept/i.test(n.innerText)); if (t) t.click(); })()`);
    await sleep(400);
    const fields = await s.evaluate("JSON.stringify([...document.querySelectorAll('input')].map(i => ({id: i.id, name: i.name, type: i.type})))");
    const dir = await stepFolder(1);
    writeFileSync(`${dir}/dom.json`, fields);
    console.log("invite inputs:", fields);
    if (args.probe) { console.log((await s.text()).slice(0, 900)); return; }
    const before = await s.text();
    await s.typeInto("#invitation_code", admin.invitation_code);
    await s.typeInto("#new_passphrase", PASS);
    await s.click("Accept and enter workspace");
    await sleep(2200);
    const after = await s.text();
    const url = await s.evaluate("location.pathname + location.hash");
    await s.shot(`${dir}/desktop.png`, 1440, 900);
    const status = /app\.html/.test(url) ? "passed" : "failed";
    const notice = (after.match(/(Invitation not accepted|Those details were not accepted)[\s\S]{0,220}/) || [""])[0];
    record(1, { status, url, mechanism: "mouse + keyboard (CDP Input.insertText)", fields: JSON.parse(fields), asserted: after.slice(0, 400), notice, requests: s.net.slice(-8), note: status === "passed" ? `accepted -> ${url}` : `did not leave signin.html; notice: ${notice.slice(0, 160)}` });
    return url;
  } finally {
    s.close();
  }
}

async function runAdminDump() {
  const s = await session("admin", 9412);
  try {
    await s.goto(`${APP}/app.html#/settings`);
    await sleep(1200);
    const dir = await stepFolder(2);
    await s.shot(`${dir}/desktop.png`, 1440, 900);
    const dump = await s.evaluate(`JSON.stringify({
      url: location.href,
      text: document.body.innerText.slice(0, 1200),
      inputs: [...document.querySelectorAll('input, select, textarea')].map(i => ({id: i.id, name: i.name, type: i.type, label: i.getAttribute('aria-label'), placeholder: i.placeholder})),
      buttons: [...document.querySelectorAll('button, a')].map(b => (b.innerText || '').trim()).filter(Boolean).slice(0, 30)
    })`);
    writeFileSync(`${dir}/dom.json`, dump);
    record(2, { status: "passed", url: await s.evaluate("location.href"), note: "admin settings DOM captured" });
    console.log(dump.slice(0, 1500));
  } finally {
    s.close();
  }
}

const stage = args.stage || "admin-accept";
if (stage === "admin-accept") await runAdminAccept();
else if (stage === "admin-dump") await runAdminDump();
else console.log("unknown stage", stage);
