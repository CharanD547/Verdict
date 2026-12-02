"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const candidate = process.argv[2];
const round = process.argv[3] || "round-1";
const baseUrl = process.env.GP_URL || "http://127.0.0.1:4173";
if (!candidate) throw new Error("usage: node capture.cjs <candidate> [round]");
const OUT = path.join(ROOT, "_receipts", round, candidate);
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let sequence = 0;
const pending = new Map();
const events = [];
const requests = [];
const errors = [];
let socket;
let sessionId;

function send(method, params = {}, useSession = true) {
  const id = ++sequence;
  const message = { id, method, params };
  if (useSession && sessionId) message.sessionId = sessionId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify(message));
  });
}

async function connect() {
  const targets = await fetch("http://127.0.0.1:9222/json/list").then((r) => r.json());
  const page = targets.find((target) => target.type === "page");
  if (!page) throw new Error("no Chrome page target");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result || {});
      return;
    }
    if (message.method) events.push({ method: message.method, params: message.params, sessionId: message.sessionId });
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails);
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") errors.push(message.params);
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") errors.push(message.params.entry);
    if (message.method === "Network.loadingFailed") errors.push(message.params);
    if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result ? result.result.value : undefined;
}

async function screenshot(name) {
  await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
  const result = await send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
  const file = path.join(OUT, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(result.data, "base64"));
  return path.relative(ROOT, file).replaceAll("\\", "/");
}

async function scrollTo(selector) {
  await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(el) el.scrollIntoView({block:'start'}); return !!el; })()`);
  await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
}

async function profile() {
  return evaluate(`(() => {
    const images=[...document.images];
    const buttons=[...document.querySelectorAll('button,a[href]')];
    return {
      title:document.title,url:location.href,lang:document.documentElement.lang,
      h1Count:document.querySelectorAll('h1').length,
      landmarks:{main:!!document.querySelector('main'),header:!!document.querySelector('header'),footer:!!document.querySelector('footer'),nav:document.querySelectorAll('nav').length},
      images:images.length,imagesMissingAlt:images.filter(i=>!i.hasAttribute('alt')).length,imagesBroken:images.filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.currentSrc||i.src),
      imagesIncomplete:images.filter(i=>!i.complete).map(i=>i.currentSrc||i.src),
      unnamedInteractive:buttons.filter(b=>!b.textContent.trim()&&!b.getAttribute('aria-label')&&!b.title).length,
      liveRegions:document.querySelectorAll('[aria-live]').length,
      statuses:[...document.querySelectorAll('[role=status]')].map(e=>e.textContent.trim()),
      horizontalOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      bodyHorizontalOverflow:document.body.scrollWidth-document.body.clientWidth,
      innerWidth,innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,
      noJSFallback:document.documentElement.classList.contains('no-js'),js:document.documentElement.classList.contains('js'),
      reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
      threeD:{ready:!!window.__grandprix3dReady,renders:window.__grandprix3dRenderCount||0,error:window.__grandprix3dError||null,canvasHidden:document.querySelector('#braid-3d')?.hidden??null},
      grandprixState:document.documentElement.dataset.grandprixState||null,
      headingCounts:{h2:document.querySelectorAll('h2').length,h3:document.querySelectorAll('h3').length}
    };
  })()`);
}

async function measureMotion() {
  return evaluate(`(() => {
    const active=[...document.querySelectorAll('.render-stage img.active')];
    return {
      timestamp:performance.now(),scrollY,scrollX,
      animations:document.getAnimations().map(a=>({playState:a.playState,currentTime:a.currentTime,duration:a.effect?.getTiming?.().duration??null})),
      activeImages:active.map(i=>({src:i.getAttribute('src'),state:i.dataset.state||null,opacity:getComputedStyle(i).opacity})),
      transitionDuration:active[0]?getComputedStyle(active[0]).transitionDuration:null
    };
  })()`);
}

async function run() {
  await connect();
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Log.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__captureErrors=[];window.addEventListener('error',e=>window.__captureErrors.push(String(e.message)));window.addEventListener('unhandledrejection',e=>window.__captureErrors.push(String(e.reason)));" });

  const results = { candidate, round, url: `${baseUrl}/${candidate}/index.html`, generatedAt: new Date().toISOString(), screenshots: {}, motion: [], interactions: {}, profiles: {}, errors, requests, events: [] };
  const viewports = [
    { name: "1440x900", width: 1440, height: 900 },
    { name: "390x844", width: 390, height: 844 },
  ];

  for (const viewport of viewports) {
    await send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.name === "390x844", screenWidth: viewport.width, screenHeight: viewport.height });
    const loaded = new Promise((resolve) => {
      const listener = (event) => {
        const message = JSON.parse(event.data);
        if (message.method === "Page.loadEventFired") { socket.removeEventListener("message", listener); resolve(); }
      };
      socket.addEventListener("message", listener);
    });
    await send("Page.navigate", { url: results.url });
    await Promise.race([loaded, sleep(5000)]);
    await evaluate("document.fonts.ready.then(()=>true)");
    await evaluate("Promise.all([...document.images].map(i=>i.complete?Promise.resolve():new Promise(r=>{i.addEventListener('load',r,{once:true});i.addEventListener('error',r,{once:true});}))).then(()=>true)");
    await scrollTo("body");
    results.screenshots[viewport.name] = {};
    results.screenshots[viewport.name].hero = await screenshot(`${viewport.name}-hero`);
    await scrollTo("#story");
    results.screenshots[viewport.name].story = await screenshot(`${viewport.name}-story`);
    await scrollTo("#workspace");
    results.screenshots[viewport.name].workspace = await screenshot(`${viewport.name}-workspace`);
    await scrollTo("body");
    results.profiles[viewport.name] = await profile();
  }

  // One rapid interaction pass at desktop. No assertion of full WCAG compliance.
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false, screenWidth: 1440, screenHeight: 900 });
  await scrollTo("body");
  const interaction = await evaluate(`(() => {
    const first=document.querySelector('.state-switch button');
    const stateButton=document.querySelector('.state-switch button[data-state="2"],.state-switch button:nth-child(3)');
    const before=document.activeElement.tagName;
    stateButton.click();
    const afterState={pressed:stateButton.getAttribute('aria-pressed'),status:document.querySelector('[data-state-status]')?.textContent||null,activeSrc:document.querySelector('.render-stage img.active')?.getAttribute('src')||null};
    const skip=document.querySelector('.skip-link'); skip.click();
    const skipResult={activeId:document.activeElement.id,scrollY,workspaceTop:document.querySelector('#workspace').getBoundingClientRect().top};
    const replay=document.querySelector('[data-motion-reset]'); replay.click();
    const replayResult={firstPressed:first.getAttribute('aria-pressed'),activeSrc:document.querySelector('.render-stage img.active')?.getAttribute('src')||null,status:document.querySelector('[data-state-status]')?.textContent||null};
    return {before,afterState,skipResult,replayResult};
  })()`);
  results.interactions = interaction;
  results.interactions.browserCaptureErrors = await evaluate("window.__captureErrors||[]");
  results.interactions.webglContextLossFallback = await evaluate(`(() => {
    const canvas=document.querySelector('#braid-3d');
    if(!canvas) return {applicable:false};
    return {applicable:true,initiallyHidden:canvas.hidden,initiallyReady:!!window.__grandprix3dReady};
  })()`);

  // Manual, user-triggered state change; timestamped frames, no claimed smoothness beyond measured values.
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false, screenWidth: 1440, screenHeight: 900 });
  await scrollTo(".state-switch");
  const motionTarget = await evaluate(`(() => { const b=document.querySelector('.state-switch button[data-state="2"],.state-switch button:nth-child(3)'); b.click(); return performance.now(); })()`);
  const targets = [0, 100, 250, 450, 650];
  let elapsed = 0;
  for (const target of targets) {
    if (target > elapsed) { await sleep(target - elapsed); elapsed = target; }
    const measured = await measureMotion();
    const screenshotFile = await screenshot(`motion-${String(target).padStart(4, "0")}ms`);
    results.motion.push({ targetMs: target, timestampMs: measured.timestamp - motionTarget, screenshot: screenshotFile, ...measured });
  }

  results.events = events.filter((event) => event.method.startsWith("Runtime.") || event.method.startsWith("Network.loading") || event.method === "Log.entryAdded");
  results.notes = "One automated local Chromium pass; not independent visual review; not a full WCAG audit; no unmeasured smoothness claims.";
  fs.writeFileSync(path.join(OUT, "browser-pass.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ candidate, out: path.relative(ROOT, OUT), screenshots: results.screenshots, profiles: results.profiles, interactions: results.interactions, motionFrames: results.motion.length, errors: errors.length }, null, 2));
  socket.close();
}

run().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
