/** Homepage captures at the four delivery widths. Signs nothing in; clears the
 * intro key so the title card is captured once, then waits it out.
 *
 *   node tools/r11_home_shots.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:8768";
const OUT = process.argv[2] || "/tmp/r11-home";
const PORT = 9441;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd().replaceAll("\\", "/")}/var/r11-home-profile`,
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
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 160));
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
const record = [];
async function shot(candidate, width, height, intro = false) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  problems = [];
  await send("Page.navigate", { url: `${BASE}/lab/r10/candidates/${candidate}/index.html?v=${Date.now()}` });
  await sleep(intro ? 450 : 2600);
  const state = JSON.parse(await evaluate(`JSON.stringify({
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    h1: (document.querySelector('h1')||{}).textContent||'',
    h1font: (()=>{const el=document.querySelector('h1');return el?getComputedStyle(el).fontSize+' / '+Math.round(el.getBoundingClientRect().width)+'x'+Math.round(el.getBoundingClientRect().height):''})(),
    supports: CSS.supports('font-size','clamp(2.55rem, 1.5rem + 3.3vw, 4.4rem)'),
    h1rules: [...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}}).flatMap(r=>r.cssRules?[...r.cssRules]:[r]).filter(r=>r.selectorText==='h1').map(r=>r.style.fontSize),
    rulesNear: (()=>{const rs=[...document.styleSheets[0].cssRules];const i=rs.findIndex(r=>String(r.cssText).startsWith('h1')||r.selectorText==='h1');return {count:rs.length,index:i,near:rs.slice(Math.max(0,i-3),i+3).map(r=>r.selectorText||r.cssText.slice(0,30))}})(),
    dpr: devicePixelRatio,
    intro: !!(document.getElementById('intro') && !document.getElementById('intro').hidden),
    film: (()=>{const v=document.getElementById('film')||document.getElementById('a01');return v?{ready:v.readyState,t:v.currentTime,d:v.duration,paused:v.paused,w:v.videoWidth,h:v.videoHeight}:null})(),
    total: (document.querySelector('table.ledger tr.total td.d')||{}).textContent||'',
    financeRow: [...document.querySelectorAll('table.ledger td')].some(td=>td.textContent.includes('494.88'))
  })`));
  if (state.film && state.film.ready >= 2) {
    await evaluate(`(()=>{const v=document.getElementById('film')||document.getElementById('a01');v.currentTime=Math.min(5.2,(v.duration||6)-1);v.pause();return true})()`);
    await sleep(220);
  }
  const tag = intro ? "-intro" : "";
  const name = `${candidate}-home-${width}x${height}${tag}`;
  const png = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(png.data, "base64"));
  record.push({ name, width, height, ...state, problems });
  console.log(name, `sw=${state.sw}/${state.iw} h1=${state.h1font} intro=${state.intro} film=${JSON.stringify(state.film)} total=${state.total} err=${problems.length}`);
}
try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: `${BASE}/lab/r10/candidates/c1/index.html` });
  await sleep(500);
  await evaluate("sessionStorage.removeItem('verdict-intro');sessionStorage.removeItem('verdict-intro-c2');'ok'");
  for (const candidate of ["c1", "c2"]) {
    await shot(candidate, 1440, 900, true);
    for (const [w, h] of [[1440, 900], [1280, 800], [768, 1024], [390, 844]]) await shot(candidate, w, h);
  }
} finally {
  writeFileSync(`${OUT}/shots.json`, JSON.stringify(record, null, 2));
  ws.close(); chrome.kill();
}
