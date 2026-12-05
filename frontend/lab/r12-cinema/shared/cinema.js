import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/* ------------------------------------------------------------------ math */
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const clamp01 = (v) => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp01((v - a) / (b - a));
export const smoothstep = (a, b, v) => {
  const t = invLerp(a, b, v);
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInOutCubic = (t) => {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t)));
export const easeOutBack = (t) => {
  t = clamp01(t);
  const c1 = 1.2;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const window01 = (t, a, b) => smoothstep(a, b, t);
export const pulse = (t, a, b) => Math.sin(clamp01((t - a) / (b - a)) * Math.PI);

export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/* ------------------------------------------------------------- renderer */
export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export async function loadEnvironment(renderer, url, intensity = 1) {
  const loader = new HDRLoader();
  const tex = await loader.loadAsync(url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(tex).texture;
  tex.dispose();
  pmrem.dispose();
  env.userData.intensity = intensity;
  return env;
}

/* --------------------------------------------------------------- textures */
export function canvasTexture(canvas, { srgb = true, repeat = null, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export async function loadTexture(loader, url, { srgb = false, repeat = null, anisotropy = 8 } = {}) {
  const tex = await loader.loadAsync(url);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

export async function loadPBR(loader, base, { repeat = null, anisotropy = 8, rough = true } = {}) {
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTexture(loader, `${base}_diff.jpg`, { srgb: true, repeat, anisotropy }),
    loadTexture(loader, `${base}_nor.jpg`, { srgb: false, repeat, anisotropy }),
    rough ? loadTexture(loader, `${base}_rough.jpg`, { srgb: false, repeat, anisotropy }) : null,
  ]);
  return { map, normalMap, roughnessMap };
}

/* ----------------------------------------------------------- type helpers */
export async function waitForFonts() {
  if (!document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load('500 80px "Cormorant Garamond"'),
      document.fonts.load('italic 500 80px "Cormorant Garamond"'),
      document.fonts.load('600 40px "Cormorant Garamond"'),
      document.fonts.load('400 20px "Inter"'),
      document.fonts.load('500 20px "Inter"'),
      document.fonts.load('600 20px "Inter"'),
      document.fonts.load('400 16px "IBM Plex Mono"'),
      document.fonts.load('500 16px "IBM Plex Mono"'),
    ]);
    await document.fonts.ready;
  } catch {
    /* the fallback stack still composes */
  }
}

export function setLetterSpacing(ctx, value) {
  try { ctx.letterSpacing = value; } catch { /* older engines */ }
}

export function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawFit(ctx, text, x, y, maxWidth, size, family, weight = 500, style = 'normal') {
  let s = size;
  do {
    ctx.font = `${style} ${weight} ${s}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth || s <= 10) break;
    s -= 2;
  } while (s > 10);
  ctx.fillText(text, x, y);
  return s;
}

export function paperGrain(ctx, w, h, amount = 0.06, seed = 1) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 255 * amount;
    d[i] = clamp(d[i] + n, 0, 255);
    d[i + 1] = clamp(d[i + 1] + n, 0, 255);
    d[i + 2] = clamp(d[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
}

export function drawFibers(ctx, w, h, { count = 900, color = 'rgba(255,255,255,0.06)', seed = 7 } = {}) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.6;
  for (let i = 0; i < count; i += 1) {
    const x = rnd() * w;
    const y = rnd() * h;
    const len = 1 + rnd() * 12;
    const a = (rnd() - 0.5) * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();
}

/* --------------------------------------------------------- camera rig */
function scalarAt(keys, field, index, t) {
  const key = keys[index];
  const v = key[field];
  if (typeof v === 'number') return v;
  return v[index];
}

function hermiteScalar(keys, field, component, t) {
  const n = keys.length;
  if (n === 1) return keys[0][field]?.[component] ?? keys[0][field] ?? 0;
  const get = (i) => {
    const val = keys[i][field];
    return Array.isArray(val) ? val[component] : val;
  };
  if (t <= keys[0].t) return get(0);
  if (t >= keys[n - 1].t) return get(n - 1);
  let i = 0;
  while (i < n - 2 && t > keys[i + 1].t) i += 1;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const dt = Math.max(1e-5, k1.t - k0.t);
  const s = clamp01((t - k0.t) / dt);
  const p0 = get(i);
  const p1 = get(i + 1);
  const pPrev = i > 0 ? get(i - 1) : p0;
  const tPrev = i > 0 ? keys[i - 1].t : k0.t - dt;
  const pNext = i + 2 < n ? get(i + 2) : p1;
  const tNext = i + 2 < n ? keys[i + 2].t : k1.t + dt;
  const m0 = (p1 - pPrev) / Math.max(1e-5, tNext - tPrev);
  const m1 = (pNext - p0) / Math.max(1e-5, tNext - tPrev);
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return h00 * p0 + h10 * dt * m0 + h01 * p1 + h11 * dt * m1;
}

export class CameraRig {
  constructor(camera, keys, { pointerAmount = 0.18, noiseAmount = 0.012 } = {}) {
    this.camera = camera;
    this.keys = [...keys].sort((a, b) => a.t - b.t);
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.pointerAmount = pointerAmount;
    this.noiseAmount = noiseAmount;
    this.baseFov = camera.fov;
  }

  bindPointer(el = window) {
    const onMove = (e) => {
      const x = e.clientX ?? e.touches?.[0]?.clientX ?? 0;
      const y = e.clientY ?? e.touches?.[0]?.clientY ?? 0;
      this.pointer.tx = (x / window.innerWidth) * 2 - 1;
      this.pointer.ty = (y / window.innerHeight) * 2 - 1;
    };
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('touchmove', onMove);
    };
  }

  apply(t, idle = 0, { portrait = 0 } = {}) {
    const cam = this.camera;
    const px = hermiteScalar(this.keys, 'pos', 0, t);
    const py = hermiteScalar(this.keys, 'pos', 1, t);
    const pz = hermiteScalar(this.keys, 'pos', 2, t);
    const lx = hermiteScalar(this.keys, 'look', 0, t);
    const ly = hermiteScalar(this.keys, 'look', 1, t);
    const lz = hermiteScalar(this.keys, 'look', 2, t);
    const fov = hermiteScalar(this.keys, 'fov', 0, t);
    const roll = this.keys.some((k) => k.roll !== undefined)
      ? hermiteScalar(this.keys, 'roll', 0, t) : 0;

    this.pointer.x = lerp(this.pointer.x, this.pointer.tx, 0.055);
    this.pointer.y = lerp(this.pointer.y, this.pointer.ty, 0.055);

    const pointerScale = this.pointerAmount;
    const n1 = Math.sin(idle * 0.31 + 1.2) * 0.6 + Math.sin(idle * 0.73 + 0.4) * 0.4;
    const n2 = Math.cos(idle * 0.27 + 0.2) * 0.6 + Math.sin(idle * 0.61 + 2.1) * 0.4;
    const breathing = this.noiseAmount * (1 - smoothstep(0, 0.6, t / 14));
    cam.position.set(
      px + this.pointer.x * pointerScale + n1 * breathing,
      py - this.pointer.y * pointerScale * 0.55 + n2 * breathing,
      pz,
    );
    cam.fov = fov + portrait * 14;
    cam.updateProjectionMatrix();
    cam.lookAt(
      lx + this.pointer.x * pointerScale * 0.28,
      ly - this.pointer.y * pointerScale * 0.18,
      lz,
    );
    if (Math.abs(roll) > 1e-5) cam.rotateZ(roll);
  }
}

/* --------------------------------------------------------------- film clock */
export function initFilm({ duration = 14, renderAt, chapters = [], root = document.documentElement }) {
  const params = new URLSearchParams(window.location.search);
  const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    || params.has('still');
  const capture = params.has('capture');
  if (reduced) root.dataset.reduced = 'true';
  if (capture) root.dataset.capture = 'true';

  const state = { time: 0, duration, playing: false, settled: false, idle: 0, reduced };
  const clockEl = document.getElementById('film-clock');
  const chapterEl = document.getElementById('film-chapter');
  const barEl = document.getElementById('film-bar');
  const skipBtn = document.getElementById('film-skip');
  const replayBtn = document.getElementById('film-replay');

  let raf = 0;
  let anchor = 0;
  let baseTime = 0;
  let renderedSettle = false;

  function chapterFor(t) {
    let label = chapters[0]?.label ?? '';
    for (const c of chapters) if (t >= c.t) label = c.label;
    return label;
  }

  function chrome() {
    if (barEl) barEl.style.transform = `scaleX(${clamp01(state.time / duration)})`;
    if (clockEl) {
      const s = Math.min(duration, Math.floor(state.time));
      clockEl.textContent = `00:${String(s).padStart(2, '0')} / 00:${String(Math.floor(duration)).padStart(2, '0')}`;
    }
    if (chapterEl) chapterEl.textContent = state.settled ? 'SETTLED' : chapterFor(state.time);
  }

  function settle() {
    if (state.settled) return;
    state.settled = true;
    state.playing = false;
    state.time = duration;
    root.dataset.settled = 'true';
    chrome();
    if (renderedSettle) return;
    renderedSettle = true;
  }

  function unsettle() {
    state.settled = false;
    renderedSettle = false;
    root.dataset.settled = 'false';
    chrome();
  }

  function paint(t, idle) {
    state.time = t;
    state.idle = idle;
    renderAt(t, idle);
    chrome();
  }

  function frame(now) {
    raf = 0;
    if (!state.playing) return;
    if (!anchor) anchor = now;
    const next = Math.min(duration, baseTime + (now - anchor) / 1000);
    paint(next, 0);
    if (next >= duration) {
      settle();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function play(from = 0) {
    cancelAnimationFrame(raf);
    raf = 0;
    anchor = 0;
    baseTime = from;
    unsettle();
    state.playing = true;
    paint(from, 0);
    raf = requestAnimationFrame(frame);
  }

  function skip() {
    cancelAnimationFrame(raf);
    raf = 0;
    state.playing = false;
    settle();
    paint(duration, 0);
  }

  function replay() {
    play(0);
  }

  function setTime(t) {
    cancelAnimationFrame(raf);
    raf = 0;
    state.playing = false;
    const clamped = clamp(Number(t) || 0, 0, duration);
    if (clamped >= duration) {
      settle();
      paint(duration, 0);
    } else {
      unsettle();
      paint(clamped, 0);
    }
  }

  if (skipBtn) skipBtn.addEventListener('click', skip);
  if (replayBtn) replayBtn.addEventListener('click', replay);

  const onVisibility = () => {
    if (document.visibilityState === 'hidden' && state.playing) {
      state.playing = false;
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (document.visibilityState === 'visible' && !state.playing && !state.settled && state.time < duration) {
      state.playing = true;
      baseTime = state.time;
      anchor = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  window.__setFilmTime = setTime;
  window.__cinema = { state, skip, replay, setTime, duration };

  if (reduced) {
    skip();
  } else {
    play(0);
  }

  return { setTime, skip, replay, state };
}

/* ------------------------------------------------------------- small utils */
export function makeTextTexture(w, h, draw, options = {}) {
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  draw(ctx, canvas);
  const texture = canvasTexture(canvas, options);
  return { canvas, ctx, texture };
}

export function groundGradientTexture(colors = ['#0a0d14', '#05060a'], size = 512) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.44, size * 0.04, size * 0.5, size * 0.5, size * 0.62);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(1, colors[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(canvas, { srgb: true });
}
