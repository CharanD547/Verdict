/* V03 verification: real headless Chrome over CDP.
 *
 * Loads the public page and every workspace route at four viewports, records
 * console errors / uncaught exceptions, measures horizontal overflow and saves
 * exact-size screenshots. No dependencies: Node's built-in WebSocket + fetch.
 *
 *   node frontend/lab/r6/v03/_check.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:8765";
const OUT = new URL("./shots/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const PORT = 9333;
const profile = join(tmpdir(), "v03-check-" + Date.now());

mkdirSync(OUT, { recursive: true });

const ROUTES = [
  ["public", "/lab/r6/v03/"],
  ["overview", "/lab/r6/v03/app.html#/overview"],
  ["loans", "/lab/r6/v03/app.html#/loans"],
  ["new", "/lab/r6/v03/app.html#/loans/new"],
  ["loan", "/lab/r6/v03/app.html#/loans/loan_0142"],
  ["evidence", "/lab/r6/v03/app.html#/loans/loan_0142/evidence"],
  ["findings", "/lab/r6/v03/app.html#/loans/loan_0142/findings"],
  ["upload", "/lab/r6/v03/app.html#/loans/loan_0203/upload"],
  ["tasks", "/lab/r6/v03/app.html#/loans/loan_0142/tasks"],
  ["proposal", "/lab/r6/v03/app.html#/loans/loan_0142/proposal"],
  ["approval", "/lab/r6/v03/app.html#/loans/loan_0142/approval"],
  ["audit", "/lab/r6/v03/app.html#/loans/loan_0142/audit"],
  ["agent", "/lab/r6/v03/app.html#/loans/loan_0142/agent"],
  ["settings", "/lab/r6/v03/app.html#/settings"],
  ["empty", "/lab/r6/v03/app.html#/loans?q=zzz-no-match"],
];

const SIZES = { desktop: [1440, 900], wide: [1280, 800], tablet: [768, 1024], mobile: [390, 844] };

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars",
  "--force-device-scale-factor=1", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome devtools never answered");
}

class Session {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

const wsUrl = await target();
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.addEventListener("open", resolve); ws.addEventListener("error", reject); });
const session = new Session(ws);
await session.send("Page.enable");
await session.send("Runtime.enable");
await session.send("Log.enable");

const results = [];

async function visit(route, [width, height], label, shoot = null) {
  session.events.length = 0;
  await session.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await session.send("Page.navigate", { url: BASE + route });
  await sleep(1100);
  /* The intro overlay is a real state; captures show the page behind it. */
  await session.send("Runtime.evaluate", { expression: "document.getElementById('intro')?.setAttribute('hidden','')" });
  await sleep(180);
  const probe = await session.send("Runtime.evaluate", {
    expression: `(() => ({
      title: document.title,
      ready: document.readyState,
      h1: (document.querySelector('h1') || {}).textContent || '',
      viewText: (document.querySelector('#view') || {}).innerText ? document.querySelector('#view').innerText.slice(0, 120) : '',
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      offenders: [...document.querySelectorAll('body *')].filter(n => {
        if (n.getBoundingClientRect().right <= window.innerWidth + 1) return false;
        // content inside a deliberate horizontal scroller is not page overflow
        let p = n.parentElement;
        while (p && p !== document.body) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === 'auto' || ox === 'scroll') return false;
          p = p.parentElement;
        }
        return true;
      }).slice(0, 4).map(n => n.tagName.toLowerCase() + '.' + String(n.className || '').split(' ')[0] + ':' + Math.round(n.getBoundingClientRect().right)),
      bodyMinFont: Math.min(...[...document.querySelectorAll('p,li,td,dd,span')].filter(n => n.textContent.trim()).slice(0, 200).map(n => parseFloat(getComputedStyle(n).fontSize)).filter(Boolean)),
      smallTargets: [...document.querySelectorAll('button, a[href], input, select')].filter(n => { const r = n.getBoundingClientRect(); return r.width > 0 && (r.height < 32 || r.width < 24); }).length,
      fonts: document.fonts.status
    }))()`,
    returnByValue: true,
  });
  const errors = session.events
    .filter((e) => e.method === "Runtime.exceptionThrown" || (e.method === "Runtime.consoleAPICalled" && e.params.type === "error") || (e.method === "Log.entryAdded" && e.params.entry.level === "error"))
    .map((e) => e.method === "Runtime.exceptionThrown"
      ? (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
      : e.method === "Log.entryAdded" ? e.params.entry.text : (e.params.args || []).map((a) => a.value || a.description).join(" "));

  const row = { route, label, width, ...probe.result.value, errors: [...new Set(errors)].slice(0, 6) };
  results.push(row);
  console.log(`${errors.length ? "ERR " : "ok  "} ${label.padEnd(9)} ${String(width).padEnd(5)} overflow=${row.scrollWidth - row.innerWidth} minFont=${row.bodyMinFont} errors=${row.errors.length}${row.errors.length ? " :: " + row.errors[0].slice(0, 90) : ""}`);

  if (shoot) {
    const shot = await session.send("Page.captureScreenshot", { format: "png", fromSurface: true });
    writeFileSync(join(OUT, `${shoot}.png`), Buffer.from(shot.data, "base64"));
  }
  return row;
}

const SHOTS = new Set(["public", "overview", "approval", "evidence", "findings", "loans"]);
for (const [label, route] of ROUTES) {
  for (const [size, dims] of Object.entries(SIZES)) {
    const wanted = (label === "public" && !["wide", "tablet"].includes(size))
      ? size
      : SHOTS.has(label) && (size === "desktop" || size === "mobile")
        ? `${label === "public" ? "pub" : label}-${size}`
        : null;
    await visit(route, dims, size, wanted);
  }
}

/* The four required captures, taken again at the end so nothing later overwrites them. */
await visit("/lab/r6/v03/", SIZES.desktop, "desktop", "desktop");
await visit("/lab/r6/v03/", SIZES.wide, "wide", "wide");
await visit("/lab/r6/v03/", SIZES.tablet, "tablet", "tablet");
await visit("/lab/r6/v03/", SIZES.mobile, "mobile", "mobile");

/* Reduced motion: the intro ring must not animate and transitions must collapse. */
await session.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await session.send("Page.navigate", { url: BASE + "/lab/r6/v03/" });
await sleep(900);
const reduced = await session.send("Runtime.evaluate", {
  expression: `(() => {
    const ring = document.querySelector('.intro-ring');
    const heroBtn = document.querySelector('.btn');
    return {
      ringAnimation: ring ? getComputedStyle(ring).animationName : 'absent',
      buttonTransition: heroBtn ? getComputedStyle(heroBtn).transitionDuration : 'absent',
      introsAutoHidden: !document.getElementById('intro') || document.getElementById('intro').hidden
    };
  })()`,
  returnByValue: true,
});
const reducedResult = reduced.result.value;
console.log(`reduced-motion: ring=${reducedResult.ringAnimation} transition=${reducedResult.buttonTransition} introHidden=${reducedResult.introsAutoHidden}`);

const summary = {
  checked_at: new Date().toISOString(),
  reduced_motion: reducedResult,
  routes: ROUTES.length,
  viewports: Object.keys(SIZES),
  console_error_entries: results.reduce((n, r) => n + r.errors.length, 0),
  overflow_failures: results.filter((r) => r.scrollWidth > r.innerWidth + 1).map((r) => `${r.label}@${r.width}:${r.scrollWidth - r.innerWidth}px`),
  clipped_elements: results.filter((r) => r.offenders.length).map((r) => `${r.label}@${r.width}:${r.offenders.join('|')}`),
  min_body_font: Math.min(...results.map((r) => r.bodyMinFont).filter(Number.isFinite)),
  small_target_rows: results.filter((r) => r.smallTargets > 0).length,
  rows: results,
};
writeFileSync(new URL("./shots/check-report.json", import.meta.url), JSON.stringify(summary, null, 2));

ws.close();
chrome.kill();
setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500);
console.log(`\nSUMMARY routes=${ROUTES.length} errors=${summary.console_error_entries} overflow=${summary.overflow_failures.length} clipped=${summary.clipped_elements.length} minFont=${summary.min_body_font}`);
if (summary.clipped_elements.length) console.log('CLIPPED', summary.clipped_elements.slice(0, 6));
/* The intro stays on screen under reduced motion on purpose — it is dismissed by
   the user, never auto-played — so only the animation and transition collapse. */
const reducedOk = reducedResult.ringAnimation === "none" && parseFloat(reducedResult.buttonTransition) < 0.01;
process.exit(summary.console_error_entries > 0 || summary.overflow_failures.length || summary.clipped_elements.length || !reducedOk ? 1 : 0);
