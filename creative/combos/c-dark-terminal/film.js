import * as THREE from "./vendor/three/three.module.min.js";
import {
  formatCents,
  formatApr,
  formatAprDelta,
  computeCureBreakdown,
  shortHash,
} from "./workspace/js/format.js";

const FILM_DURATION_MS = 7800;
const params = new URLSearchParams(window.location.search);
const prefersReduced =
  window.matchMedia("(prefers-reduced-motion: reduce)").matches || params.has("still");
const forcedBeat = params.get("beat");

const rootEl = document.documentElement;
const statusTextEl = document.getElementById("film-status-text");
const progressFillEl = document.getElementById("film-progress-fill");
const beatPills = Array.from(document.querySelectorAll("[data-jump-beat]"));
const beat2Panel = document.getElementById("beat-2-panel");
const beat3Panel = document.getElementById("beat-3-panel");
const beat4Panel = document.getElementById("beat-4-panel");

// Exact deterministic integer cents (49500 + 12000 = 61500)
const cure = computeCureBreakdown(49500, 12000);
const tickerBoxAEl = document.getElementById("ticker-box-a");
const tickerBucketEl = document.getElementById("ticker-bucket");
const tickerTotalEl = document.getElementById("ticker-total");
const cureEquationEl = document.getElementById("cure-equation-line");
const tickerAprEl = document.getElementById("ticker-apr");
const nacCureSumEl = document.getElementById("nac-cure-sum");

if (cureEquationEl) cureEquationEl.textContent = cure.equation;
if (nacCureSumEl) nacCureSumEl.textContent = cure.equation;
if (tickerAprEl) {
  tickerAprEl.textContent = `${formatApr(71163)} \u2192 ${formatApr(71288)}`;
}

// Hydrate fixture hashes cleanly from data/loans.json
async function hydrateFilmFixture() {
  try {
    const res = await fetch("./data/loans.json");
    if (!res.ok) return;
    const data = await res.json();
    const loan1 = data.loans.find((l) => l.id === "loan-demo-001");
    if (!loan1) return;
    const prop = loan1.proposals && loan1.proposals[0];
    const intentEl = document.getElementById("film-intent-hash");
    const headEl = document.getElementById("film-head-hash");
    if (intentEl && prop) intentEl.textContent = prop.intent_hash;
    if (headEl && loan1.audit_head_hash) {
      headEl.textContent = `head: ${shortHash(loan1.audit_head_hash, 16)}`;
    }
  } catch {
    // Static fallback values stay intact if fetch fails
  }
}

// ---------------------------------------------------------------------------
// 3D Brass & Crimson Closing Arbiter Instrument (Three.js r185)
// ---------------------------------------------------------------------------
const canvas = document.getElementById("arbiter-canvas");
const fallbackCanvas = document.getElementById("arbiter-fallback");
let renderer = null;
let scene = null;
let camera = null;
let outerRing = null;
let innerRing = null;
let prismCore = null;
let arrestorGroup = null;
let particlesMesh = null;
let pointerX = 0;
let pointerY = 0;

function drawFallbackDial() {
  if (!fallbackCanvas) return;
  canvas.hidden = true;
  fallbackCanvas.hidden = false;
  const rect = fallbackCanvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  fallbackCanvas.width = Math.max(320, Math.floor(rect.width * dpr));
  fallbackCanvas.height = Math.max(240, Math.floor(rect.height * dpr));
  const ctx = fallbackCanvas.getContext("2d");
  if (!ctx) return;
  const w = fallbackCanvas.width;
  const h = fallbackCanvas.height;
  const cx = w * 0.56;
  const cy = h * 0.52;
  const r = Math.min(w, h) * 0.34;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "#8c6f32";
  ctx.lineWidth = 2 * dpr;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "#c8a253";
  ctx.lineWidth = 3 * dpr;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0.2, Math.PI * 1.82);
  ctx.stroke();

  // Crimson arrestor wedge
  ctx.strokeStyle = "#e5383b";
  ctx.lineWidth = 5 * dpr;
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.48, cy - r * 0.14);
  ctx.lineTo(cx + r * 1.05, cy - r * 0.31);
  ctx.stroke();
}

function initThreeInstrument() {
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, Math.max(300, window.innerHeight - 48), false);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(
      40,
      window.innerWidth / Math.max(300, window.innerHeight - 48),
      0.1,
      100
    );
    camera.position.set(-0.7, 0.4, 7.6);

    const ambient = new THREE.AmbientLight(0x282d3d, 1.4);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffdfb0, 2.8);
    keyLight.position.set(5, 6, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8892b0, 1.4);
    rimLight.position.set(-6, -3, 4);
    scene.add(rimLight);

    const arrestorGlow = new THREE.PointLight(0xe5383b, 3.0, 9);
    arrestorGlow.position.set(2.2, 0.5, 2.4);
    scene.add(arrestorGlow);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc8a253,
      metalness: 0.86,
      roughness: 0.24,
    });
    const brassDarkMat = new THREE.MeshStandardMaterial({
      color: 0x7a612c,
      metalness: 0.82,
      roughness: 0.35,
    });
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x151926,
      metalness: 0.4,
      roughness: 0.25,
    });
    const crimsonMat = new THREE.MeshStandardMaterial({
      color: 0xe5383b,
      emissive: 0x5c1114,
      metalness: 0.3,
      roughness: 0.28,
    });

    const instrumentGroup = new THREE.Group();
    instrumentGroup.position.set(0.35, 0.25, 0.25);
    instrumentGroup.scale.set(1.08, 1.08, 1.08);
    scene.add(instrumentGroup);

    // Outer calibrated brass ring + 36 micrometer lugs
    outerRing = new THREE.Group();
    const torusOuter = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.09, 20, 96), brassMat);
    outerRing.add(torusOuter);
    for (let i = 0; i < 36; i += 1) {
      const ang = (i / 36) * Math.PI * 2;
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(i % 3 === 0 ? 0.18 : 0.1, 0.03, 0.07),
        i % 3 === 0 ? brassMat : brassDarkMat
      );
      tick.position.set(Math.cos(ang) * 2.04, Math.sin(ang) * 2.04, 0);
      tick.rotation.z = ang;
      outerRing.add(tick);
    }
    outerRing.rotation.set(0.32, -0.35, 0.1);
    instrumentGroup.add(outerRing);

    // Inner contra-rotating tolerance ring
    innerRing = new THREE.Group();
    const torusInner = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.065, 16, 72), brassDarkMat);
    innerRing.add(torusInner);
    const arcBar = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.025, 10, 48, Math.PI * 0.72), brassMat);
    arcBar.position.z = 0.08;
    innerRing.add(arcBar);
    innerRing.rotation.set(-0.45, 0.25, 0.4);
    instrumentGroup.add(innerRing);

    // Smoked obsidian arbiter prism core with crisp brass wireframe
    prismCore = new THREE.Group();
    const oct = new THREE.Mesh(new THREE.OctahedronGeometry(0.86, 0), obsidianMat);
    const wire = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.875, 0),
      new THREE.MeshBasicMaterial({ color: 0xd8b86f, wireframe: true })
    );
    prismCore.add(oct);
    prismCore.add(wire);
    instrumentGroup.add(prismCore);

    // Crimson policy arrestor pin blocking release closure
    arrestorGroup = new THREE.Group();
    const arrestorArm = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.11, 0.14), crimsonMat);
    arrestorArm.position.set(1.56, 0.34, 0.28);
    arrestorArm.rotation.z = 0.22;
    const arrestorCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 20), crimsonMat);
    arrestorCollar.rotation.x = Math.PI / 2;
    arrestorCollar.position.set(0.95, 0.2, 0.28);
    arrestorGroup.add(arrestorArm);
    arrestorGroup.add(arrestorCollar);
    instrumentGroup.add(arrestorGroup);

    // Subtle geometric calibration dust (disabled in reduced motion)
    if (!prefersReduced) {
      const count = 90;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        positions[i * 3] = (Math.random() - 0.35) * 9;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 6;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 4;
      }
      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({ color: 0xc8a253, size: 0.032, transparent: true, opacity: 0.55 });
      particlesMesh = new THREE.Points(pGeom, pMat);
      scene.add(particlesMesh);
    }

    renderer.render(scene, camera);
    return true;
  } catch {
    drawFallbackDial();
    return false;
  }
}

function renderInstrumentAt(tSec, beat) {
  if (!renderer || !scene || !camera) return;
  const speed = prefersReduced ? 0 : 1;
  if (outerRing) {
    outerRing.rotation.y = -0.35 + pointerX * 0.22 + tSec * 0.24 * speed;
    outerRing.rotation.x = 0.32 + pointerY * 0.14 + Math.sin(tSec * 0.6) * 0.06 * speed;
  }
  if (innerRing) {
    innerRing.rotation.z = 0.4 - tSec * 0.38 * speed;
    innerRing.rotation.y = 0.25 + pointerX * 0.18;
  }
  if (prismCore) {
    prismCore.rotation.y = tSec * 0.5 * speed + (beat - 1) * 0.35;
    prismCore.rotation.x = 0.28 + pointerY * 0.12;
  }
  if (arrestorGroup) {
    // Arrestor pulses slightly when Beat 2 or Beat 4 highlights Held state (static under reduced motion)
    const lockOffset = beat === 2 || beat === 4 ? 0.0 : 0.04;
    arrestorGroup.position.x = prefersReduced ? 0 : lockOffset;
  }
  if (particlesMesh && !prefersReduced) {
    particlesMesh.rotation.y = tSec * 0.05;
  }
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Hero-Only Number Ticker (strict integer cents, zero float-string rounding)
// ---------------------------------------------------------------------------
function easeOutExpo(t) {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function updateHeroTickers(progressRatio) {
  if (progressRatio <= 0 && !prefersReduced && rootEl.dataset.beat === "1") {
    if (tickerBoxAEl) tickerBoxAEl.textContent = "AWAITING";
    if (tickerBucketEl) tickerBucketEl.textContent = "AWAITING";
    if (tickerTotalEl) tickerTotalEl.textContent = "AWAITING";
    return;
  }
  const e = prefersReduced ? 1 : easeOutExpo(Math.max(0, Math.min(1, progressRatio)));
  const b = Math.round(49500 * e);
  const k = Math.round(12000 * e);
  const tot = b + k; // integer cents sum
  if (tickerBoxAEl) tickerBoxAEl.textContent = formatCents(b);
  if (tickerBucketEl) tickerBucketEl.textContent = formatCents(k);
  if (tickerTotalEl) tickerTotalEl.textContent = formatCents(tot);
}

// ---------------------------------------------------------------------------
// Animated Beam SVG Gradient Position (disabled under reduced motion)
// ---------------------------------------------------------------------------
const beamGrad = document.getElementById("beam-brass");
function updateBeam(elapsedMs) {
  if (!beamGrad) return;
  if (prefersReduced) {
    beamGrad.setAttribute("x1", "68");
    beamGrad.setAttribute("x2", "692");
    return;
  }
  const cycle = (elapsedMs % 2200) / 2200;
  const xStart = -140 + cycle * 920;
  beamGrad.setAttribute("x1", String(Math.round(xStart)));
  beamGrad.setAttribute("x2", String(Math.round(xStart + 180)));
}

// ---------------------------------------------------------------------------
// Beat Choreography State Machine (1 -> 2 -> 3 -> 4 -> settled)
// ---------------------------------------------------------------------------
let filmStartMs = performance.now();
let isSettled = false;
let currentBeat = 1;
let rafId = 0;

function applyBeatVisuals(beat, stateLabel, pct) {
  currentBeat = beat;
  rootEl.dataset.beat = String(beat);

  beatPills.forEach((pill) => {
    const num = Number(pill.dataset.jumpBeat);
    pill.classList.toggle("is-active", num === beat);
  });

  if (beat2Panel) beat2Panel.classList.toggle("is-highlighted", beat === 2);
  if (beat3Panel) beat3Panel.classList.toggle("is-highlighted", beat === 3);
  if (beat4Panel) beat4Panel.classList.toggle("is-highlighted", beat === 4);

  if (progressFillEl) progressFillEl.style.width = `${pct}%`;
  if (statusTextEl) statusTextEl.textContent = stateLabel;
}

function settleFilm(reasonBeat = 4) {
  isSettled = true;
  rootEl.dataset.state = "settled";
  updateHeroTickers(1);
  updateBeam(1100);
  applyBeatVisuals(
    reasonBeat,
    prefersReduced ? "STATIC INSTRUMENT · REDUCED MOTION" : "FILM SETTLED · READY FOR WORKSPACE",
    100
  );
  renderInstrumentAt(0, reasonBeat);
}

function stepFilm(now) {
  const elapsed = now - filmStartMs;
  if (!isSettled) {
    if (elapsed < 1600) {
      applyBeatVisuals(1, "BEAT 01 / 04 · 3D BRASS ARBITER", Math.round((elapsed / FILM_DURATION_MS) * 100));
      updateHeroTickers(0);
    } else if (elapsed < 3600) {
      applyBeatVisuals(2, "BEAT 02 / 04 · CIRCUIT & CURE SUM", Math.round((elapsed / FILM_DURATION_MS) * 100));
      updateHeroTickers((elapsed - 1600) / 1500);
    } else if (elapsed < 5600) {
      applyBeatVisuals(3, "BEAT 03 / 04 · VERSION TIMELINE & AUDIT", Math.round((elapsed / FILM_DURATION_MS) * 100));
      updateHeroTickers(1);
    } else if (elapsed < FILM_DURATION_MS) {
      applyBeatVisuals(4, "BEAT 04 / 04 · HUMAN AUTH GATE", Math.round((elapsed / FILM_DURATION_MS) * 100));
      updateHeroTickers(1);
    } else {
      settleFilm(4);
    }
  }

  updateBeam(elapsed);
  renderInstrumentAt(elapsed / 1000, currentBeat);

  if (!prefersReduced) {
    rafId = requestAnimationFrame(stepFilm);
  }
}

function replayFilm() {
  if (prefersReduced) {
    settleFilm(4);
    return;
  }
  isSettled = false;
  rootEl.dataset.state = "playing";
  filmStartMs = performance.now();
  updateHeroTickers(0);
  applyBeatVisuals(1, "BEAT 01 / 04 · 3D BRASS ARBITER", 4);
}

// Event bindings
window.addEventListener("pointermove", (e) => {
  pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
  pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
  if (prefersReduced && renderer) {
    renderInstrumentAt(0, currentBeat);
  }
});

window.addEventListener("resize", () => {
  if (renderer && camera) {
    const h = Math.max(300, window.innerHeight - 48);
    camera.aspect = window.innerWidth / h;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, h, false);
    renderInstrumentAt(0, currentBeat);
  } else if (fallbackCanvas && !fallbackCanvas.hidden) {
    drawFallbackDial();
  }
});

document.getElementById("btn-skip-film")?.addEventListener("click", () => {
  settleFilm(4);
});

document.getElementById("btn-replay-film")?.addEventListener("click", () => {
  replayFilm();
});

beatPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    const target = Number(pill.dataset.jumpBeat);
    isSettled = true;
    rootEl.dataset.state = "settled";
    updateHeroTickers(target >= 2 ? 1 : 0);
    applyBeatVisuals(target, `INSPECTING BEAT 0${target} / 04`, target * 25);
    renderInstrumentAt(target * 0.8, target);
  });
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    settleFilm(4);
  }
});

// Boot
hydrateFilmFixture();
initThreeInstrument();

if (forcedBeat === "settled") {
  settleFilm(4);
} else if (forcedBeat && ["1", "2", "3", "4"].includes(forcedBeat)) {
  const b = Number(forcedBeat);
  isSettled = true;
  rootEl.dataset.state = "playing";
  applyBeatVisuals(b, `BEAT 0${b} / 04`, b * 25);
  updateHeroTickers(b >= 2 ? 1 : 0);
  renderInstrumentAt(b * 0.7, b);
} else if (prefersReduced) {
  rootEl.dataset.reducedMotion = "true";
  settleFilm(4);
} else {
  rootEl.dataset.state = "playing";
  filmStartMs = performance.now();
  rafId = requestAnimationFrame(stepFilm);
}
