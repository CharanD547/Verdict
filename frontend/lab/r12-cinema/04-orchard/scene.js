import * as THREE from 'three';
import {
  createRenderer, loadEnvironment, loadPBR, canvasTexture, makeCanvas,
  CameraRig, initFilm, clamp01, smoothstep, lerp, easeInOutCubic,
  paperGrain, drawFibers, waitForFonts,
} from '../shared/cinema.js';

/* ================================================================== study IV
   The Hanging Record.

   A dark archive beneath one high skylight. Thirty pages hang from brass wires
   in a corridor, each a distinct record, each moved by the same draft. One page
   has a red stitched margin and a red cord to the beam. It descends out of the
   orchard and becomes the landing composition while the others keep breathing.
   ========================================================================= */

const canvas = document.getElementById('scene');
const root = document.documentElement;
const loader = document.getElementById('loader');
const renderer = createRenderer(canvas);
renderer.toneMappingExposure = 1.06;
renderer.setClearColor(0x07090d, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x090b10, 0.028);

const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 120);

const FLOOR_Y = -2.4;
const BEAM_Y = 9.4;
const PAGE_W = 2.1;
const PAGE_H = 3.0;
let pageSeed = 495;
const grain = () => ((pageSeed = (pageSeed * 1664525 + 1013904223) >>> 0) / 4294967296);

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

const texLoader = new THREE.TextureLoader();

/* ---------------------------------------------------------------- paper */
function makePaperBump() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);
  const img = ctx.getImageData(0, 0, 512, 512);
  const d = img.data;
  let s = 227;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < d.length; i += 4) {
    const n = 128 + (rnd() - 0.5) * 26;
    d[i] = n; d[i + 1] = n; d[i + 2] = n;
  }
  ctx.putImageData(img, 0, 0);
  drawFibers(ctx, 512, 512, { count: 1800, color: 'rgba(255,255,255,0.12)', seed: 9 });
  return c;
}

function makePageAlpha() {
  const c = makeCanvas(512, 720);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 512, 720);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  const jitter = 7;
  let s = 611;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts = [];
  const nx = 26;
  const ny = 34;
  for (let i = 0; i <= nx; i += 1) pts.push([i / nx, 0]);
  for (let i = 0; i <= ny; i += 1) pts.push([1, i / ny]);
  for (let i = nx; i >= 0; i -= 1) pts.push([i / nx, 1]);
  for (let i = ny; i >= 0; i -= 1) pts.push([0, i / ny]);
  for (let i = 0; i < pts.length; i += 1) {
    const [u, v] = pts[i];
    const x = 7 + u * 498 + (rnd() - 0.5) * jitter;
    const y = 7 + v * 706 + (rnd() - 0.5) * jitter;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  // a small clean bite out of the lower edge, like a handled page
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(380, 716, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

const PAGE_FRAGMENTS = [
  ['CLOSING COORDINATION', 'SPECIMEN M-495', 'CASE loan-demo-001'],
  ['BOX A / SOURCE', 'breach 495.00', 'state  HELD'],
  ['BUCKET EXCESS', 'excess 120.00', 'cure 615.00'],
  ['ROUTE OF RECORD', 'LE v1', 'CD v2'],
  ['APPROVAL', 'approver != proposer', 'release  NONE'],
  ['REVIEW READY', 'external read', 'human gate'],
];

function makePageTexture(index) {
  const c = makeCanvas(700, 1000);
  const ctx = c.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 700, 1000);
  base.addColorStop(0, '#f0e7d3');
  base.addColorStop(0.55, '#e6dbc3');
  base.addColorStop(1, '#d8cbb0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 700, 1000);

  // mottling and fibres
  for (let i = 0; i < 90; i += 1) {
    const x = grain() * 700;
    const y = grain() * 1000;
    const r = 20 + grain() * 130;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(140,110,70,${0.012 + grain() * 0.018})`);
    g.addColorStop(1, 'rgba(140,110,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  paperGrain(ctx, 700, 1000, 0.055, index + 5);
  drawFibers(ctx, 700, 1000, { count: 2400, color: 'rgba(100,76,44,0.07)', seed: index * 13 + 3 });

  const frag = PAGE_FRAGMENTS[index % PAGE_FRAGMENTS.length];
  ctx.fillStyle = 'rgba(59,44,27,0.8)';
  ctx.font = '500 22px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.14em'; } catch { /* ignore */ }
  ctx.fillText(frag[0], 56, 108);
  ctx.fillStyle = 'rgba(59,44,27,0.48)';
  ctx.font = '400 15px "IBM Plex Mono", monospace';
  ctx.fillText(frag[1], 56, 140);
  ctx.fillText(frag[2], 56, 164);

  ctx.strokeStyle = 'rgba(76,56,34,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(56, 196);
  ctx.lineTo(644, 196);
  ctx.stroke();

  // faint ruled entries
  ctx.fillStyle = 'rgba(58,44,28,0.34)';
  ctx.font = '400 13px "IBM Plex Mono", monospace';
  const words = [
    'source ....... box_a', 'amount ....... 495.00', 'state ........ held',
    'bucket ....... 120.00', 'cure ......... 615.00', 'route ........ le_v1',
    'cd ........... v2', 'approval ..... human', 'release ...... none',
    'revision ..... 0008', 'checksum ..... 4f9a', 'margin ....... red',
  ];
  for (let i = 0; i < 12; i += 1) {
    const y = 246 + i * 46;
    ctx.fillText(words[(i + index) % words.length], 56, y);
    ctx.strokeStyle = 'rgba(83,61,37,0.12)';
    ctx.beginPath();
    ctx.moveTo(56, y + 13);
    ctx.lineTo(644, y + 13);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(470, 760);
  ctx.rotate(-0.16);
  ctx.strokeStyle = 'rgba(133,43,36,0.68)';
  ctx.lineWidth = 3;
  ctx.strokeRect(-132, -38, 264, 76);
  ctx.fillStyle = 'rgba(133,43,36,0.74)';
  ctx.font = '500 28px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.12em'; } catch { /* ignore */ }
  ctx.textAlign = 'center';
  ctx.fillText(index % 3 === 0 ? 'HELD' : 'M-495', 0, 9);
  ctx.restore();

  // page number and a red margin rule on some pages
  if (index % 2 === 0) {
    ctx.fillStyle = 'rgba(128,40,34,0.42)';
    ctx.fillRect(38, 0, 3, 1000);
  }
  ctx.fillStyle = 'rgba(58,44,28,0.44)';
  ctx.font = '400 14px "IBM Plex Mono", monospace';
  ctx.fillText(String(12 + index * 7).padStart(3, '0'), 612, 948);
  return c;
}

function makeHeroPageTexture() {
  const c = makeCanvas(760, 1080);
  const ctx = c.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 760, 1080);
  base.addColorStop(0, '#f5ecda');
  base.addColorStop(0.52, '#ece1ca');
  base.addColorStop(1, '#dfd0b3');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 760, 1080);
  for (let i = 0; i < 80; i += 1) {
    const x = grain() * 760;
    const y = grain() * 1080;
    const r = 30 + grain() * 160;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(146,112,67,${0.012 + grain() * 0.02})`);
    g.addColorStop(1, 'rgba(146,112,67,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  paperGrain(ctx, 760, 1080, 0.06, 71);
  drawFibers(ctx, 760, 1080, { count: 3200, color: 'rgba(91,67,39,0.075)', seed: 41 });

  ctx.fillStyle = 'rgba(130,42,35,0.82)';
  ctx.fillRect(46, 0, 7, 1080);
  ctx.fillStyle = 'rgba(58,43,26,0.82)';
  ctx.font = '500 24px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.22em'; } catch { /* ignore */ }
  ctx.fillText('CLOSING COORDINATION', 88, 104);
  ctx.fillStyle = 'rgba(58,43,26,0.44)';
  ctx.font = '400 16px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.12em'; } catch { /* ignore */ }
  ctx.fillText('SPECIMEN M-495 · LOAN-DEMO-001', 88, 140);

  ctx.strokeStyle = 'rgba(68,50,30,0.22)';
  ctx.beginPath();
  ctx.moveTo(88, 178);
  ctx.lineTo(676, 178);
  ctx.stroke();

  ctx.fillStyle = 'rgba(44,33,21,0.86)';
  ctx.font = '400 108px "Cormorant Garamond", serif';
  try { ctx.letterSpacing = '0.01em'; } catch { /* ignore */ }
  ctx.fillText('Held', 88, 312);
  ctx.font = 'italic 400 44px "Cormorant Garamond", serif';
  ctx.fillStyle = 'rgba(130,42,35,0.86)';
  ctx.fillText('in the air.', 92, 376);

  ctx.fillStyle = 'rgba(58,43,26,0.78)';
  ctx.font = '500 19px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.12em'; } catch { /* ignore */ }
  ctx.fillText('THE CLOSING RECORD IS COMPLETE ENOUGH TO READ.', 88, 474);
  ctx.fillText('IT IS NOT COMPLETE ENOUGH TO RELEASE.', 88, 506);

  ctx.fillStyle = 'rgba(58,43,26,0.42)';
  ctx.font = '400 15px "IBM Plex Mono", monospace';
  const lines = [
    'route .......... LE v1 → CD v2 → HELD',
    'cure ........... 495.00 + 120.00 = 615.00',
    'approval ....... approver ≠ proposer',
    'release ........ none',
    'external ....... ready on request',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 88, 596 + i * 34));
  ctx.strokeStyle = 'rgba(74,54,32,0.2)';
  ctx.beginPath();
  ctx.moveTo(88, 776);
  ctx.lineTo(676, 776);
  ctx.stroke();

  ctx.save();
  ctx.translate(486, 880);
  ctx.rotate(-0.12);
  ctx.strokeStyle = 'rgba(130,42,35,0.75)';
  ctx.lineWidth = 4;
  ctx.strokeRect(-188, -54, 376, 108);
  ctx.fillStyle = 'rgba(130,42,35,0.8)';
  ctx.font = '500 30px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.18em'; } catch { /* ignore */ }
  ctx.textAlign = 'center';
  ctx.fillText('AWAITING HUMAN', 0, 9);
  ctx.restore();

  ctx.fillStyle = 'rgba(58,43,26,0.4)';
  ctx.font = '400 14px "IBM Plex Mono", monospace';
  ctx.fillText('M-495 / PAGE 001', 88, 1010);
  return c;
}

/* ------------------------------------------------------------- materials */
let pageBump;
let alphaTex;
let pageMaterials = [];
let heroMaterial;

function buildPageMaterials() {
  pageBump = canvasTexture(makePaperBump(), { srgb: false, repeat: [2, 3] });
  alphaTex = canvasTexture(makePageAlpha(), { srgb: false, anisotropy: 4 });
  pageMaterials = PAGE_FRAGMENTS.map((_, i) => new THREE.MeshStandardMaterial({
    map: canvasTexture(makePageTexture(i), { srgb: true, anisotropy: 8 }),
    alphaMap: alphaTex,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0,
    bumpMap: pageBump,
    bumpScale: 0.035,
    color: 0x978c7a,
    envMapIntensity: 0.18,
    emissive: 0x1b140d,
    emissiveIntensity: 0.08,
  }));
  heroMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(makeHeroPageTexture(), { srgb: true, anisotropy: 8 }),
    alphaMap: alphaTex,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0,
    bumpMap: pageBump,
    bumpScale: 0.035,
    color: 0xf4ead6,
    envMapIntensity: 0.35,
    emissive: 0x21160c,
    emissiveIntensity: 0.34,
  });
}

/* --------------------------------------------------------------- scene */
let floor;
let skyLightPlane;
let heroGroup;
let heroMesh;
let heroCord;
let heroSpot;
let dust;
let pages = [];
let shaft;

function addLights() {
  const sky = new THREE.DirectionalLight(0xdfe8ff, 1.95);
  sky.position.set(3, 18, 4);
  sky.castShadow = true;
  sky.shadow.mapSize.set(2048, 2048);
  sky.shadow.camera.left = -18;
  sky.shadow.camera.right = 18;
  sky.shadow.camera.top = 20;
  sky.shadow.camera.bottom = -8;
  sky.shadow.camera.near = 1;
  sky.shadow.camera.far = 50;
  sky.shadow.bias = -0.0007;
  sky.target.position.set(0, 1, -3);
  scene.add(sky, sky.target);

  const warm = new THREE.DirectionalLight(0xffb77c, 1.25);
  warm.position.set(-14, 6, -12);
  scene.add(warm);

  const hemi = new THREE.HemisphereLight(0x2d3a4f, 0x08090b, 0.32);
  scene.add(hemi);

  heroSpot = new THREE.SpotLight(0xffc089, 0, 24, 0.52, 0.75, 1.5);
  heroSpot.position.set(4.2, 5.2, 5.4);
  heroSpot.target.position.set(2.5, 2.4, 0.9);
  scene.add(heroSpot, heroSpot.target);

  const back = new THREE.PointLight(0xffb477, 18, 10, 2);
  back.position.set(2.4, 6.6, 2.6);
  scene.add(back);
}

function addHall(rock) {
  // Floor: dark polished stone. It gives the pages a ground without becoming
  // the subject.
  const marble = rock;
  const floorMat = new THREE.MeshStandardMaterial({
    map: marble.map,
    normalMap: marble.normalMap,
    roughnessMap: marble.roughnessMap,
    color: 0x38332c,
    roughness: 0.46,
    metalness: 0.07,
    envMapIntensity: 0.5,
  });
  const floorGeo = new THREE.PlaneGeometry(58, 58);
  floorGeo.rotateX(-Math.PI / 2);
  floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  scene.add(floor);

  // The pool of skylight on the floor.
  const poolCanvas = makeCanvas(512, 512);
  const pctx = poolCanvas.getContext('2d');
  const pg = pctx.createRadialGradient(256, 256, 10, 256, 256, 256);
  pg.addColorStop(0, 'rgba(205,220,242,0.45)');
  pg.addColorStop(0.35, 'rgba(168,188,220,0.16)');
  pg.addColorStop(1, 'rgba(120,140,174,0)');
  pctx.fillStyle = pg;
  pctx.fillRect(0, 0, 512, 512);
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 18),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(poolCanvas, { srgb: true }),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.7,
    }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, FLOOR_Y + 0.012, -1);
  scene.add(pool);

  // Stone piers hold the room at a monumental scale.
  const pierMat = new THREE.MeshStandardMaterial({
    map: marble.map,
    normalMap: marble.normalMap,
    roughnessMap: marble.roughnessMap,
    color: 0x3e3b35,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  for (const x of [-14, 14]) {
    for (const z of [-12, -4, 4, 12]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, 17, 1.2), pierMat);
      pier.position.set(x, 6.2, z);
      pier.castShadow = true;
      pier.receiveShadow = true;
      scene.add(pier);
    }
  }

  // Dark walls, mostly swallowed by fog.
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x111419, roughness: 0.96 });
  for (const [x, z, w] of [[0, -15, 30], [-16, 0, 34], [16, 0, 34]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 18, 1.2), wallMat);
    wall.position.set(x, 6, z);
    if (x !== 0) wall.rotation.y = Math.PI / 2;
    wall.receiveShadow = true;
    scene.add(wall);
  }

  // Beam grid above the pages.
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x3b3021, metalness: 0.55, roughness: 0.46 });
  for (let i = -2; i <= 2; i += 1) {
    const bx = new THREE.Mesh(new THREE.BoxGeometry(28, 0.28, 0.42), beamMat);
    bx.position.set(0, BEAM_Y, i * 5.2);
    bx.castShadow = true;
    scene.add(bx);
    const bz = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 30), beamMat);
    bz.position.set(i * 5.4, BEAM_Y + 0.2, -1);
    bz.castShadow = true;
    scene.add(bz);
  }

  // Ceiling and skylight. The bright aperture is the one source of weather.
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x0d1015, roughness: 1 });
  for (const [x, z, w, d] of [
    [0, 13.6, 34, 14], [0, -13.6, 34, 14],
    [-12.6, 0, 9, 14], [12.6, 0, 9, 14],
  ]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), ceilMat);
    slab.position.set(x, 13.6, z);
    scene.add(slab);
  }
  const skyCanvas = makeCanvas(1024, 640);
  const sctx = skyCanvas.getContext('2d');
  const sg = sctx.createLinearGradient(0, 0, 0, 640);
  sg.addColorStop(0, '#f3f7ff');
  sg.addColorStop(0.62, '#d7e2f2');
  sg.addColorStop(1, '#aebfd8');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 1024, 640);
  sctx.fillStyle = 'rgba(255,255,255,0.5)';
  sctx.fillRect(0, 0, 1024, 2);
  const skyTex = canvasTexture(skyCanvas, { srgb: true });
  skyLightPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(15.5, 9.6),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.DoubleSide, fog: false }),
  );
  skyLightPlane.rotation.x = -Math.PI / 2;
  skyLightPlane.position.set(0, 13.28, 0);
  scene.add(skyLightPlane);

  // Mullions across the aperture.
  const mullionMat = new THREE.MeshStandardMaterial({ color: 0x202329, roughness: 0.7 });
  for (let i = -3; i <= 3; i += 1) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.25, 9.8), mullionMat);
    m.position.set(i * 2.2, 13.25, 0);
    scene.add(m);
  }
  for (let i = -2; i <= 2; i += 1) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(15.8, 0.25, 0.16), mullionMat);
    m.position.set(0, 13.25, i * 1.9);
    scene.add(m);
  }

  // A soft volume of light. Very low opacity, no hard edges.
  const shaftMat = new THREE.MeshBasicMaterial({
    color: 0xcad8ee,
    transparent: true,
    opacity: 0.028,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  shaft = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 10.8, 15.6, 32, 1, true), shaftMat);
  shaft.position.set(0, 5.5, 0);
  scene.add(shaft);
}

function addPages() {
  const clipMat = new THREE.MeshStandardMaterial({ color: 0x9a7b4a, metalness: 0.9, roughness: 0.32 });
  const clipGeo = new THREE.BoxGeometry(0.34, 0.07, 0.06);
  const wirePositions = [];
  const xs = [-7.1, -5.2, -3.4, 3.4, 5.2, 7.1];
  const rows = [-11.4, -8.1, -4.8, -1.5, 1.9];

  pages = [];
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < xs.length; c += 1) {
      const x = xs[c] + (r % 2 ? 0.35 : -0.25);
      const z = rows[r];
      const top = 4.55 + ((r * 0.73 + c * 0.41) % 2.7);
      if (r === 4 && c > 3) continue;
      // Leave clear air around the hero page's final position. Otherwise a
      // dim page can read as an unintended plinth below it.
      if (Math.abs(z - 1.95) < 2.6 && x > 0.4 && x < 5.6) continue;
      const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, 12, 16);
      geo.translate(0, -PAGE_H / 2, 0);
      const base = new Float32Array(geo.attributes.position.array);
      const mat = pageMaterials[(r * 3 + c) % pageMaterials.length];
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.userData.base = base;
      const group = new THREE.Group();
      group.position.set(x, top, z);
      group.rotation.y = (x < 0 ? 0.45 : -0.45) + ((r + c) % 3 - 1) * 0.07;
      group.userData.phase = r * 1.7 + c * 0.9;
      group.userData.rotY = group.rotation.y;
      group.add(mesh);
      const clip = new THREE.Mesh(clipGeo, clipMat);
      clip.position.y = 0.015;
      group.add(clip);
      scene.add(group);
      pages.push({ group, mesh, geo, base, phase: group.userData.phase, rotY: group.userData.rotY });

      // A hairline brass wire to the beam.
      wirePositions.push(x, BEAM_Y, z, x, top + 0.06, z);
    }
  }

  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePositions, 3));
  const wires = new THREE.LineSegments(
    wireGeo,
    new THREE.LineBasicMaterial({ color: 0xb08b55, transparent: true, opacity: 0.5 }),
  );
  scene.add(wires);
}

function addHero() {
  const geo = new THREE.PlaneGeometry(PAGE_W * 1.04, PAGE_H * 1.04, 12, 16);
  geo.translate(0, (-PAGE_H * 1.04) / 2, 0);
  const mesh = new THREE.Mesh(geo, heroMaterial);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.base = new Float32Array(geo.attributes.position.array);

  heroMesh = mesh;
  heroGroup = new THREE.Group();
  heroGroup.position.set(2.5, 7.15, 1.2);
  heroGroup.rotation.y = 0.55;
  heroGroup.add(mesh);
  const clipMat = new THREE.MeshStandardMaterial({ color: 0x9f7d48, metalness: 0.9, roughness: 0.3 });
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.07), clipMat);
  clip.position.y = 0.02;
  heroGroup.add(clip);

  // Red stitch along the right margin of the record.
  const stitchPts = [];
  for (let i = 0; i <= 10; i += 1) {
    const y = -0.25 - (i / 10) * 2.55;
    stitchPts.push(new THREE.Vector3(1.0, y, 0.018));
  }
  const stitch = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stitchPts), 40, 0.016, 5, false);
  const redMat = new THREE.MeshStandardMaterial({
    color: 0x8c2a22,
    emissive: 0x4a0e09,
    emissiveIntensity: 0.72,
    roughness: 0.6,
  });
  heroGroup.add(new THREE.Mesh(stitch, redMat));

  scene.add(heroGroup);

  // The cord to the beam.
  heroCord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 1, 6),
    redMat,
  );
  scene.add(heroCord);
}

function addDust() {
  const count = 700;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    pos[i * 3] = (grain() - 0.5) * 26;
    pos[i * 3 + 1] = -1.6 + grain() * 14;
    pos[i * 3 + 2] = (grain() - 0.5) * 30;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dust = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0xe4e9f3,
      size: 0.036,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  scene.add(dust);
}

/* --------------------------------------------------------------- camera */
const RIG = new CameraRig(camera, [
  { t: 0.0, pos: [1.2, 1.0, 6.2], look: [2.0, 5.35, 1.2], fov: 33 },
  { t: 2.4, pos: [0.0, 2.0, 8.0], look: [0.0, 4.6, -4.0], fov: 42 },
  { t: 4.8, pos: [-4.6, 2.4, 4.8], look: [0.0, 4.2, -5.0], fov: 45 },
  { t: 7.2, pos: [3.2, 2.1, 3.2], look: [0.0, 4.0, -2.5], fov: 43 },
  { t: 9.4, pos: [1.2, 1.9, 4.8], look: [2.6, 2.8, 0.8], fov: 38 },
  { t: 11.6, pos: [-3.0, 2.2, 8.4], look: [1.6, 2.7, 0.8], fov: 40 },
  { t: 14.0, pos: [-3.4, 2.35, 8.8], look: [1.2, 2.7, 0.6], fov: 41 },
], { pointerAmount: 0.18, noiseAmount: 0.012 });
RIG.bindPointer();

const HERO_START = new THREE.Vector3(2.5, 7.15, 1.2);
const HERO_END = new THREE.Vector3(2.35, 3.68, 1.95);
const lookDir = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const cordStart = new THREE.Vector3(2.5, BEAM_Y, 1.2);

let frameCount = 0;

function deformPage(page, t) {
  const pos = page.geo.attributes.position;
  const base = page.base;
  const phase = page.phase;
  for (let i = 0; i < pos.count; i += 1) {
    const x = base[i * 3];
    const y = base[i * 3 + 1];
    const z = base[i * 3 + 2];
    const fall = Math.pow(clamp01(-y / PAGE_H), 1.4);
    pos.setZ(i, z + Math.sin(t * 1.05 + phase + x * 1.7) * 0.075 * fall + Math.sin(t * 0.63 + phase * 1.7) * 0.035 * fall);
  }
  pos.needsUpdate = true;
  if (frameCount % 2 === 0) page.geo.computeVertexNormals();
}

function renderAt(t, idle) {
  frameCount += 1;
  RIG.apply(t, idle);

  if (portrait > 0.01) {
    const back = portrait * (2.2 + 1.8 * smoothstep(9.0, 13.0, t));
    camera.getWorldDirection(lookDir);
    camera.position.addScaledVector(lookDir, -back);
    camera.fov += portrait * 7;
    camera.updateProjectionMatrix();
    if (t > 10.8) {
      // Aim above the descending page on a phone; it leaves the copy in dark
      // air and brings the record into the lower half of the stage.
      camera.lookAt(1.65, 4.05, 0.9);
    }
  }

  for (const page of pages) {
    page.group.rotation.y = page.rotY + Math.sin(t * 0.33 + page.phase) * 0.045;
    page.group.rotation.z = Math.sin(t * 0.48 + page.phase) * 0.028;
    page.group.rotation.x = Math.sin(t * 0.37 + page.phase * 1.3) * 0.016;
    deformPage(page, t);
  }

  if (heroGroup) {
    const p = smoothstep(7.2, 11.0, t);
    heroGroup.position.lerpVectors(HERO_START, HERO_END, easeInOutCubic(p));
    heroGroup.rotation.y = lerp(0.55, -0.14, p);
    heroGroup.rotation.z = Math.sin(t * 0.7) * 0.018 * (1 - p);
    heroGroup.rotation.x = Math.sin(t * 0.5) * 0.012 * (1 - p);
    const mesh = heroMesh;
    const hp = mesh.geometry.attributes.position;
    const hb = mesh.userData.base;
    for (let i = 0; i < hp.count; i += 1) {
      const x = hb[i * 3];
      const y = hb[i * 3 + 1];
      const fall = Math.pow(clamp01(-y / PAGE_H), 1.5);
      hp.setZ(i, Math.sin(t * 0.9 + x * 1.4 + 0.4) * 0.05 * fall * (1 - p * 0.4));
    }
    hp.needsUpdate = true;
    if (frameCount % 2 === 0) mesh.geometry.computeVertexNormals();

    // Taut red cord from beam to the page's clip.
    const a = cordStart;
    const b = heroGroup.position;
    lookDir.subVectors(b, a);
    const len = lookDir.length();
    heroCord.position.copy(a).addScaledVector(lookDir, 0.5);
    heroCord.scale.y = len;
    heroCord.quaternion.setFromUnitVectors(up, lookDir.normalize());
  }

  if (heroSpot) heroSpot.intensity = smoothstep(6.0, 10.4, t) * 56;
  if (shaft) shaft.material.opacity = 0.022 + Math.sin(idle * 0.1) * 0.004;
  if (dust) {
    dust.rotation.y = idle * 0.003 + t * 0.0015;
    dust.position.y = Math.sin(idle * 0.12) * 0.08;
  }
  if (skyLightPlane) skyLightPlane.material.color.setScalar(0.92 + smoothstep(10, 14, t) * 0.08);
  renderer.render(scene, camera);
}

/* ---------------------------------------------------------------- boot */
async function boot() {
  await waitForFonts();
  const env = await loadEnvironment(renderer, '../assets/hdri/dawn_1k.hdr', 0.45);
  scene.environment = env;
  scene.environmentIntensity = 0.4;
  const marble = await loadPBR(texLoader, '../assets/tex/marble', {
    repeat: [6, 6],
    anisotropy: 8,
  });

  buildPageMaterials();
  addLights();
  addHall(marble);
  addPages();
  addHero();
  addDust();

  if (loader) loader.dataset.done = 'true';

  const film = initFilm({
    duration: 14,
    renderAt,
    chapters: [
      { t: 0, label: 'I. The wire' },
      { t: 2.6, label: 'II. The orchard' },
      { t: 5.2, label: 'III. The draft' },
      { t: 7.6, label: 'IV. The red page' },
      { t: 11.0, label: 'V. Held in the air' },
    ],
  });

  window.__cinema.scene = scene;
  window.__cinema.camera = camera;
  window.__cinema.pages = pages;
  window.__cinema.film = film;
}

boot().catch((err) => {
  console.error(err);
  if (loader) loader.dataset.done = 'true';
  root.dataset.settled = 'true';
});
