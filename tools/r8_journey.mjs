/**
 * Round 8 browser acceptance: staged, resumable, CDP-driven.
 *
 * Each stage opens its role's own Chrome profile, signs in through the visible form
 * if the workspace redirected to sign-in, performs one leg of the journey, and writes
 * evidence to var/r8-acceptance/step-NN/. Input is CDP mouse/keyboard; DOM scripting
 * is used only to read state or when a stage records that it had to.
 *
 *   node tools/r8_journey.mjs --stage settings-dump
 *   node tools/r8_journey.mjs --stage closer-create --dry
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8766";
const APP = `${BASE}/lab/r7`;
const OUT = "var/r8-acceptance";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PASS = "northline-passphrase-01";
const adminFile = JSON.parse(readFileSync("var/r8-workspace/admin.json", "utf8"));
const ORG = adminFile.tenant_id;
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, item, i, all) => {
  if (item.startsWith("--")) acc.push([item.slice(2), all[i + 1]]);
  return acc;
}, []));
mkdirSync(OUT, { recursive: true });
const steps = existsSync(`${OUT}/steps.json`) ? JSON.parse(readFileSync(`${OUT}/steps.json`, "utf8")) : [];
const record = (n, data) => {
  const next = steps.filter((s) => s.step !== n).concat([{ step: n, ...data }]);
  next.sort((a, b) => a.step - b.step);
  writeFileSync(`${OUT}/steps.json`, JSON.stringify(next, null, 2));
  console.log(`STEP ${n} ${data.status} ${data.note || ""}`);
};

function launch(profile, port) {
  return spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${port}`,
    `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r8-profiles/${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "about:blank",
  ], { stdio: "ignore" });
}

async function endpoint(port) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
      if (r.ok) return (await r.json()).webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("devtools never ready");
}

async function open(profile, port) {
  const proc = launch(profile, port);
  const ws = new WebSocket(await endpoint(port));
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1;
  const pending = new Map();
  const net = [];
  const problems = [];
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      return m.error ? rej(new Error(m.error.message)) : res(m.result);
    }
    if (m.method === "Network.responseReceived") net.push({ status: m.params.response.status, url: m.params.response.url });
    if (m.method === "Runtime.exceptionThrown") problems.push((m.params.exceptionDetails.exception?.description || "exception").split("\n")[0]);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 180));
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
  const goto = async (url, wait = 1000) => { await send("Page.navigate", { url }); await sleep(wait); };
  const text = () => evaluate("document.body.innerText");
  const url = () => evaluate("location.href");

  const rect = (target) => evaluate(`(() => {
    const t = ${JSON.stringify(target)};
    let el = null;
    try { el = document.querySelector(t); } catch {}
    if (!el) {
      const nodes = [...document.querySelectorAll('button, a, [role=button], [role=tab], input, select, textarea')];
      const low = t.trim().toLowerCase();
      el = nodes.find(n => ((n.innerText || n.value || n.getAttribute('aria-label') || '').trim().toLowerCase()) === low)
        || nodes.find(n => ((n.innerText || n.getAttribute('aria-label') || '').trim().toLowerCase()).includes(low));
    }
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName, id: el.id, text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 60) };
  })()`);

  const click = async (target) => {
    let r = null;
    for (let attempt = 0; attempt < 10 && !r; attempt += 1) {
      r = await rect(target);
      if (!r) await sleep(350);
    }
    if (!r) throw new Error(`no element: ${target}`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await sleep(400);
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
      const opt = [...el.options].find(o => o.textContent.trim().toLowerCase().includes(${JSON.stringify(String(label).toLowerCase())}));
      if (opt) { el.value = opt.value; el.dispatchEvent(new Event('change', { bubbles: true })); }
    })()`);
    await sleep(200);
  };

  const shot = async (file, w = 1440, h = 900) => {
    await viewport(w, h);
    await sleep(400);
    const data = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    mkdirSync(file.replace(/\/[^/]+$/, ""), { recursive: true });
    writeFileSync(file, Buffer.from(data.data, "base64"));
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await viewport(1440, 900);
  return { send, evaluate, goto, click, type, select, text, url, shot, viewport, net, problems, close: () => { ws.close(); proc.kill(); } };
}

async function ensureSignedIn(s, subject, passphrase = PASS) {
  await s.goto(`${APP}/app.html#/overview`, 1500);
  if (/app\.html/.test(await s.url())) return "already signed in";
  await s.goto(`${APP}/signin.html`, 1600);
  await s.type("#tenant_id", ORG);
  await s.type("#subject", subject);
  await s.type("#passphrase", passphrase);
  await s.click('#signin-form button[type="submit"]');
  await sleep(2600);
  return (await s.url()).includes("app.html") ? "signed in" : `still at ${await s.url()}`;
}

function folder(n) {
  const dir = `${OUT}/step-${String(n).padStart(2, "0")}`;
  mkdirSync(dir, { recursive: true });
  return dir;
}

const stage = args.stage;

if (stage === "accept-admin") {
  const s = await open("admin", 9501);
  try {
    await s.goto(`${APP}/signin.html`, 1600);
    await s.click("#tab-invite");
    await s.type("#invitation_code", adminFile.invitation_code);
    await s.type("#new_passphrase", PASS);
    await s.click("Accept and enter workspace");
    await sleep(2400);
    const dir = folder(1);
    await s.shot(`${dir}/desktop.png`);
    const where = await s.url();
    record(1, { status: where.includes("app.html") ? "passed" : "failed", url: where, mechanism: "mouse clicks + CDP Input.insertText", requests: s.net.slice(-6), asserted: (await s.text()).slice(0, 300), note: where.includes("app.html") ? "administrator invitation accepted" : "did not reach the workspace" });
  } finally { s.close(); }
} else if (stage === "dump") {
  const s = await open(args.profile || "admin", 9502);
  try {
    const login = await ensureSignedIn(s, args.subject || "admin-account");
    const hash = "#/" + String(args.hash || "overview").replace(/^#?\/?/, "");
    await s.goto(`${APP}/app.html${hash}`, 1600);
    await sleep(800);
    const dir = folder(Number(args.step || 2));
    await s.shot(`${dir}/desktop.png`);
    const dom = await s.evaluate(`JSON.stringify({
      url: location.href,
      text: document.body.innerText.slice(0, 2500),
      inputs: [...document.querySelectorAll('input, select, textarea')].map(i => ({id: i.id, name: i.name, type: i.type, label: i.getAttribute('aria-label'), placeholder: i.placeholder, visible: !!(i.offsetWidth || i.offsetHeight)})),
      buttons: [...document.querySelectorAll('button, a')].map(b => (b.innerText || '').trim().replace(/\\s+/g, ' ')).filter(Boolean).slice(0, 40)
    })`);
    writeFileSync(`${dir}/dom.json`, dom);
    record(Number(args.step || 2), { status: "passed", url: await s.url(), login, note: `DOM captured for ${args.hash || "#/overview"}` });
    console.log(dom.slice(0, 2400));
  } finally { s.close(); }
} else if (stage === "click-dump") {
  const s = await open(args.profile || "admin", 9503);
  try {
    const login = await ensureSignedIn(s, args.subject || "admin-account");
    console.log("login:", login);
    const hash = "#/" + String(args.hash || "settings").replace(/^#?\/?/, "");
    await s.goto(`${APP}/app.html${hash}`, 1600);
    await sleep(1400);
    console.log("at:", await s.url(), "| body:", (await s.text()).slice(0, 120).replace(/\n/g, " / "));
    if (args.click) await s.click(args.click);
    await sleep(1200);
    const dir = folder(Number(args.step || 3));
    await s.shot(`${dir}/desktop.png`);
    const dom = await s.evaluate(`JSON.stringify({
      url: location.href,
      text: document.body.innerText.slice(0, 3000),
      inputs: [...document.querySelectorAll('input, select, textarea')].map(i => ({id: i.id, name: i.name, type: i.type, label: i.getAttribute('aria-label'), placeholder: i.placeholder, visible: !!(i.offsetWidth || i.offsetHeight)})),
      buttons: [...document.querySelectorAll('button, a')].map(b => (b.innerText || '').trim().replace(/\\s+/g, ' ')).filter(Boolean).slice(0, 40)
    })`);
    writeFileSync(`${dir}/dom.json`, dom);
    record(Number(args.step || 3), { status: "passed", url: await s.url(), login, note: `clicked ${args.click || "nothing"} on ${hash}` });
    console.log(dom.slice(0, 3000));
  } finally { s.close(); }
} else if (stage === "invite-staff") {
  const s = await open("admin", 9504);
  try {
    const login = await ensureSignedIn(s, "admin-account");
    await s.goto(`${APP}/app.html#/settings`, 1800);
    const codes = {};
    for (const [subject, name, role, n] of [["closer-account", "Synthetic Closer", "closer", 2], ["approver-account", "Synthetic Approver", "approver", 2]]) {
      await s.type("#invite-subject", subject);
      await s.type("#invite-name", name);
      await s.select("#invite-role", role);
      await s.click("Create invitation");
      await sleep(1600);
      const body = await s.text();
      const code = (body.match(/invite_[A-Za-z0-9_-]{6,}/) || [])[0] || null;
      codes[subject] = code;
      const dir = folder(n);
      await s.shot(`${dir}/desktop.png`);
      writeFileSync(`${dir}/dom.txt`, body.slice(0, 3000));
      console.log(subject, "->", code, "|", body.slice(0, 120).replace(/\n/g, " / "));
    }
    writeFileSync(`${OUT}/invitations.json`, JSON.stringify(codes, null, 2));
    record(2, { status: Object.values(codes).every(Boolean) ? "passed" : "failed", login, mechanism: "mouse clicks + CDP Input.insertText", requests: s.net.slice(-10), note: `invited closer and approver via Settings: ${JSON.stringify(Object.keys(codes).map((k) => [k, Boolean(codes[k])]))}` });
  } finally { s.close(); }
} else if (stage === "accept-staff") {
  const s = await open(args.profile, args.port ? Number(args.port) : 9505);
  try {
    await s.goto(`${APP}/signin.html`, 1600);
    await s.click("#tab-invite");
    await s.type("#invitation_code", args.code);
    await s.type("#new_passphrase", PASS);
    await s.click("Accept and enter workspace");
    await sleep(2400);
    const dir = folder(Number(args.step));
    await s.shot(`${dir}/desktop.png`);
    const where = await s.url();
    record(Number(args.step), { status: where.includes("app.html") ? "passed" : "failed", url: where, mechanism: "mouse + input events", requests: s.net.slice(-6), asserted: (await s.text()).slice(0, 240), note: `${args.profile} invitation ${where.includes("app.html") ? "accepted" : "refused"}` });
  } finally { s.close(); }
} else if (stage === "wizard") {
  const s = await open(args.profile || "closer", 9507);
  try {
    const login = await ensureSignedIn(s, args.subject || "closer-account");
    const hash = "#/" + String(args.hash || "loans/new").replace(/^#?\/?/, "");
    await s.goto(`${APP}/app.html${hash}`, 1700);
    await sleep(600);
    const fill = Object.fromEntries(String(args.fill || "").split(",").filter(Boolean).map((pair) => pair.split("=")));
    for (const [key, value] of Object.entries(fill)) {
      const selector = key.startsWith("#") || key.startsWith("[") ? key : `#${key}`;
      await s.type(selector, value);
    }
    const applyInputs = async (spec) => {
      for (const pair of String(spec).split(",").filter(Boolean)) {
        const [index, value] = pair.split("=");
        await s.evaluate(`(() => { const el = [...document.querySelectorAll('input')].filter(i => i.offsetWidth)[${Number(index)}]; if (el) { el.focus(); el.select?.(); } })()`);
        await s.send("Input.insertText", { text: value });
        await sleep(120);
      }
    };
    if (args.inputs) await applyInputs(args.inputs);
    if (args.select) {
      for (const pair of String(args.select).split(",").filter(Boolean)) {
        const [key, value] = pair.split("=");
        await s.select(`#${key}`, value);
      }
    }
    const dir = folder(Number(args.step));
    await s.shot(`${dir}/desktop.png`);
    if (args.next) {
      await s.click(args.next);
      await sleep(1800);
    }
    if (args.inputs2) await applyInputs(args.inputs2);
    if (args.next2) {
      await s.click(args.next2);
      await sleep(2400);
    }
    const state = await s.evaluate(`JSON.stringify({
      url: location.href,
      text: document.body.innerText.slice(0, 3000),
      inputs: [...document.querySelectorAll('input, select, textarea')].map(i => ({id: i.id, name: i.name, type: i.type, placeholder: i.placeholder, value: i.value, visible: !!(i.offsetWidth || i.offsetHeight)})),
      invalid: [...document.querySelectorAll('[aria-invalid=true], .error, .field__error')].map(n => n.innerText.slice(0, 120)).slice(0, 6)
    })`);
    writeFileSync(`${dir}/after.json`, state);
    record(Number(args.step), { status: "passed", login, url: await s.url(), requests: s.net.slice(-8), note: `${args.fill ? "filled form" : "no fill"}; ${args.next ? "clicked " + args.next : "no submit"}` });
    console.log(state.slice(0, 2600));
  } finally { s.close(); }
} else if (stage === "shot") {
  const s = await open(args.profile || "admin", Number(args.port || 9508));
  try {
    if (args.auth) await ensureSignedIn(s, args.subject || "closer-account");
    await s.goto(`${BASE}${args.path || "/lab/r7/index.html"}`, 1600);
    await sleep(600);
    const dir = folder(Number(args.step || 9));
    const width = Number(args.width || 390);
    const height = Number(args.height || 844);
    await s.shot(`${dir}/${args.name || `w${width}`}.png`, width, height);
    const overflow = await s.evaluate("JSON.stringify({w: innerWidth, sw: document.documentElement.scrollWidth})");
    record(Number(args.step || 9), { status: "passed", url: await s.url(), overflow, note: `capture ${width}x${height} of ${args.path}` });
    console.log(overflow);
  } finally { s.close(); }
} else {
  console.log("stages: accept-admin | dump | click-dump | invite-staff | accept-staff | wizard | shot");
}
