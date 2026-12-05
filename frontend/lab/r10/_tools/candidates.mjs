/**
 * Candidate verification: exact-size homepage captures, film playback state,
 * reduced-motion behaviour, overflow and console errors.
 *
 *   node frontend/lab/r10/_tools/candidates.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = process.env.BASE || "http://127.0.0.1:8768";
const PORT = 9431;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = "frontend/lab/r10/candidates";
const SIZES = { desktop: [1440, 900], wide: [1280, 800], tablet: [768, 1024], mobile: [390, 844] };
const IDS = ["c1", "c2"];

mkdirSync(`${OUT}/shots`, { recursive: true });
const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r10-candidate-profile`,
  "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required",
  "about:blank",
], { stdio: "ignore" });

async function endpoint(path) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}${path}`);
      if (response.ok) return response.json();
    } catch { /* starting */ }
    await sleep(250);
  }
  throw new Error("devtools never became ready");
}
await endpoint("/json/version");
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

let nextId = 1;
const pending = new Map();
let problems = [];
let failedRequests = [];
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    return;
  }
  if (message.method === "Runtime.exceptionThrown") problems.push(message.params.exceptionDetails.exception?.description?.split("\n")[0] || "exception");
  if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
    problems.push("console: " + message.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 160));
  }
  if (message.method === "Network.loadingFailed") failedRequests.push(message.params.errorText);
  if (message.method === "Network.responseReceived" && message.params.response.status >= 400) {
    failedRequests.push(`${message.params.response.status} ${message.params.response.url}`);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
async function goto(url, wait = 1400) {
  problems = []; failedRequests = [];
  await send("Page.navigate", { url });
  await sleep(wait);
}

const record = [];
async function shot(id, label, width, height, url) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await goto(url);
  const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const file = `${OUT}/shots/${id}-${label}.png`;
  writeFileSync(file, Buffer.from(png.data, "base64"));
  const state = JSON.parse(await evaluate(`JSON.stringify({
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    h1: (document.querySelector('h1') || {}).textContent || '',
    video: [...document.querySelectorAll('video')].map(v => ({ src: (v.currentSrc || '').split('/').pop(), ready: v.readyState, paused: v.paused, t: +v.currentTime.toFixed(2), d: +(v.duration || 0).toFixed(2) })),
    filmOff: document.body.classList.contains('film-off'),
    primary: [...document.querySelectorAll('a')].filter(a => /sign in/i.test(a.textContent)).length
  })`));
  if (state.sw > state.iw) {
    state.offenders = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map(el => el.tagName + '.' + String(el.className).split(' ').slice(0,2).join('.')))`));
    console.log("  overflow", id, label, JSON.stringify(state.offenders));
  }
  record.push({ id, label, width, height, file, ...state, consoleProblems: problems.slice(0, 3), failedRequests: failedRequests.slice(0, 3) });
  console.log(`${id} ${label} ${width}x${height} sw=${state.sw} video=${state.video.map(v => `${v.ready}/${v.paused ? "paused" : "playing"}`).join(",")} err=${problems.length}`);
  return state;
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");

  for (const id of IDS) {
    for (const [label, [w, h]] of Object.entries(SIZES)) {
      await shot(id, `home-${label}`, w, h, `${BASE}/lab/r10/candidates/${id}/index.html`);
    }
  }

  // Reduced motion: the film must not autoplay and the still must be visible.
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  for (const id of IDS) {
    const state = await shot(id, "home-reduced-motion-1440", 1440, 900, `${BASE}/lab/r10/candidates/${id}/index.html`);
    const stillVisible = await evaluate(`(() => { const img = document.querySelector('.film img, .instrument img'); return !!img && getComputedStyle(img).display !== 'none'; })()`);
    console.log(`  reduced-motion ${id}: paused=${state.video.every(v => v.paused)} stillVisible=${stillVisible}`);
    record.push({ id, label: "reduced-motion-assert", pausedAll: state.video.every(v => v.paused), stillVisible });
  }
  await send("Emulation.setEmulatedMedia", { features: [] });

  // Controls: skip must stop the film and reveal the still; replay must restart it.
  for (const id of IDS) {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await goto(`${BASE}/lab/r10/candidates/${id}/index.html`);
    await sleep(700);
    const result = await evaluate(`(async () => {
      const film = document.querySelector('.hero video, .instrument video') || document.querySelector('video');
      const byText = (t) => [...document.querySelectorAll('button')].find(b => b.textContent.trim().toLowerCase().includes(t));
      byText('skip')?.click();
      await new Promise(r => setTimeout(r, 350));
      const afterSkip = { paused: film.paused, filmOff: document.body.classList.contains('film-off') };
      byText('replay')?.click();
      await new Promise(r => setTimeout(r, 500));
      const afterReplay = { paused: film.paused, t: +film.currentTime.toFixed(2) };
      return { afterSkip, afterReplay };
    })()`);
    console.log(`  controls ${id}: afterSkip=${JSON.stringify(result.afterSkip)} afterReplay=${JSON.stringify(result.afterReplay)}`);
    record.push({ id, label: "controls-assert", ...result });
  }

  // App routes still load through the candidate and redirect to sign-in when signed out.
  for (const id of IDS) {
    await goto(`${BASE}/lab/r10/candidates/${id}/app.html#/overview`, 1800);
    const where = await evaluate("location.pathname + location.hash");
    console.log(`  app ${id} -> ${where} errors=${problems.length} failed=${failedRequests.slice(0, 2)}`);
    record.push({ id, label: "app-route", where, consoleProblems: problems.slice(0, 3), failedRequests: failedRequests.slice(0, 2) });
  }

  // Sign-in page, both viewports, and one signed-in workspace load through the candidate copy.
  const tenant = JSON.parse((await import("node:fs")).readFileSync("var/r9-workspace/admin.json", "utf8")).tenant_id;
  for (const id of IDS) {
    await shot(id, "signin-desktop", 1440, 900, `${BASE}/lab/r10/candidates/${id}/signin.html`);
    await shot(id, "signin-mobile", 390, 844, `${BASE}/lab/r10/candidates/${id}/signin.html`);
  }
  for (const id of IDS) {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await goto(`${BASE}/lab/r10/candidates/${id}/signin.html`, 1200);
    await evaluate(`(() => {
      const set = (id, value) => { const el = document.getElementById(id); el.focus(); el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); };
      set("tenant_id", ${JSON.stringify(tenant)});
      set("subject", "closer-account");
      set("passphrase", "harborline-passphrase-01");
      document.getElementById("signin-form").requestSubmit();
      return "submitted";
    })()`);
    await sleep(2400);
    const where = await evaluate("location.pathname + location.hash");
    const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(`${OUT}/shots/${id}-app-signed-in.png`, Buffer.from(png.data, "base64"));
    console.log(`  signed-in ${id} -> ${where} errors=${problems.length}`);
    record.push({ id, label: "app-signed-in", where, file: `${OUT}/shots/${id}-app-signed-in.png`, consoleProblems: problems.slice(0, 3) });
  }


  // Full-page stills so the lower sections are inspectable, not just the fold.
  for (const id of IDS) {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await goto(`${BASE}/lab/r10/candidates/${id}/index.html`, 1500);
    const metrics = await send("Page.getLayoutMetrics");
    const height = Math.min(Math.ceil(metrics.cssContentSize.height), 7000);
    const png = await send("Page.captureScreenshot", {
      format: "png", captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: 1440, height, scale: 1 },
    });
    writeFileSync(`${OUT}/shots/${id}-home-full.png`, Buffer.from(png.data, "base64"));
    console.log(`  full ${id}: 1440x${height}`);
    record.push({ id, label: "home-full", width: 1440, height, file: `${OUT}/shots/${id}-home-full.png` });
  }

} finally {
  writeFileSync(`${OUT}/captures.json`, JSON.stringify(record, null, 2));
  ws.close();
  chrome.kill();
  await sleep(300);
}
