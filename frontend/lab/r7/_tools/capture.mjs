/**
 * Exact-size authenticated captures for the Round 7/8 workspace.
 *
 * Runs headless Chrome over the DevTools protocol (no dependencies, Node 22 ships
 * fetch and WebSocket). Signs in through the real form, then captures the app at
 * exact device metrics so a capture is never a photo of the preview panel.
 *
 *   node frontend/lab/r7/_tools/capture.mjs --base http://127.0.0.1:8766 \
 *     --tenant org-... --subject admin-account --passphrase ... \
 *     --out frontend/lab/r7/shots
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
const BASE = args.base || "http://127.0.0.1:8766";
const OUT = args.out || "frontend/lab/r7/shots";
const PORT = Number(args.port || 9333);
const SIZES = {
  desktop: [1440, 900],
  wide: [1280, 800],
  tablet: [768, 1024],
  mobile: [390, 844],
};
const CHROME = args.chrome || "C:/Program Files/Google/Chrome/Application/chrome.exe";

mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${args.profile || "var/r7-capture-profile"}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "--hide-scrollbars",
  "about:blank",
], { stdio: "ignore" });

async function endpoint(path) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}${path}`);
      if (response.ok) return response.json();
    } catch { /* chrome is still starting */ }
    await sleep(250);
  }
  throw new Error("devtools endpoint never became ready");
}

// Chrome >= 111 requires PUT for /json/new; reuse an endpoint that is already up.
let target;
try {
  const response = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" });
  target = await response.json();
} catch (error) {
  throw new Error(`could not open a devtools target: ${error.message}`);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

let nextId = 1;
const pending = new Map();
const problems = [];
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
    problems.push(message.params.args.map((arg) => arg.value ?? arg.description).join(" ").slice(0, 160));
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

async function goto(url) {
  await send("Page.navigate", { url });
  await sleep(700);
}

async function capture(name, width, height, url) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await goto(url);
  await sleep(900);
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const file = `${OUT}/${name}.png`;
  writeFileSync(file, Buffer.from(shot.data, "base64"));
  const overflow = await evaluate("JSON.stringify({w: innerWidth, sw: document.documentElement.scrollWidth})");
  console.log(`${name} ${width}x${height} ${overflow}`);
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  if (args.tenant && args.subject && args.passphrase) {
    await goto(`${BASE}/lab/r7/signin.html`);
    const filled = await evaluate(`(() => {
      const set = (id, value) => { const el = document.getElementById(id); el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set('tenant_id', ${JSON.stringify(args.tenant)});
      set('subject', ${JSON.stringify(args.subject)});
      set('passphrase', ${JSON.stringify(args.passphrase)});
      document.getElementById('signin-form').requestSubmit();
      return 'submitted';
    })()`);
    await sleep(1600);
    console.log("sign-in:", filled, "->", await evaluate("location.pathname + location.hash"));
  }

  for (const [label, [width, height]] of Object.entries(SIZES)) {
    await capture(`index-${label}`, width, height, `${BASE}/lab/r7/index.html`);
  }
  for (const system of ["a", "b", "c"]) {
    for (const [label, [width, height]] of Object.entries(SIZES)) {
      await capture(`system-${system}-${label}`, width, height, `${BASE}/lab/r7/app.html?system=${system}#/overview`);
    }
  }
  await capture("signin-desktop", 1440, 900, `${BASE}/lab/r7/signin.html`);
  await capture("signin-mobile", 390, 844, `${BASE}/lab/r7/signin.html`);
  await capture("loans-desktop", 1440, 900, `${BASE}/lab/r7/app.html?system=a#/loans`);
  await capture("settings-desktop", 1440, 900, `${BASE}/lab/r7/app.html?system=a#/settings`);
  await capture("settings-mobile", 390, 844, `${BASE}/lab/r7/app.html?system=a#/settings`);
} finally {
  console.log("console problems:", problems.length, JSON.stringify(problems.slice(0, 6)));
  ws.close();
  chrome.kill();
}
