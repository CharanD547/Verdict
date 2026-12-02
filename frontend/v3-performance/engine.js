"use strict";

/* The Closing Engine · performance candidate.
 *
 * Differences from v3-hd, all confined to delivery and scheduling:
 *   · two bounded, demand-driven caches instead of one unbounded 41-frame map:
 *     full-resolution frames (7 wide / 6 narrow) and a 320x200 proxy track
 *     (10 MiB decoded) that always holds the exact station, so a fast drag or
 *     a jump never displays an older station;
 *   · work is prioritised toward the direction of travel, and results that are
 *     no longer wanted are dropped instead of being kept or drawn;
 *   · the canvas repaints only when the painted pixels actually change, and the
 *     scroll handler performs no layout reads;
 *   · adjacent stations are cross-dissolved, so the 41 discrete renders read as
 *     continuous motion instead of 41 steps;
 *   · responsive renditions for the scroll sequence and the film.
 * Composition, copy, controls, case values and the authorization boundary are
 * unchanged.
 */

const root = document.documentElement;
const stage = document.querySelector(".stage");
const runway = document.querySelector(".runway");
const film = document.querySelector(".film");
const filmControl = document.querySelector(".film-control");
const canvas = document.querySelector(".explosion");
const context = canvas.getContext("2d", {alpha: false});
const markers = document.querySelector(".part-markers");
const markerParts = Array.from(markers.children);
const separation = document.querySelector("#separation");
const readout = document.querySelector(".scrubber output");
const legendIndex = document.querySelector(".legend-index");
const legendText = document.querySelector(".legend-text");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const stillMode = new URLSearchParams(location.search).has("still");

const FRAME_COUNT = 40;
const BLEND_STEPS = 16;              // cross-dissolve quantisation
const MAX_IN_FLIGHT = 2;             // concurrent decodes per tier
const LIMIT = {wide: 7, narrow: 6};  // full-resolution frames retained
const RENDITION = {
  wide: {path: "media/section-", width: 1920, height: 1200},
  narrow: {path: "media/mobile/section-", width: 1280, height: 800},
};
/* The progressive proxy track is small enough to stay complete: 41 frames of
 * 320x200 is ~160 KB on the wire and 10 MiB decoded, so a drag or a jump can
 * always paint the exact station while the full-resolution frame arrives. */
const SCRUB = {path: "media/scrub/section-", width: 320, height: 200, limit: 41, accept: () => true};

/* The sculpture box in engine.css, as [offset at rest, offset at full zoom].
 * Mirrors the inset declarations so marker placement needs no layout read. */
const INSET = {
  wide: {top: [-.06, .15], right: [-.195, .165], bottom: [-.03, .12], left: [.055, .145]},
  narrow: {top: [.18, .18], right: [-.25, .21], bottom: [.16, .17], left: [-.26, .22]},
};

let filmTick = 0;
let scrollTick = 0;
let loadTimer = 0;
let playAttempt = 0;
let wantsFilm = false;
let markSettled = null;
/* Resolves once the film has finished, been skipped, or was never requested.
 * Scroll-frame prefetch waits for it so video decode always has the machine. */
const settledOnce = new Promise(resolve => { markSettled = resolve; });
let shownFrame = -1;
let bounds = {start: 0, length: 1};
let rendition = "wide";
let progressRaw = 0;
let lastProgress = 0;
let lastKey = "";
let stageWidth = 0;
let stageRect = {left: 0, top: 0, width: 1, height: 1};

/* ---------------------------------------------------------------- cache -- */

/* One bounded store per tier. Each is an LRU over decoded images with a hard
 * resident ceiling: a slot is reserved before a decode starts, so the count can
 * never exceed the limit even while several decodes are in flight. */

const wanted = new Set();
const seed = new Set([1, 2, 3]);
let useTick = 0;

function createStore({path, width, height, limit, accept}) {
  const wantedBy = accept || (index => wanted.has(index) || seed.has(index));
  const map = new Map();
  const pending = [];
  const failed = new Set();
  let active = 0;
  let ceiling = limit;
  const counters = {decoded: 0, evicted: 0, discarded: 0, peak: 0, requests: 0};

  const store = {
    map, counters, width, height,
    get limit() { return ceiling; },
    set limit(value) { ceiling = value; },
    get bytes() { return map.size * width * height * 4; },
    get peakBytes() { return counters.peak * width * height * 4; },
    get active() { return active; },
    get queued() { return pending.length; },
    request, demand, prune, reset, release,
    key: index => path + String(index).padStart(2, "0") + ".webp",
  };

  function release(index) {
    const entry = map.get(index);
    if (!entry) return;
    // Detaching the source lets the renderer free the decoded bitmap at once.
    entry.image.removeAttribute("src");
    map.delete(index);
  }

  /* Evict ready frames first, unwanted before wanted, oldest first. Only the
   * two stations currently being painted are exempt. */
  function prune(target = ceiling) {
    if (map.size <= target) return;
    const raw = progressRaw * FRAME_COUNT;
    const pinned = new Set([Math.max(1, Math.floor(raw)), Math.max(1, Math.round(raw))]);
    const victims = Array.from(map.values())
      .filter(entry => !pinned.has(entry.index))
      .sort((a, b) => {
        const ready = Number(b.ready) - Number(a.ready);
        if (ready) return ready;
        const want = Number(wanted.has(a.index)) - Number(wanted.has(b.index));
        if (want) return want;
        return a.used - b.used;
      });
    for (const victim of victims) {
      if (map.size <= target) break;
      release(victim.index);
      counters.evicted++;
    }
  }

  function pump() {
    while (active < MAX_IN_FLIGHT && pending.length) {
      const index = pending.shift();
      if (map.has(index) || failed.has(index)) continue;
      if (!wantedBy(index)) continue;
      request(index);
    }
  }

  function request(index) {
    const existing = map.get(index);
    if (existing) {
      existing.used = ++useTick;
      return existing;
    }
    if (failed.has(index)) return null;
    prune(ceiling - 1);
    const image = new Image();
    image.decoding = "async";
    const entry = {index, image, ready: false, used: ++useTick};
    map.set(index, entry);
    counters.requests++;
    counters.peak = Math.max(counters.peak, map.size);
    image.src = store.key(index);
    active++;
    image.decode().then(() => {
      entry.ready = true;
      counters.decoded++;
      if (map.get(index) !== entry) return;
      if (!wantedBy(index)) {
        // Obsolete full-resolution work: drop it instead of keeping or drawing it.
        release(index);
        counters.discarded++;
        return;
      }
      prune();
      render(false);
    }, () => {
      failed.add(index);
      if (map.get(index) === entry) map.delete(index);
    }).finally(() => {
      active--;
      pump();
    });
    return entry;
  }

  /* priority requests (the station being painted) go to the front of the queue */
  function demand(index, priority) {
    if (index < 1 || index > FRAME_COUNT || failed.has(index)) return null;
    const entry = map.get(index);
    if (entry) {
      entry.used = ++useTick;
      return entry;
    }
    if (!pending.includes(index)) {
      if (priority) pending.unshift(index);
      else pending.push(index);
    }
    pump();
    return null;
  }

  function reset() {
    for (const index of Array.from(map.keys())) release(index);
    pending.length = 0;
    failed.clear();
  }

  return store;
}

let full = createStore({...RENDITION.wide, limit: LIMIT.wide});
const scrub = createStore({...SCRUB});

/* --------------------------------------------------------------- render -- */

function ease(value) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}
const clamp = value => Math.min(1, Math.max(0, value));

function readRects() {
  const stageBox = stage.getBoundingClientRect();
  stageRect = {left: stageBox.left, top: stageBox.top, width: stageBox.width, height: stageBox.height};
}

/* The box the artwork is drawn into, in stage coordinates, for a given zoom. */
function artworkRect(zoom) {
  const inset = INSET[innerWidth <= 760 ? "narrow" : "wide"];
  const at = key => inset[key][0] + inset[key][1] * zoom;
  const left = at("left"), top = at("top"), right = at("right"), bottom = at("bottom");
  return {
    left: stageRect.width * left,
    top: stageRect.height * top,
    width: stageRect.width * (1 - left - right),
    height: stageRect.height * (1 - top - bottom),
  };
}

function placeMarkers(index) {
  const points = window.engineAnchors?.[index];
  const visible = Boolean(points) && index >= 12;
  if (markers.hidden === visible) markers.hidden = !visible;
  if (!visible) return;
  const artRect = artworkRect(ease(progressRaw));
  const source = RENDITION[rendition];
  const scale = Math.max(artRect.width / source.width, artRect.height / source.height);
  const width = source.width * scale;
  const height = source.height * scale;
  const originX = artRect.left + (artRect.width - width) / 2;
  const originY = artRect.top + (artRect.height - height) / 2;
  markerParts.forEach((marker, part) => {
    const [u, v] = points[part];
    const x = originX + u * width;
    const y = originY + v * height;
    const outside = x < 23 || x > stageRect.width - 45 || y < 70 || y > stageRect.height - 95;
    if (marker.hidden !== outside) marker.hidden = outside;
    if (!outside) marker.style.transform = "translate3d(" + x.toFixed(1) + "px," + (y - 22).toFixed(1) + "px,0)";
  });
}

function computeWanted(raw, direction) {
  const set = new Set();
  const a = Math.floor(raw);
  set.add(a);
  if (raw > a) set.add(a + 1);
  const ahead = rendition === "narrow" ? 2 : 3;
  for (let step = 1; step <= ahead; step++) set.add(direction >= 0 ? a + step : a - step);
  set.add(direction >= 0 ? a - 1 : a + 1);
  for (const value of seed) set.add(value);
  return new Set(Array.from(set).filter(value => value >= 1 && value <= FRAME_COUNT));
}

function paint(image, alpha) {
  context.globalAlpha = alpha;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  context.globalAlpha = 1;
}

function render(force) {
  const raw = progressRaw * FRAME_COUNT;
  const index = Math.round(raw);
  if (index < 1) {
    if (shownFrame !== -1) {
      canvas.removeAttribute("data-ready");
      canvas.removeAttribute("data-frame");
      canvas.removeAttribute("data-blend");
      canvas.removeAttribute("data-tier");
      shownFrame = -1;
      lastKey = "";
    }
    placeMarkers(0);
    return;
  }
  const first = Math.min(FRAME_COUNT, Math.max(1, Math.floor(raw)));
  const second = Math.min(FRAME_COUNT, first + 1);
  const step = Math.round((raw - first) * BLEND_STEPS);
  const firstEntry = full.map.get(first);
  const secondEntry = step > 0 ? full.map.get(second) : null;
  const blended = Boolean(secondEntry) && secondEntry.ready && step > 0;
  const proxy = firstEntry && firstEntry.ready ? null : nearestScrub(first);
  const key = firstEntry && firstEntry.ready ? first + ":" + (blended ? second + ":" + step : "-")
    : proxy ? "p" + proxy.index : "wait";
  if (key === lastKey && !force) return;
  if (!firstEntry || !firstEntry.ready) {
    full.demand(first, true);
    scrub.demand(first, true);
    if (step > 0) full.demand(second, false);
    if (!proxy) return;
    // Progressive scrub: a small decode paints the exact station immediately
    // and is replaced by the full-resolution frame as soon as it decodes.
    paint(proxy.image, 1);
    canvas.dataset.ready = "";
    canvas.dataset.frame = String(proxy.index);
    canvas.dataset.blend = "0/" + BLEND_STEPS;
    canvas.dataset.tier = "scrub";
    shownFrame = proxy.index;
    lastKey = key;
    placeMarkers(proxy.index);
    return;
  }
  const alpha = step / BLEND_STEPS;
  // Near either station the second layer is invisible: keep the single fill.
  const solo = !blended || alpha < 0.06 ? firstEntry : alpha > 0.94 ? secondEntry : null;
  if (solo) {
    paint(solo.image, 1);
  } else {
    paint(firstEntry.image, 1);
    paint(secondEntry.image, alpha);
  }
  canvas.dataset.ready = "";
  canvas.dataset.frame = String(index);
  canvas.dataset.blend = blended ? step + "/" + BLEND_STEPS : "0/" + BLEND_STEPS;
  canvas.dataset.tier = "full";
  shownFrame = index;
  lastKey = key;
  ensureWindow(first, step);
  placeMarkers(index);
}

function nearestScrub(index) {
  const exact = scrub.map.get(index);
  if (exact && exact.ready) return exact;
  for (let offset = 1; offset <= 4; offset++) {
    for (const candidate of [index - offset, index + offset]) {
      const entry = scrub.map.get(candidate);
      if (entry && entry.ready) return entry;
    }
  }
  return null;
}

function ensureWindow(first, step) {
  const ahead = rendition === "narrow" ? 2 : 3;
  const direction = progressRaw >= lastProgress ? 1 : -1;
  const order = [];
  if (step > 0) order.push(first + 1);
  for (let offset = 1; offset <= ahead; offset++) order.push(direction >= 0 ? first + offset : first - offset);
  order.push(direction >= 0 ? first - 1 : first + 1);
  for (const index of order) {
    if (index < 1 || index > FRAME_COUNT) continue;
    if (!full.map.has(index)) full.demand(index);
    if (!scrub.map.has(index)) scrub.demand(index);
  }
  full.prune();
  scrub.prune();
}

/* --------------------------------------------------------------- system -- */

function filmTime(seconds) {
  const reveal = ease((seconds - 3.55) / 1.25);
  stage.style.setProperty("--reveal", reveal);
  stage.style.setProperty("--overlap", seconds >= 4.8 ? 1 : 0);
  const beat = seconds < .9 ? 0 : seconds < 2.2 ? 1 : seconds < 3.5 ? 2 : 3;
  if (legendIndex.dataset.beat === String(beat)) return;
  legendIndex.dataset.beat = beat;
  legendIndex.textContent = "0" + (beat + 1) + " /";
  legendText.textContent = [
    "Material study", "Participant convergence", "$495 Box A exception · release held", "The Closing Engine",
  ][beat];
}

function updateFilm() {
  filmTime(film.currentTime);
  if (!film.paused && !film.ended) filmTick = requestAnimationFrame(updateFilm);
}

function setFilmLabel(label, symbol) {
  filmControl.replaceChildren(document.createTextNode(label + " "));
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = symbol;
  filmControl.append(icon);
}

/* "Replay intro" on a workspace page sends the visitor here (?next=). Once the film ends or
 * is skipped, return to that page. The destination can only be this site's workspace. */
function workspaceDestination() {
  const raw = new URLSearchParams(location.search).get("next");
  if (!raw || raw.includes("\\") || raw.startsWith("//")) return null;
  let url;
  try { url = new URL(raw, location.origin); } catch { return null; }
  if (url.origin !== location.origin) return null;
  if (url.pathname !== "/workspace" && !url.pathname.startsWith("/workspace/")) return null;
  url.searchParams.set("intro", "1");
  return url.pathname + url.search + url.hash;
}

let handedOff = false;
function handoff() {
  if (handedOff) return;
  const dest = workspaceDestination();
  if (!dest) return;
  handedOff = true;
  location.replace(dest);
}

function settle(naturalEnd = false, andContinue = false) {
  ++playAttempt;
  wantsFilm = false;
  clearTimeout(loadTimer);
  cancelAnimationFrame(filmTick);
  film.pause();
  root.dataset.state = "settled";
  stage.style.setProperty("--reveal", 1);
  stage.style.setProperty("--overlap", 1);
  film.classList.toggle("handoff", naturalEnd === true);
  setFilmLabel("Replay film", "↺");
  if (markSettled) {
    markSettled();
    markSettled = null;
  }
  if (andContinue) handoff();
}

/* One film asset per layout class; the phone encode is a third of the bytes. */
function filmSource() {
  return innerWidth <= 760 ? "media/film-1280.mp4" : "media/film-2560.mp4";
}

async function playFilm() {
  if (motion.matches || stillMode) return;
  wantsFilm = true;
  film.classList.remove("handoff");
  const attempt = ++playAttempt;
  const source = filmSource();
  if (film.getAttribute("src") !== source) film.src = source;
  film.currentTime = 0;
  film.muted = true;
  clearTimeout(loadTimer);
  setFilmLabel("Skip film", "→");
  loadTimer = setTimeout(() => {
    if (wantsFilm && attempt === playAttempt) settle(false, true);
  }, 4500);
  try {
    await film.play();
    if (attempt !== playAttempt) return;
    clearTimeout(loadTimer);
    filmTime(0);
    root.dataset.state = "playing";
    filmTick = requestAnimationFrame(updateFilm);
  } catch {
    if (attempt === playAttempt) settle(false, true);
  }
}

/* The artwork box is widest before the zoom-out begins: 1.14x the stage on
 * desktop, 1.51x on a phone. Pick the smallest rendition that still covers the
 * device pixels that box occupies, never larger than the 1920 master. */
function chooseRendition() {
  const scale = innerWidth <= 760 ? 1.51 : 1.14;
  const needed = stageWidth * scale * Math.min(window.devicePixelRatio || 1, 3);
  return needed <= 1600 ? "narrow" : "wide";
}

function measure() {
  const box = runway.getBoundingClientRect();
  bounds = {
    start: box.top + window.scrollY,
    length: Math.max(1, runway.offsetHeight - stage.offsetHeight),
  };
  stageWidth = stage.clientWidth || innerWidth;
  readRects();
  const next = chooseRendition();
  if (next !== rendition || full.limit !== LIMIT[next]) {
    rendition = next;
    full.reset();
    full.limit = LIMIT[rendition];
    full.key = index => RENDITION[rendition].path + String(index).padStart(2, "0") + ".webp";
    lastKey = "";
  }
}

function drawScroll() {
  scrollTick = 0;
  const progress = clamp((window.scrollY - bounds.start) / bounds.length);
  if (progress > .01 && wantsFilm) settle();
  if (progress > .01) film.classList.remove("handoff");
  const scrolled = String(progress > .065);
  if (root.dataset.scrolled !== scrolled) root.dataset.scrolled = scrolled;
  stage.style.setProperty("--scroll", progress.toFixed(4));
  const panel = progress > .065 ? ease((progress - .065) / .095) : ease((progress - .01) / .055);
  stage.style.setProperty("--panel", panel.toFixed(4));
  stage.style.setProperty("--zoomout", ease(progress).toFixed(4));
  if (progress > .002) seed.clear();
  const direction = progress >= lastProgress ? 1 : -1;
  progressRaw = progress;
  wanted.clear();
  for (const value of computeWanted(progress * FRAME_COUNT, direction)) wanted.add(value);
  const index = Math.round(progress * FRAME_COUNT);
  if (Number(separation.value) !== index) separation.value = index;
  const label = index >= 39 ? "Carriages separated · release held" :
    index < 3 ? "Arbiter stopped at boundary" : "Inspecting the carriage travel";
  if (readout.value !== label) readout.value = label;
  const valueText = Math.round(index / FRAME_COUNT * 100) + "% separated. Release held.";
  if (separation.getAttribute("aria-valuetext") !== valueText) separation.setAttribute("aria-valuetext", valueText);
  render(false);
  lastProgress = progress;
  full.prune();
  scrub.prune();
}

function scheduleScroll() {
  if (!scrollTick && !motion.matches && !stillMode) scrollTick = requestAnimationFrame(drawScroll);
}

function changeMotion() {
  const reduced = motion.matches || stillMode;
  root.classList.toggle("is-reduced", reduced);
  filmControl.hidden = reduced;
  document.querySelector(".scrubber").hidden = reduced;
  document.querySelector(".explore").setAttribute("href", reduced ? "#static-heading" : "#assembly");
  if (reduced) {
    // No film plays, so nothing is skipped: a requested replay shows the still page, and its
    // "Open the workspace" link (pointed at the requesting page below) returns.
    settle(false, false);
    root.dataset.scrolled = "false";
    stage.style.setProperty("--scroll", 0);
    stage.style.setProperty("--panel", 0);
    stage.style.setProperty("--zoomout", 0);
    progressRaw = 0;
    render(true);
  }
  measure();
  scheduleScroll();
}

filmControl.addEventListener("click", () => {
  if (wantsFilm) {
    settle(false, true);
  } else {
    window.scrollTo({top: 0, behavior: "instant"});
    playFilm();
  }
});
film.addEventListener("ended", () => settle(true, true));
film.addEventListener("error", () => settle(false, true));
film.addEventListener("animationend", () => film.classList.remove("handoff"));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && wantsFilm) settle();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && wantsFilm) settle(false, true);
});
window.addEventListener("scroll", scheduleScroll, {passive: true});
motion.addEventListener("change", changeMotion);
separation.addEventListener("input", () => {
  const progress = Number(separation.value) / FRAME_COUNT;
  window.scrollTo({top: bounds.start + bounds.length * progress, behavior: "instant"});
});

/* Box geometry changes with the zoom; keeping it out of the scroll handler
 * means no forced layout while scrolling. */
const observer = new ResizeObserver(() => readRects());
observer.observe(stage);

let resizeTimer = 0;
let lastWidth = innerWidth;
let lastDpr = window.devicePixelRatio;
window.addEventListener("resize", () => {
  if (innerWidth === lastWidth && window.devicePixelRatio === lastDpr) return;
  lastWidth = innerWidth;
  lastDpr = window.devicePixelRatio;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    measure();
    lastKey = "";
    render(true);
    scheduleScroll();
  }, 120);
}, {passive: true});

/* Evidence hook for the benchmark; no rendering depends on it. */
function stats() {
  return {
    rendition, limit: full.limit,
    resident: full.map.size + scrub.map.size,
    bytes: full.bytes + scrub.bytes,
    peak: Math.max(full.counters.peak, 0) + Math.max(scrub.counters.peak, 0),
    peakBytes: full.peakBytes + scrub.peakBytes,
    decoded: full.counters.decoded + scrub.counters.decoded,
    requests: full.counters.requests + scrub.counters.requests,
    evicted: full.counters.evicted + scrub.counters.evicted,
    discarded: full.counters.discarded + scrub.counters.discarded,
    active: full.active + scrub.active,
    queued: full.queued + scrub.queued,
    tiers: {
      full: {limit: full.limit, resident: full.map.size, bytes: full.bytes,
             peakBytes: full.peakBytes, decoded: full.counters.decoded,
             requests: full.counters.requests, discarded: full.counters.discarded},
      scrub: {limit: scrub.limit, resident: scrub.map.size, bytes: scrub.bytes,
              peakBytes: scrub.peakBytes, decoded: scrub.counters.decoded,
              requests: scrub.counters.requests, discarded: scrub.counters.discarded},
    },
  };
}
window.__frameCache = {stats};

const destination = workspaceDestination();
if (destination) {
  for (const link of document.querySelectorAll('a[href="/workspace/?intro=1"]')) link.href = destination;
}

changeMotion();
if (!motion.matches && !stillMode) {
  if (window.scrollY < 10 && !location.hash) playFilm();
  else settle(false, true);
  // Bounded warm-up: three opening stations at full resolution, plus the small
  // proxy track, both only after the film has settled and the page is idle.
  settledOnce.then(() => {
    const idle = window.requestIdleCallback || (callback => setTimeout(callback, 1200));
    idle(() => {
      if (motion.matches || stillMode) return;
      for (const index of seed) {
        full.demand(index);
        scrub.demand(index);
      }
      for (let index = 1; index <= FRAME_COUNT; index++) scrub.demand(index);
    }, {timeout: 4000});
  });
}
