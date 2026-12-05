import * as THREE from 'three';
import {
  createRenderer, loadEnvironment, loadPBR, canvasTexture, makeCanvas,
  CameraRig, initFilm, clamp01, smoothstep, lerp, paperGrain, drawFibers, waitForFonts,
} from '../shared/cinema.js';

/* ================================================================== study III
   The Terrain of Record.

   A single physical object: a cut-paper relief of a river basin, one metre of
   stacked strata at its edge, brass survey contours inlaid into the terraces,
   black ink water in the valleys, and one vermilion proof thread that can be
   followed from the near edge to a stone marker stamped HELD.

   The camera begins at the cut edge of the paper, rises over the first ridge,
   drops into the river valley, walks the thread to the survey marker, and then
   pulls back into the landing composition. Nothing here is a video plate.
   ========================================================================= */

const canvas = document.getElementById('scene');
const root = document.documentElement;
const loader = document.getElementById('loader');
const renderer = createRenderer(canvas);
renderer.toneMappingExposure = 1.04;
renderer.setClearColor(0x06080d, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x1b1618, 0.0125);

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 260);

const W = 72;
const D = 48;
const NW = 300;
const ND = 198;
const STEP = 0.22;
const WATER_Y = 1.34;
let jitterSeed = 495;
const jitter = () => ((jitterSeed = (jitterSeed * 1664525 + 1013904223) >>> 0) / 4294967296);

/* ---------------------------------------------------------------- noise */
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += vnoise(x * freq, y * freq) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

/* The river is the spine of the whole composition. The route follows its
   northern bank, so the thread and the water describe the same argument. */
const RIVER = [
  [-40, 22], [-31, 18.5], [-24, 14], [-18, 12.5], [-13, 9.5],
  [-8, 8.8], [-4, 5.2], [1, 3.6], [4.5, 0.4], [6.7, -4.4], [8.4, -9], [9.4, -23],
];

function riverDistance(x, z) {
  let best = 1e9;
  for (let i = 0; i < RIVER.length - 1; i += 1) {
    const [ax, az] = RIVER[i];
    const [bx, bz] = RIVER[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const wx = x - ax;
    const wz = z - az;
    const t = clamp01((wx * vx + wz * vz) / (vx * vx + vz * vz));
    const dx = x - (ax + vx * t);
    const dz = z - (az + vz * t);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

function rawHeight(x, z) {
  const broad = fbm(x * 0.035 + 2.1, z * 0.035 - 1.7, 5);
  let h = Math.pow(broad, 1.22) * 9.2;
  const ridge = 1 - Math.abs(fbm(x * 0.021 - 4.2, z * 0.021 + 8.1, 3) * 2 - 1);
  h += Math.pow(ridge, 2.2) * 3.3;
  const d = riverDistance(x, z);
  h -= 3.5 * Math.exp(-(d * d) / (2 * 4.15 * 4.15));
  // A flat terrace for the survey marker: a made thing on made ground.
  const dm = Math.hypot(x - 7.1, z + 5.4);
  if (dm < 8.2) h = lerp(4.55, h, smoothstep(3.4, 8.2, dm));
  return Math.max(0.18, h);
}
function heightAt(x, z) {
  return Math.max(0.18, Math.round(rawHeight(x, z) / STEP) * STEP);
}

const MONO = { x: 7.1, z: -5.4, y: heightAt(7.1, -5.4) };

/* ---------------------------------------------------------- renderer size */
let portrait = 0;
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  portrait = clamp01((1.02 - camera.aspect) / 0.62);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

/* --------------------------------------------------------------- assets */
const texLoader = new THREE.TextureLoader();

function makePaperBump() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);
  const img = ctx.getImageData(0, 0, 512, 512);
  const d = img.data;
  let s = 91;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < d.length; i += 4) {
    const n = 128 + (rnd() - 0.5) * 34;
    d[i] = n;
    d[i + 1] = n;
    d[i + 2] = n;
  }
  ctx.putImageData(img, 0, 0);
  drawFibers(ctx, 512, 512, { count: 2400, color: 'rgba(255,255,255,0.14)', seed: 12 });
  return c;
}

function makeStrataTexture() {
  const c = makeCanvas(1024, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c0b09';
  ctx.fillRect(0, 0, 1024, 512);
  let seed = 431;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const bands = ['#0a0908', '#15120e', '#201b14', '#2a2318', '#342b1d', '#100e0b', '#191510', '#453a28'];
  let y = 0;
  let i = 0;
  while (y < 512) {
    const bright = i % 11 === 0;
    const h = bright ? 1 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 8);
    ctx.fillStyle = bright ? (i % 22 === 0 ? '#c8b591' : '#8d7a5a') : bands[i % bands.length];
    ctx.globalAlpha = bright ? 0.9 : 0.5 + rnd() * 0.45;
    ctx.fillRect(0, y, 1024, h);
    if (!bright && i % 7 === 0) {
      ctx.fillStyle = 'rgba(236,220,190,0.08)';
      ctx.fillRect(0, y, 1024, 1);
    }
    y += h;
    i += 1;
  }
  ctx.globalAlpha = 1;
  paperGrain(ctx, 1024, 512, 0.09, 31);
  drawFibers(ctx, 1024, 512, { count: 5200, color: 'rgba(255,250,235,0.035)', seed: 77 });
  return c;
}

function makeRulerTexture() {
  const c = makeCanvas(4096, 96);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#15120d';
  ctx.fillRect(0, 0, 4096, 96);
  const grad = ctx.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0, 'rgba(205,168,104,0.55)');
  grad.addColorStop(0.45, 'rgba(112,85,48,0.32)');
  grad.addColorStop(1, 'rgba(20,16,11,0.6)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4096, 96);
  ctx.strokeStyle = 'rgba(232,205,158,0.6)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 4096; x += 16) {
    const major = x % 256 === 0;
    const mid = x % 64 === 0;
    ctx.globalAlpha = major ? 0.9 : mid ? 0.5 : 0.24;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 96);
    ctx.lineTo(x + 0.5, major ? 34 : mid ? 60 : 78);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(238,220,184,0.74)';
  ctx.font = '500 26px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.16em'; } catch { /* ignore */ }
  ctx.fillText('RELIEF OF RECORD · M-495 · SCALE 1:500', 76, 45);
  return c;
}

function makeSkyTexture() {
  const c = makeCanvas(2048, 1024);
  const ctx = c.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 1024);
  sky.addColorStop(0, '#03050d');
  sky.addColorStop(0.2, '#080d1a');
  sky.addColorStop(0.34, '#141b2c');
  sky.addColorStop(0.435, '#3d3540');
  sky.addColorStop(0.48, '#8d5c4e');
  sky.addColorStop(0.512, '#d99563');
  sky.addColorStop(0.532, '#f2bd8b');
  sky.addColorStop(0.55, '#b77051');
  sky.addColorStop(0.585, '#493028');
  sky.addColorStop(0.66, '#120f11');
  sky.addColorStop(1, '#050507');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 2048, 1024);

  const sx = 1342;
  const sy = 470;
  for (const x of [sx, sx - 2048, sx + 2048]) {
    const glow = ctx.createRadialGradient(x, sy, 4, x, sy, 480);
    glow.addColorStop(0, 'rgba(255,247,219,1)');
    glow.addColorStop(0.05, 'rgba(255,224,172,0.86)');
    glow.addColorStop(0.16, 'rgba(247,178,116,0.4)');
    glow.addColorStop(0.42, 'rgba(196,118,74,0.1)');
    glow.addColorStop(1, 'rgba(70,38,30,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 2048, 1024);
    const disc = ctx.createRadialGradient(x, sy, 0, x, sy, 30);
    disc.addColorStop(0, 'rgba(255,250,231,0.98)');
    disc.addColorStop(0.45, 'rgba(255,221,168,0.55)');
    disc.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = disc;
    ctx.fillRect(x - 30, sy - 30, 60, 60);
  }

  // Long, quiet cloud smears: violet above, ember at the horizon.
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 26; i += 1) {
    const y = 350 + jitter() * 150;
    const x = jitter() * 2048;
    const w = 140 + jitter() * 520;
    const h = 2 + jitter() * 9;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    const warm = y > 450;
    g.addColorStop(0, warm ? 'rgba(214,143,101,0)' : 'rgba(54,70,102,0)');
    g.addColorStop(0.38, warm
      ? `rgba(228,153,108,${0.025 + jitter() * 0.06})`
      : `rgba(72,88,124,${0.025 + jitter() * 0.05})`);
    g.addColorStop(1, 'rgba(40,30,34,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalCompositeOperation = 'source-over';

  // A single band of thin, dark stratus gives the dawn some weight.
  ctx.fillStyle = 'rgba(37,28,33,0.18)';
  ctx.fillRect(0, 398, 2048, 5);
  ctx.fillStyle = 'rgba(37,28,33,0.1)';
  ctx.fillRect(0, 424, 2048, 2);
  return c;
}

function makeWaterNormal() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(512, 512);
  const d = img.data;
  const sample = (x, y) =>
    Math.sin((x / 512) * Math.PI * 2 * 3 + Math.sin((y / 512) * Math.PI * 2 * 2) * 0.8)
    + 0.55 * Math.sin((y / 512) * Math.PI * 2 * 5 + 1.4)
    + 0.3 * Math.sin(((x + y) / 512) * Math.PI * 2 * 7);
  for (let y = 0; y < 512; y += 1) {
    for (let x = 0; x < 512; x += 1) {
      const dx = sample(x + 1, y) - sample(x - 1, y);
      const dy = sample(x, y + 1) - sample(x, y - 1);
      const nx = -dx * 0.55;
      const ny = -dy * 0.55;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * 512 + x) * 4;
      d[i] = (nx / len) * 127.5 + 127.5;
      d[i + 1] = (ny / len) * 127.5 + 127.5;
      d[i + 2] = (nz / len) * 127.5 + 127.5;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function makeMonolithFace() {
  const c = makeCanvas(640, 1100);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 640, 1100);
  g.addColorStop(0, '#292723');
  g.addColorStop(0.5, '#1b1a17');
  g.addColorStop(1, '#0d0d0c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 640, 1100);
  paperGrain(ctx, 640, 1100, 0.08, 44);
  ctx.strokeStyle = 'rgba(214,178,116,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, 552, 1012);
  ctx.strokeStyle = 'rgba(214,178,116,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(60, 60, 520, 980);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(214,178,116,0.62)';
  ctx.font = '400 22px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.22em'; } catch { /* ignore */ }
  ctx.fillText('SURVEY MARKER', 320, 148);
  ctx.fillText('NO. 03 / M-495', 320, 184);

  ctx.fillStyle = 'rgba(241,231,212,0.9)';
  ctx.font = '500 168px "Cormorant Garamond", serif';
  try { ctx.letterSpacing = '0.04em'; } catch { /* ignore */ }
  ctx.fillText('HELD', 320, 512);

  ctx.fillStyle = 'rgba(216,161,95,0.85)';
  ctx.fillRect(150, 566, 340, 2);

  ctx.fillStyle = 'rgba(241,231,212,0.66)';
  ctx.font = '400 25px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.16em'; } catch { /* ignore */ }
  ctx.fillText('AWAITING A HUMAN', 320, 640);
  ctx.fillText('NO RELEASE CONTROL', 320, 684);
  ctx.fillText('SYNTHETIC DATA', 320, 728);

  ctx.fillStyle = 'rgba(216,161,95,0.7)';
  ctx.beginPath();
  ctx.arc(320, 850, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(302, 850);
  ctx.lineTo(338, 850);
  ctx.moveTo(320, 832);
  ctx.lineTo(320, 868);
  ctx.stroke();
  return c;
}

function makeTagTexture(label, sub) {
  const c = makeCanvas(640, 384);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#221c13';
  ctx.fillRect(0, 0, 640, 384);
  const g = ctx.createLinearGradient(0, 0, 640, 384);
  g.addColorStop(0, 'rgba(203,163,99,0.3)');
  g.addColorStop(1, 'rgba(20,15,9,0.45)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 640, 384);
  paperGrain(ctx, 640, 384, 0.09, 19);
  ctx.strokeStyle = 'rgba(211,174,110,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, 596, 340);
  ctx.fillStyle = 'rgba(239,225,199,0.9)';
  ctx.font = '600 58px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.06em'; } catch { /* ignore */ }
  ctx.fillText(label, 52, 128);
  ctx.fillStyle = 'rgba(211,174,110,0.72)';
  ctx.font = '400 30px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.1em'; } catch { /* ignore */ }
  ctx.fillText(sub, 52, 188);
  ctx.fillStyle = 'rgba(183,70,54,0.85)';
  ctx.font = '500 24px "IBM Plex Mono", monospace';
  ctx.fillText('SPECIMEN M-495', 52, 304);
  return c;
}

/* --------------------------------------------------------------- scene */
let water;
let dust;
let sun;
let sky;
let terrain;
let routeCurve;
let monolith;
let revealLights = [];

function addLights() {
  sun = new THREE.DirectionalLight(0xffc493, 3.35);
  sun.position.set(-44, 19, -54);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0006;
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(0x3c4a63, 0x140f0b, 0.42);
  scene.add(hemi);

  // A warm bounce from the near edge reveals the cut paper faces.
  const fill = new THREE.DirectionalLight(0xffd0a2, 0.72);
  fill.position.set(30, 9, 30);
  scene.add(fill);

  const cool = new THREE.DirectionalLight(0x748cb4, 0.26);
  cool.position.set(-28, 8, 18);
  scene.add(cool);

  const horizon = new THREE.PointLight(0xff9a58, 120, 85, 2);
  horizon.position.set(-34, 7, -30);
  scene.add(horizon);
}

function addSky() {
  const map = canvasTexture(makeSkyTexture(), { srgb: true, anisotropy: 4 });
  const geo = new THREE.SphereGeometry(180, 48, 32);
  const mat = new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false });
  sky = new THREE.Mesh(geo, mat);
  sky.rotation.y = Math.PI / 2;
  sky.renderOrder = -10;
  scene.add(sky);
}

function addTerrain(rock) {
  let geo = new THREE.PlaneGeometry(W, D, NW, ND);
  geo.rotateX(-Math.PI / 2);
  const basePos = geo.attributes.position;
  for (let i = 0; i < basePos.count; i += 1) {
    basePos.setY(i, heightAt(basePos.getX(i), basePos.getZ(i)));
  }
  geo = geo.toNonIndexed();

  // Colour by face orientation. The tops are dark paper; the cut faces are the
  // pale layers of the stack. This is the whole physical read of the relief.
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const topPalette = [0x191a1c, 0x1e1f21, 0x232221, 0x282623, 0x2d2923, 0x322c25];
  const edgePalette = [0x7a6a50, 0x665740, 0x8a7759, 0x554734];
  const c = new THREE.Color();
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    va.fromBufferAttribute(pos, i);
    vb.fromBufferAttribute(pos, i + 1);
    vc.fromBufferAttribute(pos, i + 2);
    ab.subVectors(vb, va);
    ac.subVectors(vc, va);
    n.crossVectors(ab, ac).normalize();
    const ny = Math.abs(n.y);
    const avgY = (va.y + vb.y + vc.y) / 3;
    const tier = Math.round(avgY / STEP);
    const isTop = ny > 0.56;
    const palette = isTop ? topPalette : edgePalette;
    c.setHex(palette[((tier % palette.length) + palette.length) % palette.length]);
    const jitter = isTop ? 0.9 + hash2(va.x * 3.1, va.z * 3.1) * 0.18 : 0.86 + hash2(vb.x * 4.7, vb.z * 4.7) * 0.28;
    c.multiplyScalar(jitter);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    colors[i * 3 + 3] = c.r;
    colors[i * 3 + 4] = c.g;
    colors[i * 3 + 5] = c.b;
    colors[i * 3 + 6] = c.r;
    colors[i * 3 + 7] = c.g;
    colors[i * 3 + 8] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const bump = canvasTexture(makePaperBump(), { srgb: false, repeat: [30, 21] });
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: true,
    bumpMap: bump,
    bumpScale: 0.11,
    envMapIntensity: 0.2,
  });
  terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  terrain.castShadow = false;
  terrain.position.y = 0.02;
  scene.add(terrain);

  // The cut edge: a deep stack of paper layers supporting the relief.
  const sideMap = canvasTexture(makeStrataTexture(), { srgb: true, repeat: [4, 1], anisotropy: 8 });
  const sideMat = new THREE.MeshStandardMaterial({
    map: sideMap,
    roughness: 0.88,
    metalness: 0.02,
    bumpMap: bump.clone(),
    bumpScale: 0.18,
  });
  sideMat.bumpMap.repeat.set(10, 4);
  sideMat.bumpMap.needsUpdate = true;
  const topMat = new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.9 });
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(W + 1.2, 1.9, D + 1.2),
    [sideMat, sideMat, topMat, topMat, sideMat, sideMat],
  );
  base.position.y = -0.94;
  base.receiveShadow = true;
  base.castShadow = true;
  scene.add(base);

  // A brass fillet along the front edge of the stack.
  const filletMat = new THREE.MeshStandardMaterial({ color: 0x8f6a37, metalness: 0.85, roughness: 0.34 });
  const fillet = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, 0.12, 0.18), filletMat);
  fillet.position.set(0, 0.08, D / 2 + 0.56);
  scene.add(fillet);

  // The rock texture appears only where the record becomes a built thing.
  const rockMap = rock;
  const stoneMat = new THREE.MeshStandardMaterial({
    map: rockMap.map,
    normalMap: rockMap.normalMap,
    roughnessMap: rockMap.roughnessMap,
    color: 0x706b61,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.55, 3.5), stoneMat);
  plinth.position.set(MONO.x, MONO.y + 0.28, MONO.z);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  scene.add(plinth);

  const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.93, 3.7, 4, 1), stoneMat);
  obelisk.position.set(MONO.x, MONO.y + 2.4, MONO.z);
  obelisk.rotation.y = Math.PI / 4;
  obelisk.castShadow = true;
  obelisk.receiveShadow = true;
  scene.add(obelisk);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.63, 0.63, 0.16, 4, 1),
    new THREE.MeshStandardMaterial({ color: 0x9a743d, metalness: 0.9, roughness: 0.28 }),
  );
  cap.position.set(MONO.x, MONO.y + 4.34, MONO.z);
  cap.rotation.y = Math.PI / 4;
  cap.castShadow = true;
  scene.add(cap);

  const faceFrame = new THREE.Mesh(
    new THREE.BoxGeometry(1.46, 2.2, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x6f522b, metalness: 0.85, roughness: 0.36 }),
  );
  faceFrame.position.set(MONO.x, MONO.y + 2.72, MONO.z + 0.82);
  scene.add(faceFrame);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.28, 2.02),
    new THREE.MeshStandardMaterial({
      map: canvasTexture(makeMonolithFace(), { srgb: true, anisotropy: 8 }),
      roughness: 0.55,
      metalness: 0.08,
      emissive: 0x2a1a0a,
      emissiveIntensity: 0.6,
    }),
  );
  face.position.set(MONO.x, MONO.y + 2.72, MONO.z + 0.89);
  face.rotation.y = 0.06;
  scene.add(face);
  monolith = face;

  const markerLight = new THREE.PointLight(0xffbd77, 22, 9, 2);
  markerLight.position.set(MONO.x - 0.6, MONO.y + 2.5, MONO.z + 2.2);
  scene.add(markerLight);

  // A vermilion cord tied around the marker's waist.
  const cord = new THREE.Mesh(
    new THREE.TorusGeometry(0.79, 0.035, 6, 48),
    new THREE.MeshStandardMaterial({ color: 0x9c2e26, emissive: 0x4a0c08, emissiveIntensity: 0.55, roughness: 0.6 }),
  );
  cord.rotation.x = Math.PI / 2;
  cord.position.set(MONO.x, MONO.y + 1.62, MONO.z);
  scene.add(cord);

  buildContours();
  buildRoute();
  addTags();
}

function buildSkirt() {
  // Close the relief with vertical cut faces. The top of each wall follows the
  // terrain, so the whole object reads as a block of paper layers cut open.
  const strata = canvasTexture(makeStrataTexture(), { srgb: true, anisotropy: 8 });
  strata.wrapS = strata.wrapT = THREE.RepeatWrapping;
  const bump = canvasTexture(makePaperBump(), { srgb: false, repeat: [6, 3] });
  const mat = new THREE.MeshStandardMaterial({
    map: strata,
    roughness: 0.9,
    metalness: 0.03,
    bumpMap: bump,
    bumpScale: 0.16,
    side: THREE.DoubleSide,
  });

  const positions = [];
  const uvs = [];
  const indices = [];
  const quad = (x0, z0, x1, z1, u0, u1) => {
    const t0 = heightAt(x0, z0);
    const t1 = heightAt(x1, z1);
    const b = positions.length / 3;
    positions.push(x0, 0, z0, x1, 0, z1, x1, t1, z1, x0, t0, z0);
    uvs.push(u0, 0, u1, 0, u1, t1 / 3.4, u0, t0 / 3.4);
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };

  const segX = 300;
  const segZ = 200;
  const dx = W / segX;
  const dz = D / segZ;
  for (let i = 0; i < segX; i += 1) {
    const x0 = -W / 2 + i * dx;
    const x1 = x0 + dx;
    quad(x0, D / 2, x1, D / 2, (i * dx) / 7, ((i + 1) * dx) / 7);
    quad(x0, -D / 2, x1, -D / 2, (i * dx) / 7, ((i + 1) * dx) / 7);
  }
  for (let j = 0; j < segZ; j += 1) {
    const z0 = -D / 2 + j * dz;
    const z1 = z0 + dz;
    quad(-W / 2, z0, -W / 2, z1, (j * dz) / 7, ((j + 1) * dz) / 7);
    quad(W / 2, z0, W / 2, z1, (j * dz) / 7, ((j + 1) * dz) / 7);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const skirt = new THREE.Mesh(geo, mat);
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  scene.add(skirt);
}

function buildContours() {
  const nx = 188;
  const nz = 126;
  const heights = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      const x = (i / nx - 0.5) * W;
      const z = (j / nz - 0.5) * D;
      heights[j * (nx + 1) + i] = heightAt(x, z);
    }
  }
  const positions = [];
  const indices = [];
  const levels = [2.0, 4.2, 6.4];
  const at = (i, j) => heights[j * (nx + 1) + i];
  const gx = (i) => (i / nx - 0.5) * W;
  const gz = (j) => (j / nz - 0.5) * D;
  const WIDTH = 0.13;

  for (const level of levels) {
    for (let j = 0; j < nz; j += 1) {
      for (let i = 0; i < nx; i += 1) {
        const h00 = at(i, j);
        const h10 = at(i + 1, j);
        const h01 = at(i, j + 1);
        const h11 = at(i + 1, j + 1);
        const pts = [];
        if ((h00 < level) !== (h10 < level)) pts.push([gx(i + (level - h00) / (h10 - h00)), gz(j)]);
        if ((h10 < level) !== (h11 < level)) pts.push([gx(i + 1), gz(j + (level - h10) / (h11 - h10))]);
        if ((h11 < level) !== (h01 < level)) pts.push([gx(i + (level - h11) / (h01 - h11)), gz(j + 1)]);
        if ((h01 < level) !== (h00 < level)) pts.push([gx(i), gz(j + (level - h01) / (h00 - h01))]);
        if (pts.length < 2) continue;
        const [a, b] = pts;
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz) || 1;
        const nxv = (-dz / len) * WIDTH;
        const nzv = (dx / len) * WIDTH;
        const y = level + 0.04;
        const base = positions.length / 3;
        positions.push(
          a[0] + nxv, y, a[1] + nzv,
          a[0] - nxv, y, a[1] - nzv,
          b[0] + nxv, y, b[1] + nzv,
          b[0] - nxv, y, b[1] - nzv,
        );
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8a5c28,
    metalness: 0.5,
    roughness: 0.52,
    emissive: 0x2a1808,
    emissiveIntensity: 0.3,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lines = new THREE.Mesh(geo, mat);
  lines.renderOrder = 1;
  scene.add(lines);
}

function buildRoute() {
  const controls = [
    [-30, 18.4], [-24, 14.3], [-18, 12.7], [-13, 9.8], [-8.4, 8.7],
    [-4.2, 5.4], [0.6, 3.5], [4.2, 0.5], [6.5, -4.2],
  ];
  const pts = controls.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 0.34, z));
  routeCurve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
  const geo = new THREE.TubeGeometry(routeCurve, 420, 0.055, 7, false);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x761d18,
    roughness: 0.48,
    metalness: 0.12,
    emissive: 0x7a1b14,
    emissiveIntensity: 0.72,
  });
  const tube = new THREE.Mesh(geo, mat);
  tube.castShadow = false;
  scene.add(tube);

  // The final length of cord leaves the ground and ties to the marker.
  const end = pts[pts.length - 1];
  const tie = new THREE.CatmullRomCurve3([
    end,
    new THREE.Vector3(6.9, end.y + 0.5, -4.6),
    new THREE.Vector3(MONO.x, MONO.y + 1.58, MONO.z + 0.82),
  ]);
  const tieGeo = new THREE.TubeGeometry(tie, 48, 0.055, 7, false);
  scene.add(new THREE.Mesh(tieGeo, mat));

  // Brass survey pins, deliberately sparse: four claims, not a dashboard.
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xa77d43, metalness: 0.9, roughness: 0.3 });
  const pinGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.98, 6);
  const stops = [
    { u: 0.18, label: 'LE v1', sub: 'SOURCE / BOX A' },
    { u: 0.46, label: 'CD v2', sub: 'CORRECTION / BUCKET' },
    { u: 0.74, label: 'HELD', sub: 'HUMAN GATE' },
    { u: 0.94, label: 'REVIEW', sub: 'EXTERNAL READY' },
  ];
  for (const stop of stops) {
    const p = routeCurve.getPointAt(stop.u);
    const pin = new THREE.Mesh(pinGeo, pinMat);
    pin.position.set(p.x, p.y + 0.42, p.z);
    pin.castShadow = true;
    scene.add(pin);
    const tag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.47),
      new THREE.MeshStandardMaterial({
        map: canvasTexture(makeTagTexture(stop.label, stop.sub), { srgb: true }),
        roughness: 0.8,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    );
    tag.position.set(p.x + 0.3, p.y + 0.94, p.z + 0.1);
    tag.rotation.set(-0.3, -0.55, 0.08);
    tag.castShadow = true;
    scene.add(tag);
  }
}

function addTags() {
  // A brass specimen plate screwed to the cut face of the stack. This is the
  // first thing the camera sees: the object declares itself before the land.
  const c = makeCanvas(1800, 430);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d1810';
  ctx.fillRect(0, 0, 1800, 430);
  const plateGrad = ctx.createLinearGradient(0, 0, 1800, 430);
  plateGrad.addColorStop(0, 'rgba(196,154,92,0.36)');
  plateGrad.addColorStop(0.5, 'rgba(81,60,35,0.12)');
  plateGrad.addColorStop(1, 'rgba(12,10,7,0.48)');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(0, 0, 1800, 430);
  paperGrain(ctx, 1800, 430, 0.06, 23);
  ctx.strokeStyle = 'rgba(211,174,110,0.64)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 1764, 394);
  ctx.strokeStyle = 'rgba(211,174,110,0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(36, 36, 1728, 358);

  ctx.fillStyle = 'rgba(240,227,203,0.92)';
  ctx.font = '500 86px "Cormorant Garamond", serif';
  try { ctx.letterSpacing = '0.03em'; } catch { /* ignore */ }
  ctx.fillText('RELIEF OF RECORD', 78, 166);
  ctx.fillStyle = 'rgba(211,174,110,0.86)';
  ctx.font = '400 30px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.2em'; } catch { /* ignore */ }
  ctx.fillText('SPECIMEN M-495 · CLOSING COORDINATION', 82, 244);
  ctx.fillText('SCALE 1:500 · SYNTHETIC DEMONSTRATION', 82, 294);

  ctx.strokeStyle = 'rgba(211,174,110,0.5)';
  ctx.beginPath();
  ctx.arc(1630, 92, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(1630, 338, 7, 0, Math.PI * 2);
  ctx.stroke();

  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 1.31),
    new THREE.MeshStandardMaterial({
      map: canvasTexture(c, { srgb: true, anisotropy: 8 }),
      roughness: 0.4,
      metalness: 0.4,
    }),
  );
  plaque.position.set(4.6, 1.32, D / 2 + 0.035);
  scene.add(plaque);

  const ruler = new THREE.Mesh(
    new THREE.PlaneGeometry(17, 0.4),
    new THREE.MeshStandardMaterial({
      map: canvasTexture(makeRulerTexture(), { srgb: true, anisotropy: 8 }),
      roughness: 0.4,
      metalness: 0.4,
    }),
  );
  ruler.position.set(-11, 0.42, D / 2 + 0.032);
  scene.add(ruler);
}

function addWater() {
  const normal = canvasTexture(makeWaterNormal(), { srgb: false });
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({
    color: 0x010203,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.05,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.32, 0.32),
  });

  // The river is a narrow ribbon, not a lake. A full plane would cut across
  // the front of the model and read as a mirror table.
  const path = new THREE.CatmullRomCurve3(
    RIVER.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.38,
  );
  const segs = 260;
  const positions = [];
  const uvs = [];
  const indices = [];
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  for (let i = 0; i <= segs; i += 1) {
    const u = i / segs;
    path.getPointAt(u, p);
    path.getTangentAt(u, tan);
    const nx = -tan.z;
    const nz = tan.x;
    const len = Math.hypot(nx, nz) || 1;
    const width = 1.35 + 1.0 * (0.5 + 0.5 * Math.sin(u * 17.5 + 0.6)) + 0.32 * Math.sin(u * 39);
    positions.push(p.x + (nx / len) * width, WATER_Y, p.z + (nz / len) * width);
    positions.push(p.x - (nx / len) * width, WATER_Y, p.z - (nz / len) * width);
    uvs.push(u * 9, 0, u * 9, 1);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  water = new THREE.Mesh(geo, mat);
  water.receiveShadow = true;
  scene.add(water);
}

function addDust() {
  const count = 420;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    pos[i * 3] = (jitter() - 0.5) * 70;
    pos[i * 3 + 1] = 1.5 + jitter() * 13;
    pos[i * 3 + 2] = (jitter() - 0.5) * 48;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xe4cda5,
    size: 0.055,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  dust = new THREE.Points(geo, mat);
  scene.add(dust);
}

/* --------------------------------------------------------------- camera */
// A continuous descent from the cut edge into the basin and back out.
const RIG = new CameraRig(camera, [
  { t: 0.0, pos: [15.5, 1.35, 28.8], look: [3.0, 1.7, 23.4], fov: 31 },
  { t: 2.2, pos: [12.0, 6.6, 24.0], look: [-1.0, 3.2, 14.0], fov: 38 },
  { t: 4.6, pos: [8.5, 8.4, 18.5], look: [-3.0, 3.4, 4.0], fov: 42 },
  { t: 6.6, pos: [0.0, 4.15, 14.5], look: [-6.0, 2.25, 2.0], fov: 44 },
  { t: 8.6, pos: [-10.4, 3.0, 7.5], look: [-2.0, 2.05, -4.0], fov: 45 },
  { t: 10.4, pos: [-2.0, 3.35, 1.3], look: [6.8, 3.0, -5.4], fov: 39 },
  { t: 12.0, pos: [2.2, 5.2, 9.0], look: [6.4, 3.2, -5.0], fov: 38 },
  { t: 13.4, pos: [-6.3, 8.65, 22.0], look: [0.0, 3.15, -3.0], fov: 42 },
  { t: 15.0, pos: [-8.0, 8.25, 24.0], look: [0.0, 3.25, -3.0], fov: 43 },
], { pointerAmount: 0.16, noiseAmount: 0.014 });
RIG.bindPointer();

const lookAt = new THREE.Vector3();

function renderAt(t, idle) {
  RIG.apply(t, idle);

  // A portrait crop pulls back along the view direction; a wide frame can
  // sit inside the basin, a phone needs the whole object in the room.
  if (portrait > 0.01) {
    const back = portrait * (4.4 + 5.4 * smoothstep(9.6, 14.2, t));
    camera.getWorldDirection(lookAt);
    camera.position.addScaledVector(lookAt, -back);
    camera.fov += portrait * 10;
    camera.updateProjectionMatrix();
  }

  if (water) {
    water.material.normalMap.offset.x = t * 0.0035;
    water.material.normalMap.offset.y = t * 0.0012;
  }
  if (dust) {
    dust.rotation.y = idle * 0.004 + t * 0.002;
    dust.position.y = Math.sin(idle * 0.16) * 0.12;
  }
  if (sun) sun.intensity = 3.2 + smoothstep(10.2, 14.2, t) * 0.9;
  if (sky) sky.rotation.y = Math.PI / 2 + t * 0.0015;
  if (monolith) {
    // the marker catches the last light as the frame widens
    monolith.material.emissiveIntensity = 0.3 + smoothstep(9.6, 13.4, t) * 0.5;
  }
  renderer.render(scene, camera);
}

/* ---------------------------------------------------------------- boot */
async function boot() {
  await waitForFonts();
  const env = await loadEnvironment(renderer, '../assets/hdri/dawn_1k.hdr', 0.6);
  scene.environment = env;
  scene.environmentIntensity = 0.58;

  const rock = await loadPBR(texLoader, '../assets/tex/rock', {
    repeat: [1.5, 2.15],
    anisotropy: 8,
  });

  addLights();
  addSky();
  addTerrain(rock);
  buildSkirt();
  addWater();
  addDust();

  if (loader) loader.dataset.done = 'true';

  const film = initFilm({
    duration: 15,
    renderAt,
    chapters: [
      { t: 0, label: 'I. The cut edge' },
      { t: 2.8, label: 'II. Over the ridge' },
      { t: 5.8, label: 'III. The river' },
      { t: 9.0, label: 'IV. The survey' },
      { t: 12.2, label: 'V. The whole ground' },
    ],
  });

  window.__cinema.scene = scene;
  window.__cinema.camera = camera;
  window.__cinema.route = routeCurve;
  window.__cinema.heightAt = heightAt;
  window.__cinema.film = film;
}

boot().catch((err) => {
  console.error(err);
  if (loader) loader.dataset.done = 'true';
  root.dataset.settled = 'true';
  document.documentElement.style.setProperty('--failed', '1');
});
