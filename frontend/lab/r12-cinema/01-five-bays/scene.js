import * as THREE from 'three';
import {
  createRenderer, loadEnvironment, loadPBR, waitForFonts, initFilm, CameraRig,
  canvasTexture, makeCanvas, loadTexture, clamp01, smoothstep, lerp, easeInOutCubic,
  easeOutCubic, easeOutBack, paperGrain, drawFibers, wrapLines,
} from '../shared/cinema.js';

const DURATION = 14;
const W = 5.2;
const H = 10.4;
const GAP = 0.7;
const CENTERS = [-2, -1, 0, 1, 2].map((i) => i * (W + GAP));

const SECTIONS = [
  {
    tab: 'BORROWER',
    kicker: 'SECTION 01 / PARTIES',
    display: ['BORROWER'],
    tone: '#d9cfb9',
    lines: [
      ['APPLICANT', 'Maya K. Lin'],
      ['STRUCTURE', 'Two parties on title'],
      ['CONSENT', 'On file · synthetic'],
      ['RELEASE', 'None held'],
    ],
    note: 'The people behind the record are named before the record moves.',
  },
  {
    tab: 'PROPERTY',
    kicker: 'SECTION 02 / COLLATERAL',
    display: ['PROPERTY'],
    tone: '#d9cfb9',
    lines: [
      ['REFERENCE', 'SYN-PROP-0495'],
      ['ADDRESS', 'None held'],
      ['TITLE', 'Subject to review'],
      ['EVIDENCE', 'Pending counterparty'],
    ],
    note: 'No real address exists in this demonstration. The reference is the only location.',
  },
  {
    tab: 'UNDERWRITING',
    kicker: 'SECTION 03 / REVIEW',
    display: ['UNDERWRITING', 'REVIEW'],
    tone: '#c9a361',
    lines: [
      ['FLAG', 'REVIEW REQUIRED'],
      ['DTI', '40.00% → 43.43%'],
      ['THRESHOLD', '43% · demo only'],
      ['DECISION', 'Not approval or eligibility'],
    ],
    note: 'A review flag is a question, not a verdict.',
  },
  {
    tab: 'COMPLIANCE',
    kicker: 'SECTION 04 / CURE',
    display: ['COMPLIANCE'],
    tone: '#c9a361',
    lines: [
      ['BOX A', '$495.00 breach'],
      ['BUCKET', '+ $120.00 excess'],
      ['CURE HELD', '$615.00'],
      ['APR', '7.1163% → 7.1288%'],
      ['FINANCE CHARGE', '$495.00 · separate'],
    ],
    note: 'The breach and the excess are never netted against one another.',
  },
  {
    tab: 'CLOSING',
    kicker: 'SECTION 05 / AUTHORIZATION',
    display: ['CLOSING'],
    tone: '#d9cfb9',
    lines: [
      ['ROUTE', 'LE v1 → CD v2'],
      ['V2', 'HELD'],
      ['V3', 'REVIEW_READY'],
      ['HANDOFF', 'READY_FOR_EXTERNAL_REVIEW'],
      ['APPROVAL', 'Awaiting a human'],
    ],
    note: 'The package is ready to be reviewed. It is not released.',
  },
];

/* ---------------------------------------------------------------- canvases */
function drawStamp(ctx, text, x, y, w, h, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, h * 0.045);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20);
  ctx.fillStyle = color;
  ctx.font = `600 ${h * 0.46}px "Cormorant Garamond", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 2);
  ctx.restore();
}

function drawArrow(ctx, x1, x2, y, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2 - 10, y - 6);
  ctx.lineTo(x2, y);
  ctx.lineTo(x2 - 10, y + 6);
  ctx.stroke();
}

function makeCoverLabel() {
  const c = makeCanvas(1024, 900);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d7cbb5';
  ctx.fillRect(0, 0, 1024, 900);
  paperGrain(ctx, 1024, 900, 0.1, 12);
  drawFibers(ctx, 1024, 900, { count: 1100, color: 'rgba(70,52,32,.12)', seed: 3 });

  const vg = ctx.createLinearGradient(0, 0, 0, 900);
  vg.addColorStop(0, 'rgba(255,255,255,.16)');
  vg.addColorStop(0.55, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(54,34,18,.18)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 1024, 900);

  ctx.strokeStyle = 'rgba(42,30,18,.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, 916, 792);
  ctx.lineWidth = 1;
  ctx.strokeRect(66, 66, 892, 768);

  ctx.fillStyle = '#2c2117';
  ctx.font = '400 23px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.18em'; } catch { /* ignore */ }
  ctx.fillText('VERDICT / CLOSING PACKAGE', 96, 142);
  ctx.fillText('SPECIMEN M-495', 766, 142);

  ctx.strokeStyle = 'rgba(42,30,18,.45)';
  ctx.beginPath(); ctx.moveTo(96, 172); ctx.lineTo(928, 172); ctx.stroke();

  ctx.fillStyle = '#21180f';
  ctx.font = '500 92px "Cormorant Garamond", serif';
  try { ctx.letterSpacing = '0.01em'; } catch { /* ignore */ }
  ctx.fillText('CLOSING', 96, 300);
  ctx.fillText('PACKAGE', 96, 392);

  ctx.fillStyle = '#4a3a29';
  ctx.font = '400 30px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.06em'; } catch { /* ignore */ }
  ctx.fillText('loan-demo-001', 100, 462);
  ctx.fillText('synthetic record · no real party', 100, 508);

  ctx.strokeStyle = 'rgba(42,30,18,.35)';
  ctx.beginPath(); ctx.moveTo(96, 560); ctx.lineTo(928, 560); ctx.stroke();

  const rows = [
    ['FIVE SECTIONS', 'Borrower · Property · Underwriting · Compliance · Closing'],
    ['CURRENT STATE', 'Held · awaiting human authorization'],
    ['RULE', 'Approver is not the proposer'],
  ];
  ctx.font = '400 20px "IBM Plex Mono", monospace';
  rows.forEach((row, i) => {
    const y = 612 + i * 58;
    ctx.fillStyle = 'rgba(54,40,24,.62)';
    ctx.fillText(row[0], 100, y);
    ctx.fillStyle = '#2e2317';
    ctx.font = '400 22px "IBM Plex Mono", monospace';
    ctx.fillText(row[1], 300, y);
    ctx.font = '400 20px "IBM Plex Mono", monospace';
  });

  drawStamp(ctx, 'HELD', 790, 742, 250, 104, -0.055, 'rgba(150,38,42,.82)');

  ctx.fillStyle = 'rgba(54,40,24,.42)';
  ctx.font = '400 17px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.2em'; } catch { /* ignore */ }
  ctx.fillText('SYNTHETIC DATA ONLY · NO RELEASE CONTROL', 100, 812);

  return canvasTexture(c, { srgb: true, anisotropy: 8 });
}

function makeUndersideInscription() {
  const c = makeCanvas(2048, 1024);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 2048, 1024);
  ctx.strokeStyle = 'rgba(190,152,90,.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(120, 120, 1808, 784);
  ctx.strokeRect(136, 136, 1776, 752);
  ctx.fillStyle = 'rgba(199,163,104,.78)';
  ctx.textAlign = 'center';
  ctx.font = '500 96px "Cormorant Garamond", serif';
  ctx.fillText('NO RELEASE WITHOUT A HUMAN HAND', 1024, 438);
  ctx.font = '400 25px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.3em'; } catch { /* ignore */ }
  ctx.fillStyle = 'rgba(199,163,104,.6)';
  ctx.fillText('CLOSING COORDINATION · SPECIMEN M-495', 1024, 510);
  ctx.letterSpacing = '0em';
  ctx.strokeStyle = 'rgba(199,163,104,.35)';
  ctx.beginPath(); ctx.moveTo(700, 558); ctx.lineTo(1348, 558); ctx.stroke();
  return canvasTexture(c, { srgb: true });
}

function makePageTexture(section, index) {
  const w = 1024;
  const h = 2048;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#0d1726');
  base.addColorStop(0.48, '#0a1320');
  base.addColorStop(1, '#07101b');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  paperGrain(ctx, w, h, 0.045, index + 4);
  drawFibers(ctx, w, h, { count: 1300, color: 'rgba(197,185,160,.055)', seed: index + 10 });

  const glow = ctx.createRadialGradient(w * 0.22, h * 0.12, 10, w * 0.22, h * 0.12, w * 0.8);
  glow.addColorStop(0, 'rgba(150,113,61,.12)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(199,163,104,.34)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(50, 50, w - 100, h - 100);
  ctx.strokeStyle = 'rgba(199,163,104,.13)';
  ctx.strokeRect(62, 62, w - 124, h - 124);

  ctx.fillStyle = 'rgba(6,10,17,.42)';
  ctx.fillRect(50, 50, w - 100, 110);
  ctx.fillStyle = 'rgba(208,174,114,.8)';
  ctx.font = '400 23px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.2em'; } catch { /* ignore */ }
  ctx.fillText(section.kicker, 92, 114);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(226,216,194,.4)';
  ctx.fillText(`M-495 / 0${index + 1}`, w - 92, 114);
  ctx.textAlign = 'left';
  try { ctx.letterSpacing = '0.01em'; } catch { /* ignore */ }

  ctx.fillStyle = section.tone;
  ctx.font = '500 128px "Cormorant Garamond", serif';
  section.display.forEach((line, i) => {
    ctx.fillText(line, 88, 320 + i * 130);
  });
  const titleBottom = 320 + (section.display.length - 1) * 130;

  ctx.strokeStyle = 'rgba(199,163,104,.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(92, titleBottom + 48);
  ctx.lineTo(w - 92, titleBottom + 48);
  ctx.stroke();

  let y = titleBottom + 132;
  ctx.font = '400 24px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.13em'; } catch { /* ignore */ }
  section.lines.forEach(([label, value], i) => {
    const rowY = y + i * 92;
    ctx.fillStyle = 'rgba(201,163,97,.78)';
    ctx.font = '400 21px "IBM Plex Mono", monospace';
    ctx.fillText(label, 94, rowY);
    ctx.fillStyle = 'rgba(235,226,208,.92)';
    ctx.font = i === 0 ? '500 31px "IBM Plex Mono", monospace' : '400 29px "IBM Plex Mono", monospace';
    ctx.fillText(value, 94, rowY + 34);
  });

  const noteY = y + section.lines.length * 92 + 40;
  ctx.strokeStyle = 'rgba(199,163,104,.2)';
  ctx.beginPath(); ctx.moveTo(94, noteY); ctx.lineTo(w - 94, noteY); ctx.stroke();
  ctx.fillStyle = 'rgba(222,212,190,.56)';
  ctx.font = 'italic 500 36px "Cormorant Garamond", serif';
  try { ctx.letterSpacing = '0em'; } catch { /* ignore */ }
  wrapLines(ctx, section.note, 690).slice(0, 4).forEach((line, i) => {
    ctx.fillText(line, 94, noteY + 66 + i * 44);
  });

  if (index === 2) {
    ctx.fillStyle = 'rgba(201,163,97,.1)';
    ctx.font = '500 300px "Cormorant Garamond", serif';
    ctx.fillText('!', 760, 620);
  }

  if (index === 4) {
    drawStamp(ctx, 'HELD', 720, 1490, 340, 144, -0.07, 'rgba(190,54,58,.86)');
  }

  // The fore-edge marks: a thin brass line and small registration ticks.
  ctx.fillStyle = 'rgba(199,163,104,.28)';
  ctx.fillRect(50, h - 150, w - 100, 2);
  for (let i = 0; i < 7; i += 1) {
    ctx.fillRect(78 + i * 14, h - 160, 2, 22);
  }

  return canvasTexture(c, { srgb: true, anisotropy: 8 });
}

function makeTabTexture(label) {
  const c = makeCanvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = '#1b140b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '500 31px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.13em'; } catch { /* ignore */ }
  ctx.fillText(label, 256, 68);
  return canvasTexture(c, { srgb: true });
}

function makeRouteTexture() {
  const c = makeCanvas(1024, 320);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 1024, 320);
  ctx.fillStyle = 'rgba(6,10,17,.55)';
  ctx.fillRect(0, 0, 1024, 320);
  ctx.strokeStyle = 'rgba(199,163,104,.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(1, 1, 1022, 318);

  ctx.fillStyle = 'rgba(201,163,97,.86)';
  ctx.font = '400 22px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.18em'; } catch { /* ignore */ }
  ctx.fillText('CLOSING · WORKFLOW ROUTE', 44, 56);

  const y = 164;
  const stops = [
    { x: 90, label: 'LE v1', color: 'rgba(221,211,190,.84)' },
    { x: 306, label: 'CD v2', color: 'rgba(221,211,190,.84)' },
    { x: 528, label: 'HELD', color: 'rgba(202,75,74,.95)', ring: true },
    { x: 758, label: 'REVIEW_READY', color: 'rgba(221,211,190,.84)' },
    { x: 958, label: 'HANDOFF', color: 'rgba(201,163,97,.9)' },
  ];
  ctx.strokeStyle = 'rgba(201,163,97,.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(70, y); ctx.lineTo(966, y); ctx.stroke();
  drawArrow(ctx, 900, 966, y, 'rgba(201,163,97,.7)');

  stops.forEach((s) => {
    ctx.fillStyle = '#0a1320';
    ctx.beginPath(); ctx.arc(s.x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = s.ring ? 'rgba(202,75,74,1)' : 'rgba(201,163,97,.9)';
    ctx.lineWidth = s.ring ? 3 : 1.6;
    ctx.beginPath(); ctx.arc(s.x, y, s.ring ? 14 : 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = s.color;
    ctx.font = '400 19px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    try { ctx.letterSpacing = '0.08em'; } catch { /* ignore */ }
    ctx.fillText(s.label, s.x, y + 58);
  });
  ctx.fillStyle = 'rgba(221,211,190,.45)';
  ctx.font = '400 18px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.11em'; } catch { /* ignore */ }
  ctx.fillText('PENDING PROPOSAL · APPROVER ≠ PROPOSER', 44, 280);
  return canvasTexture(c, { srgb: true });
}

function makeBackdrop() {
  const c = makeCanvas(1024, 512);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#03050a');
  g.addColorStop(0.52, '#070c15');
  g.addColorStop(0.84, '#0e1017');
  g.addColorStop(1, '#05070c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  const halo = ctx.createRadialGradient(512, 300, 10, 512, 300, 360);
  halo.addColorStop(0, 'rgba(122,91,48,.16)');
  halo.addColorStop(1, 'rgba(122,91,48,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 1024, 512);
  return canvasTexture(c, { srgb: true });
}

function makeArchGeometry(width, height, radius, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(-width / 2, height - radius);
  shape.absarc(0, height - radius, width / 2, Math.PI, 0, true);
  shape.lineTo(width / 2, 0);
  shape.closePath();
  const hole = new THREE.Path();
  const r = radius - depth;
  const hw = width / 2 - depth;
  hole.moveTo(-hw, depth);
  hole.lineTo(-hw, height - radius);
  hole.absarc(0, height - radius, r, Math.PI, 0, true);
  hole.lineTo(hw, depth);
  hole.closePath();
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
}

function makeNicheGlow() {
  const c = makeCanvas(256, 1024);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0, 'rgba(207,154,86,0)');
  g.addColorStop(0.36, 'rgba(207,154,86,.22)');
  g.addColorStop(0.8, 'rgba(207,154,86,.34)');
  g.addColorStop(1, 'rgba(207,154,86,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 1024);
  const side = ctx.createLinearGradient(0, 0, 256, 0);
  side.addColorStop(0, 'rgba(3,4,7,.8)');
  side.addColorStop(0.35, 'rgba(3,4,7,0)');
  side.addColorStop(0.65, 'rgba(3,4,7,0)');
  side.addColorStop(1, 'rgba(3,4,7,.8)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, 256, 1024);
  return canvasTexture(c, { srgb: true });
}

/* ------------------------------------------------------------------- scene */
async function boot() {
  const canvas = document.getElementById('scene');
  const loaderEl = document.getElementById('loader');
  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch (error) {
    console.error('[five-bays] WebGL unavailable', error);
    document.body.classList.add('no-webgl');
    document.documentElement.dataset.settled = 'true';
    loaderEl?.remove();
    return;
  }

  await waitForFonts();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060a);
  scene.fog = new THREE.FogExp2(0x05060a, 0.0165);
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(3.6, 1.05, 13.2);

  const texLoader = new THREE.TextureLoader();
  const [leather, marble, env] = await Promise.all([
    loadPBR(texLoader, '../assets/tex/leather', { repeat: [7, 4], anisotropy: 8 }).catch(() => null),
    loadPBR(texLoader, '../assets/tex/marble', { repeat: [5, 5], anisotropy: 8 }).catch(() => null),
    loadEnvironment(renderer, '../assets/hdri/empty_warehouse_01.hdr').catch(() => null),
  ]);
  if (env) {
    scene.environment = env;
    scene.environmentIntensity = 0.34;
  }

  /* materials */
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x6b4434,
    map: leather?.map || null,
    normalMap: leather?.normalMap || null,
    roughnessMap: leather?.roughnessMap || null,
    roughness: 0.62,
    metalness: 0.02,
    normalScale: new THREE.Vector2(0.65, 0.65),
    envMapIntensity: 0.55,
  });
  const leatherDark = leatherMat.clone();
  leatherDark.color.set(0x2b1a14);
  leatherDark.roughness = 0.78;

  const brass = new THREE.MeshStandardMaterial({
    color: 0xb38b4c,
    metalness: 1,
    roughness: 0.32,
    envMapIntensity: 1.15,
  });
  const brassDark = brass.clone();
  brassDark.color.set(0x6e522d);
  brassDark.roughness = 0.46;

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x05080e,
    map: marble?.map || null,
    normalMap: marble?.normalMap || null,
    roughnessMap: marble?.roughnessMap || null,
    roughness: 0.34,
    metalness: 0.42,
    envMapIntensity: 0.5,
  });

  /* floor */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  /* distant backdrop + architectural slots */
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 42),
    new THREE.MeshBasicMaterial({ map: makeBackdrop(), fog: true, depthWrite: false }),
  );
  backdrop.position.set(0, 15, -26);
  scene.add(backdrop);

  const architecture = new THREE.Group();
  architecture.visible = false;
  scene.add(architecture);

  for (const x of [-19, -9.5, 9.5, 19]) {
    const slot = new THREE.Mesh(
      new THREE.PlaneGeometry(0.07, 12),
      new THREE.MeshBasicMaterial({ color: 0xc59a5e, transparent: true, opacity: 0.18, fog: true }),
    );
    slot.position.set(x, 5.4, -18);
    architecture.add(slot);
  }

  /* the apse: five stone bays behind the five paper bays */
  const stone = new THREE.MeshStandardMaterial({
    color: 0x20242a,
    roughness: 0.76,
    metalness: 0.06,
    envMapIntensity: 0.5,
  });
  const nicheGlow = makeNicheGlow();
  const archGeo = makeArchGeometry(6.35, 13.1, 3.175, 0.34);
  const jambGeo = new THREE.BoxGeometry(0.36, 11.8, 0.55);
  const lintelGeo = new THREE.BoxGeometry(W + 1.3, 0.42, 0.7);
  CENTERS.forEach((x, i) => {
    const arch = new THREE.Mesh(archGeo, stone);
    arch.position.set(x, 0, -1.65);
    arch.castShadow = true;
    arch.receiveShadow = true;
    architecture.add(arch);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 12.2),
      new THREE.MeshBasicMaterial({
        map: nicheGlow,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    glow.position.set(x, 6.1, -2.2 - i * 0.01);
    architecture.add(glow);

    const uplight = new THREE.PointLight(0xffc38c, 24, 11, 2);
    uplight.position.set(x, 0.5, -0.6);
    architecture.add(uplight);

    // The leaves are set into the stone, not parked on a rail: two jambs and
    // a lintel make each bay a piece of architecture.
    for (const sx of [-1, 1]) {
      const jamb = new THREE.Mesh(jambGeo, stone);
      jamb.position.set(x + sx * (W / 2 + 0.28), 5.9, 3.04);
      jamb.castShadow = true;
      jamb.receiveShadow = true;
      architecture.add(jamb);
    }
    const lintel = new THREE.Mesh(lintelGeo, stone);
    lintel.position.set(x, H + 0.9, 3.04);
    lintel.castShadow = true;
    architecture.add(lintel);
  });

  for (const x of [-15.4, -9.5, -3.7, 2.1, 7.9, 13.7]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.7, 13.1, 0.8), stone);
    pier.position.set(x, 6.55, -1.9);
    pier.castShadow = true;
    pier.receiveShadow = true;
    architecture.add(pier);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.07, 12.9, 0.06), brassDark);
    rib.position.set(x, 6.5, -1.46);
    architecture.add(rib);
  }

  /* a brass route inlaid in the floor, pointing to the held bay */
  const routeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-15.2, 0.02, 7.2),
    new THREE.Vector3(-7.0, 0.02, 5.8),
    new THREE.Vector3(0.0, 0.02, 4.9),
    new THREE.Vector3(7.2, 0.02, 3.1),
    new THREE.Vector3(11.7, 0.02, 1.3),
  ]);
  const floorRoute = new THREE.Mesh(
    new THREE.TubeGeometry(routeCurve, 64, 0.028, 6, false),
    new THREE.MeshStandardMaterial({ color: 0xb68d4d, metalness: 1, roughness: 0.34, emissive: 0x3a260d, emissiveIntensity: 0.4 }),
  );
  scene.add(floorRoute);
  const heldNode = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.46, 48),
    new THREE.MeshBasicMaterial({ color: 0xc23c40, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  heldNode.rotation.x = -Math.PI / 2;
  heldNode.position.set(11.7, 0.025, 1.25);
  scene.add(heldNode);

  /* book base: the opening carrier, which sinks away once the bays stand */
  const bookBase = new THREE.Group();
  scene.add(bookBase);
  const base = new THREE.Mesh(new THREE.BoxGeometry(31.4, 0.18, 16.2), leatherDark);
  base.position.set(0, 0.03, 0.2);
  base.receiveShadow = true;
  bookBase.add(base);

  const spine = new THREE.Mesh(new THREE.BoxGeometry(31.8, 0.24, 0.32), brassDark);
  spine.position.set(0, 0.17, -7.65);
  bookBase.add(spine);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.13, 1.25), brass);
      cap.position.set(sx * 15.1, 0.16, sz * 7.55 + 0.2);
      cap.rotation.y = Math.PI / 4;
      cap.castShadow = true;
      bookBase.add(cap);
    }
  }

  /* the cover, hinged at the rear edge */
  const coverPivot = new THREE.Group();
  coverPivot.position.set(0, 0.3, -7.7);
  scene.add(coverPivot);

  const coverGeo = new THREE.BoxGeometry(31.4, 0.2, 15.5);
  const coverMats = [];
  for (let i = 0; i < 6; i += 1) coverMats.push(i === 2 ? leatherMat : leatherDark);
  const cover = new THREE.Mesh(coverGeo, coverMats);
  cover.position.set(0, 0, 7.75);
  cover.castShadow = true;
  cover.receiveShadow = true;
  coverPivot.add(cover);

  const coverTop = new THREE.Mesh(
    new THREE.PlaneGeometry(5.72, 5.04),
    new THREE.MeshStandardMaterial({ map: makeCoverLabel(), roughness: 0.82, metalness: 0.02 }),
  );
  coverTop.rotation.x = -Math.PI / 2;
  coverTop.position.set(0, 0.115, 9.9);
  coverPivot.add(coverTop);

  const labelFrame = new THREE.Group();
  const frameMat = brassDark;
  const fw = 5.94;
  const fh = 5.26;
  for (const [x, z, w, d] of [
    [0, 9.9 - fh / 2, fw, 0.09],
    [0, 9.9 + fh / 2, fw, 0.09],
    [-fw / 2, 9.9, 0.09, fh],
    [fw / 2, 9.9, 0.09, fh],
  ]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), frameMat);
    bar.position.set(x, 0.12, z);
    labelFrame.add(bar);
  }
  coverPivot.add(labelFrame);

  const underside = new THREE.Mesh(
    new THREE.PlaneGeometry(29.2, 13.6),
    new THREE.MeshStandardMaterial({
      map: makeUndersideInscription(),
      transparent: true,
      roughness: 0.72,
      metalness: 0.1,
      color: 0xffffff,
      depthWrite: false,
    }),
  );
  underside.rotation.x = Math.PI / 2;
  underside.position.set(0, -0.115, 7.75);
  coverPivot.add(underside);

  /* five bays */
  const panels = [];
  const routeTexture = makeRouteTexture();
  const routeMaterial = new THREE.MeshBasicMaterial({
    map: routeTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });

  SECTIONS.forEach((section, index) => {
    const pivot = new THREE.Group();
    pivot.position.set(CENTERS[index], 0.13, 3.4);
    scene.add(pivot);

    const leaf = new THREE.Group();
    pivot.add(leaf);

    const front = new THREE.MeshStandardMaterial({
      map: makePageTexture(section, index),
      roughness: 0.82,
      metalness: 0.03,
      emissive: 0x0a101a,
      emissiveIntensity: 0.55,
      envMapIntensity: 0.45,
    });
    const edge = new THREE.MeshStandardMaterial({ color: 0x1b1510, roughness: 0.7, metalness: 0.2 });
    const gild = new THREE.MeshStandardMaterial({ color: 0xa27c45, roughness: 0.36, metalness: 1 });
    const sideGild = new THREE.MeshStandardMaterial({ color: 0x8a6738, roughness: 0.46, metalness: 0.92 });
    const mats = [sideGild, sideGild, gild, edge, front, edge];
    const pageGeo = new THREE.BoxGeometry(W, H, 0.16, 20, 44, 1);
    const pos = pageGeo.attributes.position;
    for (let v = 0; v < pos.count; v += 1) {
      const x = pos.getX(v);
      const y = pos.getY(v);
      const u = x / W + 0.5;
      const curve = Math.sin(u * Math.PI) * 0.14 + Math.sin((y / H + 0.5) * Math.PI) * 0.26;
      pos.setZ(v, pos.getZ(v) + curve);
    }
    pageGeo.computeVertexNormals();
    const page = new THREE.Mesh(pageGeo, mats);
    page.position.y = H / 2 + (index % 2) * 0.1;
    page.castShadow = true;
    page.receiveShadow = true;
    leaf.add(page);

    for (let s = 1; s <= 4; s += 1) {
      const layer = new THREE.Mesh(
        new THREE.BoxGeometry(W - 0.035, H - 0.03, 0.014),
        new THREE.MeshStandardMaterial({ color: s % 2 ? 0xbba989 : 0x8f8068, roughness: 0.88 }),
      );
      layer.position.set(0, H / 2 + (index % 2) * 0.1, -0.075 - s * 0.026);
      layer.castShadow = false;
      leaf.add(layer);
    }

    const foot = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.16, 0.34), brassDark);
    foot.position.set(0, 0.24, 0.02);
    foot.castShadow = true;
    leaf.add(foot);

    const tabPaper = new THREE.MeshStandardMaterial({ color: 0xe1d4bb, roughness: 0.86, metalness: 0.01 });
    const tabPlate = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.62, 0.07), tabPaper);
    tabPlate.position.set(0, H + 0.2, 0.02);
    tabPlate.castShadow = true;
    leaf.add(tabPlate);
    const tabBar = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.055, 0.08), brassDark);
    tabBar.position.set(0, H - 0.12, 0.02);
    leaf.add(tabBar);

    const tabText = new THREE.Mesh(
      new THREE.PlaneGeometry(2.28, 0.46),
      new THREE.MeshStandardMaterial({
        map: makeTabTexture(section.tab),
        transparent: true,
        roughness: 0.4,
        metalness: 0.25,
      }),
    );
    tabText.position.set(0, H + 0.2, 0.058);
    leaf.add(tabText);

    for (const rx of [-1, 1]) {
      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), brassDark);
      rivet.rotation.x = Math.PI / 2;
      rivet.position.set(rx * 1.13, H + 0.2, 0.068);
      leaf.add(rivet);
    }

    if (index === 3) {
      const crackle = new THREE.PointLight(0xffb072, 8, 7, 2);
      crackle.position.set(1.6, 5.8, 0.8);
      leaf.add(crackle);
    }

    panels.push({ pivot, leaf, index, section, start: 3.42 + index * 0.34 });
  });

  const routePlane = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.41), routeMaterial);
  routePlane.position.set(CENTERS[4], 3.15, 0.19);
  panels[4].leaf.add(routePlane);

  const sealGlow = new THREE.PointLight(0xff4a4b, 0, 5, 2);
  sealGlow.position.set(CENTERS[4] + 1.0, 3.2, 3.2);
  scene.add(sealGlow);

  /* dust */
  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 1100;
  const dustPos = new Float32Array(dustCount * 3);
  let seed = 99;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < dustCount; i += 1) {
    dustPos[i * 3] = (rnd() - 0.5) * 38;
    dustPos[i * 3 + 1] = rnd() * 17 + 0.2;
    dustPos[i * 3 + 2] = (rnd() - 0.5) * 24 + 4;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xf1d4a3,
    size: 0.032,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  }));
  scene.add(dust);

  /* lights */
  const hemi = new THREE.HemisphereLight(0x7895b8, 0x120b07, 0.35);
  scene.add(hemi);

  const coolFill = new THREE.PointLight(0x8fb2d8, 18, 34, 2);
  coolFill.position.set(-3, 10, 19);
  scene.add(coolFill);

  const key = new THREE.SpotLight(0xffd8b3, 700, 70, 0.64, 0.86, 2);
  key.position.set(-14, 10, 12);
  key.target.position.set(0, 5.2, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 55;
  key.shadow.bias = -0.0004;
  scene.add(key);
  scene.add(key.target);

  const archWash = new THREE.SpotLight(0xffd6ad, 900, 80, 0.7, 0.95, 2);
  archWash.position.set(0, 12, 14);
  archWash.target.position.set(0, 7.2, -1.6);
  scene.add(archWash);
  scene.add(archWash.target);

  const rim = new THREE.SpotLight(0x9cbfe6, 1500, 70, 0.5, 0.85, 2);
  rim.position.set(16, 13, -8);
  rim.target.position.set(0, 6, 0);
  scene.add(rim);
  scene.add(rim.target);

  const raking = new THREE.SpotLight(0xffa968, 600, 50, 0.42, 0.92, 2);
  raking.position.set(15, 2.4, 13);
  raking.target.position.set(-2, 1.4, 2);
  scene.add(raking);
  scene.add(raking.target);

  const topPool = new THREE.SpotLight(0xffe3bd, 500, 45, 0.34, 0.9, 2);
  topPool.position.set(2, 20, 6);
  topPool.target.position.set(0, 4.5, 0);
  scene.add(topPool);
  scene.add(topPool.target);

  const underGlow = new THREE.PointLight(0xff9b4b, 0, 22, 2);
  underGlow.position.set(0, 1.0, 3.5);
  scene.add(underGlow);

  const redLight = new THREE.PointLight(0xff323d, 0, 16, 2);
  redLight.position.set(CENTERS[4] + 1.0, 3.2, 3.0);
  scene.add(redLight);

  /* camera choreography */
  const rig = new CameraRig(camera, [
    { t: 0.0, pos: [0.3, 5.0, 8.6], look: [0.0, 0.3, 2.2], fov: 38 },
    { t: 1.9, pos: [0.4, 5.2, 8.2], look: [0.0, 0.45, 2.0], fov: 38 },
    { t: 2.8, pos: [1.0, 7.4, 13.8], look: [0.0, 3.1, 0.0], fov: 39 },
    { t: 3.9, pos: [0.6, 6.6, 19.5], look: [0.0, 5.1, 0.0], fov: 41 },
    { t: 5.2, pos: [0.2, 5.0, 22.5], look: [0.0, 5.4, 0.0], fov: 42 },
    { t: 6.8, pos: [-3.4, 4.2, 21.5], look: [2.6, 5.8, 0.0], fov: 43 },
    { t: 8.6, pos: [-7.2, 3.2, 14.0], look: [6.0, 5.8, 0.0], fov: 43 },
    { t: 9.8, pos: [7.6, 4.2, 13.6], look: [10.9, 5.1, 0.0], fov: 40 },
    { t: 11.1, pos: [2.0, 4.8, 16.5], look: [9.0, 5.8, 0.0], fov: 43 },
    { t: 12.7, pos: [8.6, 4.4, 28.0], look: [-3.0, 6.4, 0.0], fov: 45 },
    { t: 14.0, pos: [9.2, 4.3, 29.4], look: [-3.4, 6.5, 0.0], fov: 46 },
  ], { pointerAmount: 0.18, noiseAmount: 0.02 });
  rig.bindPointer();

  /* animation */
  function animate(t, idle) {
    const coverProgress = easeInOutCubic(clamp01((t - 1.95) / 1.65));
    coverPivot.rotation.x = -1.97 * coverProgress;
    architecture.visible = t > 2.1;

    panels.forEach(({ leaf, index, start }, i) => {
      const raw = clamp01((t - start) / 1.85);
      const rise = easeOutBack(raw);
      const finalTilt = [-0.24, -0.06, -0.18, 0.015, -0.12][i];
      const angle = lerp(-Math.PI / 2 + 0.025, finalTilt, rise);
      const breathe = smoothstep(12.8, 14, t) * Math.sin(idle * 0.32 + i * 1.3) * 0.0035;
      leaf.rotation.x = angle + breathe;
      leaf.rotation.y = ((CENTERS[i] / 12) * 0.04 + (i - 2) * 0.075) * rise;
      leaf.rotation.z = (i - 2) * 0.007 * rise;
      leaf.visible = t > 2.12;
      leaf.position.x = Math.sin(idle * 0.22 + i) * 0.008;
      leaf.position.y = (i % 2) * 0.11 * rise;
    });

    // route ink and seal heat
    const ink = smoothstep(8.9, 10.3, t);
    routeMaterial.opacity = ink;
    const sink = smoothstep(4.4, 7.0, t);
    bookBase.position.y = -sink * 1.35;
    coverPivot.position.y = 0.3 - sink * 1.35;
    bookBase.visible = sink < 0.99;
    coverPivot.visible = sink < 0.99;

    const heat = smoothstep(8.6, 9.8, t);
    redLight.intensity = heat * (21 + 8 * Math.sin((t - 8.6) * 4));
    sealGlow.intensity = heat * (10 + 4 * Math.sin((t - 8.6) * 4 + 1.2));

    // lighting arc: cold pause, warm reveal, warm record
    const reveal = smoothstep(2.1, 5.4, t);
    const late = smoothstep(9.2, 12.5, t);
    key.intensity = 700 + reveal * 2250 + late * 320;
    rim.intensity = 1450 - reveal * 500 + late * 260;
    raking.intensity = 420 + reveal * 480;
    topPool.intensity = 300 + reveal * 420 + late * 160;
    underGlow.intensity = 16 + reveal * 54 + late * 10;
    renderer.toneMappingExposure = 0.9 + reveal * 0.16 + late * 0.04;
    hemi.intensity = 0.18 + reveal * 0.12;

    dust.rotation.y = idle * 0.004 + t * 0.001;
    dust.position.y = Math.sin(idle * 0.1) * 0.05;

    const aspect = window.innerWidth / window.innerHeight;
    const portrait = clamp01((1.02 - aspect) / 0.62);
    rig.apply(t, idle, { portrait });
    if (portrait > 0.01 && t > 9.6) {
      // A phone cannot hold the whole arcade. Move to the HELD leaf and let the
      // other four recede, so the copy has the dark air on the left.
      const p = portrait * smoothstep(9.6, 12.5, t);
      camera.position.lerp(new THREE.Vector3(8.9, 3.3, 15.8), p);
      camera.lookAt(10.4, 7.05, 0);
      camera.fov = 46 + p * 6;
      camera.updateProjectionMatrix();
    }

    renderer.render(scene, camera);
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  animate(0, 0);
  initFilm({
    duration: DURATION,
    renderAt: animate,
    chapters: [
      { t: 0, label: 'I. The cover' },
      { t: 2.1, label: 'II. The opening' },
      { t: 4.2, label: 'III. Five bays' },
      { t: 7.7, label: 'IV. The hold' },
      { t: 10.4, label: 'V. The record' },
    ],
  });

  requestAnimationFrame(() => {
    loaderEl?.setAttribute('data-done', 'true');
    setTimeout(() => loaderEl?.remove(), 1100);
  });

}

boot().catch((error) => {
  console.error('[five-bays] boot failed', error);
  document.body.classList.add('no-webgl');
  document.documentElement.dataset.settled = 'true';
  document.getElementById('loader')?.remove();
});
