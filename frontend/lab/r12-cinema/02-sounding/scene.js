import * as THREE from 'three';
import {
  createRenderer, loadEnvironment, loadPBR, waitForFonts, initFilm, CameraRig,
  canvasTexture, makeCanvas, clamp01, smoothstep, lerp, easeInOutCubic, easeOutCubic,
  paperGrain, drawFibers,
} from '../shared/cinema.js';

const DURATION = 14;
let grainSeed = 73;
const grain = () => ((grainSeed = (grainSeed * 1664525 + 1013904223) >>> 0) / 4294967296);

function paintBell(mode) {
  const w = 4096;
  const h = 2048;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const isBump = mode === 'bump';
  const isEmissive = mode === 'emissive';

  if (isEmissive) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
  } else if (isBump) {
    ctx.fillStyle = '#7d7d7d';
    ctx.fillRect(0, 0, w, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#4c3a25');
    g.addColorStop(0.28, '#6b5232');
    g.addColorStop(0.52, '#5b4429');
    g.addColorStop(0.78, '#3d2c1a');
    g.addColorStop(1, '#251a10');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  if (!isEmissive) {
    let seed = isBump ? 41 : 17;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

    // patina: soft vertical washes and mottling
    for (let i = 0; i < 260; i += 1) {
      const x = rnd() * w;
      const y = rnd() * h;
      const rx = 40 + rnd() * 240;
      const ry = 80 + rnd() * 500;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
      if (isBump) {
        grad.addColorStop(0, `rgba(105,105,105,${0.06 + rnd() * 0.1})`);
        grad.addColorStop(1, 'rgba(125,125,125,0)');
      } else {
        grad.addColorStop(0, `rgba(28,43,36,${0.05 + rnd() * 0.1})`);
        grad.addColorStop(0.55, `rgba(92,73,42,${0.05 + rnd() * 0.07})`);
        grad.addColorStop(1, 'rgba(30,20,12,0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // darkened crown and lip
    const topShade = ctx.createLinearGradient(0, 0, 0, 380);
    topShade.addColorStop(0, isBump ? 'rgba(70,70,70,.7)' : 'rgba(12,9,6,.66)');
    topShade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topShade;
    ctx.fillRect(0, 0, w, 380);
    const lipShade = ctx.createLinearGradient(0, h * 0.72, 0, h);
    lipShade.addColorStop(0, 'rgba(0,0,0,0)');
    lipShade.addColorStop(1, isBump ? 'rgba(65,65,65,.8)' : 'rgba(8,6,4,.72)');
    ctx.fillStyle = lipShade;
    ctx.fillRect(0, h * 0.72, w, h * 0.28);

    // faint hammered marks
    ctx.strokeStyle = isBump ? 'rgba(95,95,95,.18)' : 'rgba(213,185,137,.06)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 700; i += 1) {
      const x = rnd() * w;
      const y = 250 + rnd() * 1450;
      const r = 4 + rnd() * 18;
      ctx.beginPath();
      ctx.arc(x, y, r, 0.15 * Math.PI, 0.75 * Math.PI);
      ctx.stroke();
    }
  }

  const ink = isBump ? '#2b2b2b' : isEmissive ? '#ffb267' : 'rgba(228,208,172,.84)';
  const gold = isBump ? '#353535' : isEmissive ? '#ff9448' : 'rgba(207,168,104,.88)';
  const faint = isBump ? '#555' : isEmissive ? '#1b0f08' : 'rgba(205,183,146,.4)';

  if (!isBump && !isEmissive) {
    ctx.shadowColor = 'rgba(0,0,0,.85)';
    ctx.shadowBlur = 2.5;
    ctx.shadowOffsetX = 1.6;
    ctx.shadowOffsetY = 1.6;
  }

  // engraved rules
  const rules = [300, 610, 760, 1010, 1180, 1540, 1670, 1880];
  rules.forEach((y, i) => {
    ctx.fillStyle = isBump ? 'rgba(50,50,50,.7)' : isEmissive ? '#050302' : 'rgba(207,172,112,.32)';
    ctx.fillRect(120, y, w - 240, i % 3 === 0 ? 4 : 2);
  });

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // A soft shadow behind the dedicatory lines, never a hard waistband.
  if (!isBump && !isEmissive) {
    const frieze = ctx.createLinearGradient(0, 790, 0, 1220);
    frieze.addColorStop(0, 'rgba(15,9,5,0)');
    frieze.addColorStop(0.3, 'rgba(15,9,5,.28)');
    frieze.addColorStop(0.7, 'rgba(15,9,5,.28)');
    frieze.addColorStop(1, 'rgba(15,9,5,0)');
    ctx.fillStyle = frieze;
    ctx.fillRect(0, 790, w, 430);
  }
  ctx.fillStyle = ink;
  ctx.font = '500 132px "Cormorant Garamond", serif';
  try { ctx.letterSpacing = '0.04em'; } catch { /* ignore */ }
  ctx.fillText('NO RELEASE', w / 2, 920);
  ctx.fillText('WITHOUT', w / 2, 1032);
  ctx.font = '500 118px "Cormorant Garamond", serif';
  ctx.fillText('A HUMAN HAND', w / 2, 1144);

  ctx.fillStyle = gold;
  ctx.font = '400 34px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.2em'; } catch { /* ignore */ }
  ctx.fillText('CLOSING COORDINATION · SPECIMEN M-495 · APPROVER ≠ PROPOSER', w / 2, 1192);

  // route band
  ctx.textAlign = 'left';
  ctx.fillStyle = gold;
  ctx.font = '400 30px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.2em'; } catch { /* ignore */ }
  ctx.fillText('WORKFLOW OF RECORD', 520, 1280);

  const routeY = 1360;
  const nodes = [
    { x: 780, label: 'LE v1' },
    { x: 1350, label: 'CD v2' },
    { x: 1920, label: 'HELD', hot: true },
    { x: 2490, label: 'REVIEW_READY' },
    { x: 3060, label: 'HANDOFF' },
  ];
  ctx.strokeStyle = isEmissive ? '#ff9c50' : isBump ? '#454545' : 'rgba(208,166,101,.62)';
  ctx.lineWidth = isBump ? 7 : 4;
  ctx.beginPath();
  ctx.moveTo(690, routeY);
  ctx.lineTo(3150, routeY);
  ctx.stroke();

  nodes.forEach((n) => {
    ctx.beginPath();
    ctx.arc(n.x, routeY, n.hot ? 26 : 17, 0, Math.PI * 2);
    ctx.strokeStyle = n.hot
      ? (isEmissive ? '#ff7f3f' : isBump ? '#333' : 'rgba(196,65,63,.95)')
      : (isEmissive ? '#ffb267' : isBump ? '#444' : 'rgba(208,166,101,.8)');
    ctx.lineWidth = n.hot ? 8 : 5;
    ctx.stroke();
    if (n.hot) {
      ctx.beginPath();
      ctx.arc(n.x, routeY, 12, 0, Math.PI * 2);
      ctx.fillStyle = isEmissive ? '#ff7f3f' : isBump ? '#333' : 'rgba(196,65,63,.9)';
      ctx.fill();
    }
    ctx.fillStyle = n.hot ? (isEmissive ? '#ffb267' : isBump ? '#333' : 'rgba(211,116,104,.95)') : ink;
    ctx.font = '400 28px "IBM Plex Mono", monospace';
    try { ctx.letterSpacing = '0.08em'; } catch { /* ignore */ }
    ctx.textAlign = 'center';
    ctx.fillText(n.label, n.x, routeY + 66);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = faint;
  ctx.font = '400 26px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.12em'; } catch { /* ignore */ }
  ctx.fillText('LE v1', 690, 1450);
  ctx.fillText('CD v2', 690, 1500);
  ctx.fillText('v2 · HELD', 690, 1550);
  ctx.fillText('v3 · REVIEW_READY', 690, 1600);
  ctx.fillText('READY_FOR_EXTERNAL_REVIEW', 690, 1650);
  ctx.fillText('APPROVAL · AWAITING A HUMAN', 690, 1700);

  // repeated clause texture, lower shoulder
  ctx.font = '400 22px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.1em'; } catch { /* ignore */ }
  for (let i = 0; i < 4; i += 1) {
    ctx.fillStyle = faint;
    ctx.fillText('APPROVER ≠ PROPOSER · INTENT HASH 8A18A8FD7BBB…49CAA8AF · EXPIRES 2026-12-03T18:00:00Z', 520, 1600 + i * 46);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = ink;
  ctx.font = '500 56px "Cormorant Garamond", serif';
  try { ctx.letterSpacing = '0.12em'; } catch { /* ignore */ }
  ctx.fillText('SPECIMEN M-495', w / 2, 1810);

  // the red HELD mark, placed on the side of the bell
  if (!isBump) {
    const markColor = isEmissive ? '#1a0804' : 'rgba(84,22,24,.88)';
    ctx.save();
    ctx.translate(3370, 1520);
    ctx.rotate(-0.045);
    ctx.strokeStyle = markColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(-190, -70, 380, 140);
    ctx.lineWidth = 2;
    ctx.strokeRect(-178, -58, 356, 116);
    ctx.fillStyle = markColor;
    ctx.font = '600 78px "Cormorant Garamond", serif';
    try { ctx.letterSpacing = '0.12em'; } catch { /* ignore */ }
    ctx.textAlign = 'center';
    ctx.fillText('HELD', 0, 28);
    ctx.restore();
  }

  // gates / fillets around bands
  ctx.fillStyle = isBump ? '#555' : isEmissive ? '#030201' : 'rgba(196,161,101,.18)';
  ctx.fillRect(0, 262, w, 10);
  ctx.fillRect(0, 1900, w, 10);

  const tex = canvasTexture(c, { srgb: !isBump && !isEmissive, anisotropy: 8, repeat: [1, 1] });
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

function makeRouteGlow() {
  const c = makeCanvas(2048, 1024);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 2048, 1024);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb267';
  ctx.font = '400 43px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.12em'; } catch { /* ignore */ }
  const y = 600;
  const nodes = [
    { x: 260, label: 'LE v1' },
    { x: 620, label: 'CD v2' },
    { x: 980, label: 'HELD', hot: true },
    { x: 1360, label: 'REVIEW_READY' },
    { x: 1750, label: 'HANDOFF' },
  ];
  ctx.strokeStyle = '#ff9f55';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(190, y); ctx.lineTo(1820, y); ctx.stroke();
  nodes.forEach((n) => {
    ctx.strokeStyle = '#ff9f55';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(n.x, y, n.hot ? 20 : 12, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = n.hot ? '#ffd0a8' : '#ffb267';
    ctx.fillText(n.label, n.x, y + 66);
  });
  ctx.fillStyle = '#ffb267';
  ctx.font = '500 72px "Cormorant Garamond", serif';
  ctx.fillText('HELD', 1650, 250);
  const tex = canvasTexture(c, { srgb: true });
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

function makeOculus() {
  const c = makeCanvas(1024, 1024);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(512, 470, 20, 512, 512, 512);
  g.addColorStop(0, '#d8c8ab');
  g.addColorStop(0.22, '#c4b194');
  g.addColorStop(0.46, '#9d8b72');
  g.addColorStop(0.7, '#665a49');
  g.addColorStop(0.88, '#2c2a26');
  g.addColorStop(1, '#0a0b0c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1024);
  // a distant, striated haze rather than a planet
  for (let i = 0; i < 26; i += 1) {
    ctx.fillStyle = `rgba(255,244,225,${0.018 + (i % 4) * 0.01})`;
    ctx.fillRect(0, 340 + i * 13, 1024, 3 + (i % 3));
  }
  // iron glazing bars crossing the aperture
  ctx.fillStyle = 'rgba(14,12,9,.9)';
  ctx.fillRect(498, 0, 28, 1024);
  ctx.fillRect(0, 494, 1024, 26);
  ctx.fillRect(260, 0, 8, 1024);
  ctx.fillRect(760, 0, 8, 1024);
  ctx.fillRect(0, 250, 1024, 8);
  ctx.fillRect(0, 760, 1024, 8);
  return canvasTexture(c, { srgb: true });
}

function makeTag() {
  const c = makeCanvas(512, 720);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#dbcfb7';
  ctx.fillRect(0, 0, 512, 720);
  paperGrain(ctx, 512, 720, 0.09, 29);
  drawFibers(ctx, 512, 720, { count: 500, color: 'rgba(70,52,32,.12)', seed: 5 });
  ctx.strokeStyle = 'rgba(52,38,23,.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 456, 664);
  ctx.fillStyle = '#2b2117';
  ctx.font = '400 19px "IBM Plex Mono", monospace';
  try { ctx.letterSpacing = '0.16em'; } catch { /* ignore */ }
  ctx.fillText('CLOSING COORDINATION', 48, 92);
  ctx.fillText('SPECIMEN M-495', 48, 122);
  ctx.strokeStyle = 'rgba(52,38,23,.35)';
  ctx.beginPath(); ctx.moveTo(48, 150); ctx.lineTo(464, 150); ctx.stroke();
  ctx.fillStyle = '#2b2117';
  ctx.font = '500 84px "Cormorant Garamond", serif';
  ctx.fillText('HELD', 48, 258);
  ctx.font = 'italic 500 36px "Cormorant Garamond", serif';
  ctx.fillText('awaiting a human hand', 48, 312);
  ctx.fillStyle = 'rgba(52,38,23,.7)';
  ctx.font = '400 19px "IBM Plex Mono", monospace';
  const lines = [
    'ROUTE  LE v1 · CD v2',
    'STATE  HELD',
    'READY  REVIEW_READY',
    'ACTION APPROVER ≠ PROPOSER',
  ];
  lines.forEach((l, i) => ctx.fillText(l, 48, 380 + i * 44));
  ctx.strokeStyle = 'rgba(146,38,42,.8)';
  ctx.lineWidth = 5;
  ctx.strokeRect(292, 520, 172, 82);
  ctx.fillStyle = 'rgba(146,38,42,.85)';
  ctx.font = '600 45px "Cormorant Garamond", serif';
  ctx.fillText('HELD', 316, 578);
  return canvasTexture(c, { srgb: true });
}

function makeFloorGlow() {
  const c = makeCanvas(1024, 1024);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(512, 512, 20, 512, 512, 512);
  g.addColorStop(0, 'rgba(111,145,174,.36)');
  g.addColorStop(0.4, 'rgba(68,91,116,.16)');
  g.addColorStop(1, 'rgba(4,6,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1024);
  return canvasTexture(c, { srgb: true });
}

function makeStoneTexture() {
  const c = makeCanvas(1024, 1024);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#171a20';
  ctx.fillRect(0, 0, 1024, 1024);
  paperGrain(ctx, 1024, 1024, 0.08, 11);
  for (let i = 0; i < 220; i += 1) {
    const x = grain() * 1024;
    const y = grain() * 1024;
    ctx.fillStyle = `rgba(220,214,200,${grain() * 0.025})`;
    ctx.fillRect(x, y, 1 + grain() * 3, 1 + grain() * 3);
  }
  return canvasTexture(c, { srgb: true, repeat: [3, 2] });
}

async function boot() {
  const canvas = document.getElementById('scene');
  const loaderEl = document.getElementById('loader');
  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch (error) {
    console.error('[sounding] WebGL unavailable', error);
    document.body.classList.add('no-webgl');
    document.documentElement.dataset.settled = 'true';
    loaderEl?.remove();
    return;
  }

  await waitForFonts();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060a);
  scene.fog = new THREE.FogExp2(0x04060a, 0.022);
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(4.3, 1.35, 8.6);

  const texLoader = new THREE.TextureLoader();
  const [stoneMaps, env] = await Promise.all([
    loadPBR(texLoader, '../assets/tex/marble', { repeat: [2, 3], anisotropy: 8 }).catch(() => null),
    loadEnvironment(renderer, '../assets/hdri/courtyard_2k.hdr').catch(() => null),
  ]);
  if (env) {
    scene.environment = env;
    scene.environmentIntensity = 0.32;
  }

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x20242b,
    map: stoneMaps?.map || makeStoneTexture(),
    normalMap: stoneMaps?.normalMap || null,
    roughnessMap: stoneMaps?.roughnessMap || null,
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.35,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x080b10,
    map: stoneMaps?.map || null,
    normalMap: stoneMaps?.normalMap || null,
    roughnessMap: stoneMaps?.roughnessMap || null,
    roughness: 0.28,
    metalness: 0.5,
    envMapIntensity: 0.55,
  });
  const iron = new THREE.MeshStandardMaterial({ color: 0x14171b, metalness: 0.85, roughness: 0.46, envMapIntensity: 0.7 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb38b4c, metalness: 1, roughness: 0.33, envMapIntensity: 1.1 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshBasicMaterial({
      map: makeFloorGlow(), transparent: true, opacity: 0.55, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.y = 0.012;
  scene.add(floorGlow);

  const brassRing = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.025, 6, 160), brass);
  brassRing.rotation.x = -Math.PI / 2;
  brassRing.position.y = 0.03;
  scene.add(brassRing);
  const brassRing2 = new THREE.Mesh(new THREE.TorusGeometry(7.9, 0.012, 6, 160), brass);
  brassRing2.rotation.x = -Math.PI / 2;
  brassRing2.position.y = 0.03;
  scene.add(brassRing2);

  /* architecture */
  const oculusMat = new THREE.MeshBasicMaterial({ map: makeOculus(), color: 0x4c463b });
  const oculus = new THREE.Mesh(new THREE.CircleGeometry(5.6, 96), oculusMat);
  oculus.position.set(0, 8.8, -17.8);
  scene.add(oculus);

  const oculusSurround = new THREE.Mesh(new THREE.RingGeometry(5.6, 8.2, 96), stoneMat);
  oculusSurround.position.set(0, 8.8, -17.55);
  scene.add(oculusSurround);
  const oculusLip = new THREE.Mesh(
    new THREE.TorusGeometry(5.65, 0.28, 12, 96),
    new THREE.MeshStandardMaterial({ color: 0x6e522d, metalness: 1, roughness: 0.45 }),
  );
  oculusLip.position.set(0, 8.8, -17.4);
  scene.add(oculusLip);

  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(70, 40), stoneMat);
  backWall.position.set(0, 13, -19.2);
  scene.add(backWall);

  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    const block = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 1.1), stoneMat);
    block.position.set(Math.cos(a) * 7.05, 8.8 + Math.sin(a) * 7.05, -17.4);
    block.rotation.z = a;
    scene.add(block);
  }

  // a great stone transom between the bell and the window: scale, and a break
  // in the white halo behind the silhouette
  for (const y of [6.1, 12.5]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(28, 0.95, 1.3), stoneMat);
    beam.position.set(0, y, -11.8);
    beam.castShadow = true;
    scene.add(beam);
  }
  const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.85, 18, 1.2), stoneMat);
  mullion.position.set(0, 9, -11.8);
  scene.add(mullion);

  for (const sx of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 18.4, 4.6), stoneMat);
    pier.position.set(sx * 11.2, 9.2, -3.6);
    pier.castShadow = true;
    pier.receiveShadow = true;
    scene.add(pier);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(26, 2.1, 5), stoneMat);
  lintel.position.set(0, 18.0, -3.6);
  lintel.castShadow = true;
  scene.add(lintel);

  /* bell assembly */
  const bellAssembly = new THREE.Group();
  scene.add(bellAssembly);

  const outerProfile = [
    [0.0, 11.35], [0.42, 11.32], [0.7, 11.18], [0.82, 10.96],
    [1.0, 10.8], [1.36, 10.52], [1.82, 10.05], [2.3, 9.45],
    [2.72, 8.7], [3.02, 7.9], [3.2, 7.1], [3.26, 6.4],
    [3.24, 5.7], [3.19, 5.0], [3.2, 4.4], [3.32, 3.8],
    [3.55, 3.2], [3.85, 2.7], [4.12, 2.36], [4.28, 2.16],
    [4.34, 2.08],
  ];
  const innerProfile = [
    [3.92, 2.03], [3.72, 2.12], [3.58, 2.3], [3.42, 2.62],
    [3.25, 3.1], [3.05, 3.8], [2.92, 4.6], [2.86, 5.6],
    [2.85, 6.8], [2.88, 7.9], [2.82, 8.8], [2.55, 9.4],
    [2.0, 9.82], [1.3, 10.08], [0.7, 10.18], [0.0, 10.2],
  ];
  const makeLathe = (pts, segments = 180) => {
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.18,
    );
    const points = curve.getPoints(190).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
    return new THREE.LatheGeometry(points, segments);
  };

  const bellMat = new THREE.MeshStandardMaterial({
    map: paintBell('color'),
    bumpMap: paintBell('bump'),
    bumpScale: 0.09,
    emissiveMap: makeRouteGlow(),
    emissive: new THREE.Color(0xffb066),
    emissiveIntensity: 0,
    metalness: 0.52,
    roughness: 0.68,
    envMapIntensity: 0.16,
    side: THREE.DoubleSide,
  });
  const bell = new THREE.Mesh(makeLathe(outerProfile), bellMat);
  bell.rotation.y = Math.PI;
  bell.castShadow = true;
  bell.receiveShadow = true;
  bellAssembly.add(bell);

  // A shadow plane inside the bell. Without it the foundry window reads
  // through the mouth and the cavity looks like a lid.
  const shadowCanvas = makeCanvas(512, 512);
  const sctx = shadowCanvas.getContext('2d');
  const sgrad = sctx.createRadialGradient(256, 220, 10, 256, 256, 300);
  sgrad.addColorStop(0, '#0a0704');
  sgrad.addColorStop(0.55, '#060504');
  sgrad.addColorStop(1, '#000000');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 512, 512);
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(9.2, 9.2),
    new THREE.MeshBasicMaterial({ map: canvasTexture(shadowCanvas, { srgb: true }), side: THREE.DoubleSide }),
  );
  shadowPlane.position.set(0, 5.2, -2.35);
  bellAssembly.add(shadowPlane);

  const innerMat = new THREE.MeshStandardMaterial({
    color: 0x080604,
    metalness: 0.08,
    roughness: 0.96,
    envMapIntensity: 0.02,
    side: THREE.DoubleSide,
  });
  const innerBell = new THREE.Mesh(makeLathe(innerProfile), innerMat);
  innerBell.rotation.y = Math.PI;
  innerBell.receiveShadow = true;
  bellAssembly.add(innerBell);

  const lipFace = new THREE.Mesh(
    new THREE.RingGeometry(3.9, 4.34, 180),
    new THREE.MeshStandardMaterial({ color: 0x24170d, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.35 }),
  );
  lipFace.rotation.x = -Math.PI / 2;
  lipFace.position.y = 2.045;
  bellAssembly.add(lipFace);

  // crown, canons and chain
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.2, 0.36, 40), iron);
  crown.position.y = 11.5;
  crown.castShadow = true;
  bellAssembly.add(crown);
  for (let i = 0; i < 4; i += 1) {
    const canon = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.12, 8, 24, Math.PI * 1.15), iron);
    canon.position.set(Math.cos(i * Math.PI / 2) * 0.75, 11.85, Math.sin(i * Math.PI / 2) * 0.75);
    canon.rotation.y = i * Math.PI / 2;
    canon.rotation.x = Math.PI / 2;
    bellAssembly.add(canon);
  }

  const chain = new THREE.Group();
  for (let i = 0; i < 15; i += 1) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.075, 8, 22), iron);
    link.position.y = 12.2 + i * 0.46;
    link.rotation.y = i % 2 ? Math.PI / 2 : 0;
    chain.add(link);
  }
  const chainRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.14, 12, 40), iron);
  chainRing.position.y = 12.02;
  chainRing.rotation.x = Math.PI / 2;
  chain.add(chainRing);
  scene.add(chain);

  // clapper
  const clapperPivot = new THREE.Group();
  clapperPivot.position.set(0, 10.95, 0);
  scene.add(clapperPivot);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 7.4, 16), iron);
  rod.position.y = -3.7;
  rod.castShadow = true;
  clapperPivot.add(rod);
  const bob = new THREE.Mesh(new THREE.SphereGeometry(0.78, 32, 24), new THREE.MeshStandardMaterial({
    color: 0x8a6236, metalness: 0.85, roughness: 0.36, envMapIntensity: 0.6, emissive: 0x1a0c04, emissiveIntensity: 0.4,
  }));
  bob.scale.y = 1.55;
  bob.position.y = -7.38;
  bob.castShadow = true;
  clapperPivot.add(bob);
  const bobLight = new THREE.PointLight(0xffb36e, 24, 5, 2);
  bobLight.position.set(0, -7.38, 0);
  clapperPivot.add(bobLight);
  const bobCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 20), brass);
  bobCollar.position.y = -6.55;
  clapperPivot.add(bobCollar);

  // cord and paper tag
  const cord = new THREE.Mesh(new THREE.TorusGeometry(3.28, 0.04, 8, 180), new THREE.MeshStandardMaterial({ color: 0x55181b, roughness: 0.92, metalness: 0.02 }));
  cord.rotation.x = Math.PI / 2;
  cord.position.y = 6.9;
  bellAssembly.add(cord);
  const tagMat = new THREE.MeshStandardMaterial({
    map: makeTag(), roughness: 0.94, metalness: 0.01, side: THREE.DoubleSide, color: 0xc8bda6,
  });
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.06), tagMat);
  tag.position.set(2.92, 4.55, 1.35);
  tag.rotation.y = -0.62;
  tag.rotation.z = 0.06;
  bellAssembly.add(tag);
  const tagThread = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.1, 6), iron);
  tagThread.position.set(2.95, 5.42, 1.35);
  tagThread.rotation.z = -0.2;
  bellAssembly.add(tagThread);

  /* dust */
  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 900;
  const dustPos = new Float32Array(dustCount * 3);
  let seed = 8;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < dustCount; i += 1) {
    dustPos[i * 3] = (rnd() - 0.5) * 24;
    dustPos[i * 3 + 1] = 0.5 + rnd() * 16;
    dustPos[i * 3 + 2] = -10 + rnd() * 22;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xe6d5b4, size: 0.026, transparent: true, opacity: 0.38,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  const burstGeo = new THREE.BufferGeometry();
  const burstCount = 260;
  const burstPos = new Float32Array(burstCount * 3);
  for (let i = 0; i < burstCount; i += 1) {
    const a = rnd() * Math.PI * 2;
    const r = 1 + rnd() * 4.4;
    burstPos[i * 3] = Math.cos(a) * r;
    burstPos[i * 3 + 1] = 1.8 + rnd() * 1.2;
    burstPos[i * 3 + 2] = Math.sin(a) * r;
  }
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  const burstMat = new THREE.PointsMaterial({
    color: 0xffd7a1, size: 0.04, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const burst = new THREE.Points(burstGeo, burstMat);
  scene.add(burst);

  /* shock rings */
  const rings = [];
  for (let i = 0; i < 3; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.5, 0.014, 6, 140),
      new THREE.MeshBasicMaterial({
        color: 0xffbd82, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.15 + i * 0.02;
    ring.visible = false;
    scene.add(ring);
    rings.push(ring);
  }

  /* lights */
  const hemi = new THREE.HemisphereLight(0x7895b8, 0x100a06, 0.3);
  scene.add(hemi);

  const key = new THREE.SpotLight(0xffcf9e, 1100, 55, 0.5, 0.82, 2);
  key.position.set(-7.5, 14.5, 10);
  key.target.position.set(0, 5.2, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 45;
  key.shadow.bias = -0.0005;
  scene.add(key);
  scene.add(key.target);

  const oculusLight = new THREE.SpotLight(0xa8c8ee, 2100, 60, 0.62, 0.9, 2);
  oculusLight.position.set(0, 8.8, -16);
  oculusLight.target.position.set(0, 5.2, 0);
  scene.add(oculusLight);
  scene.add(oculusLight.target);

  const warmFloor = new THREE.PointLight(0xff8340, 240, 22, 2);
  warmFloor.position.set(4.5, 0.5, 6.5);
  scene.add(warmFloor);

  const coolFill = new THREE.PointLight(0x88a9cc, 65, 30, 2);
  coolFill.position.set(11, 6, 7);
  scene.add(coolFill);

  const frontFill = new THREE.PointLight(0xffd2a8, 240, 34, 2);
  frontFill.position.set(5.5, 6.5, 14);
  scene.add(frontFill);

  const rim = new THREE.DirectionalLight(0x8ea9c7, 1.15);
  rim.position.set(10, 6, -9);
  scene.add(rim);

  const mouthGlow = new THREE.PointLight(0xff9a58, 30, 8, 2);
  mouthGlow.position.set(0, 2.35, 2.6);
  scene.add(mouthGlow);

  const clapperGlow = new THREE.PointLight(0xffa45f, 60, 9, 2);
  clapperGlow.position.set(0, 3.4, 5.2);
  scene.add(clapperGlow);

  const strikeLight = new THREE.PointLight(0xffd0a2, 0, 11, 2);
  strikeLight.position.set(0, 3.4, 2.6);
  scene.add(strikeLight);

  /* camera */
  const rig = new CameraRig(camera, [
    { t: 0.0, pos: [5.6, 1.25, 17.4], look: [0.0, 6.35, 0.0], fov: 41 },
    { t: 2.4, pos: [4.2, 1.2, 14.2], look: [0.0, 5.4, 0.0], fov: 40 },
    { t: 4.6, pos: [2.2, 0.98, 10.8], look: [0.0, 4.6, 0.0], fov: 42 },
    { t: 6.4, pos: [0.9, 0.85, 7.7], look: [0.0, 3.3, 0.0], fov: 44 },
    { t: 7.1, pos: [0.5, 0.88, 6.9], look: [0.0, 3.05, 0.0], fov: 44 },
    { t: 8.4, pos: [2.8, 1.5, 12.4], look: [0.0, 4.9, 0.0], fov: 41 },
    { t: 9.8, pos: [-1.6, 1.7, 15.0], look: [0.0, 5.6, 0.0], fov: 40 },
    { t: 11.6, pos: [0.0, 1.45, 17.0], look: [0.0, 5.8, 0.0], fov: 39 },
    { t: 14.0, pos: [0.0, 1.55, 16.4], look: [0.0, 5.9, 0.0], fov: 39 },
  ], { pointerAmount: 0.14, noiseAmount: 0.018 });
  rig.bindPointer();


  function animate(t, idle) {
    // clapper: gathers, strikes at 7.1, recoils
    let swing;
    if (t < 7.1) {
      const amp = 0.42 * smoothstep(3.0, 7.08, t);
      swing = amp * Math.sin((t - 3.4) * 2.15 - 0.25);
      if (t < 3.0) swing = 0;
    } else {
      const d = t - 7.1;
      swing = 0.42 * Math.cos(d * 8.6) * Math.exp(-d * 2.1);
    }
    clapperPivot.rotation.z = swing;

    const impact = t >= 7.1 ? Math.exp(-(t - 7.1) * 1.6) : 0;
    bellAssembly.rotation.z = t >= 7.1 ? Math.sin((t - 7.1) * 7.5 - 1.1) * 0.004 * impact : 0;
    bellAssembly.position.y = t >= 7.1 ? Math.sin((t - 7.1) * 7.5) * 0.012 * impact : 0;

    // light is the event
    const gather = smoothstep(2.6, 6.9, t);
    const heat = smoothstep(7.15, 9.0, t);
    key.intensity = 1050 + gather * 780 + heat * 200;
    oculusLight.intensity = 1700 + gather * 420 + heat * 250;
    warmFloor.intensity = 120 + gather * 150 + heat * 80;
    frontFill.intensity = 220 + gather * 120 + heat * 60;
    clapperGlow.intensity = 20 + gather * 18 + heat * 12;
    coolFill.intensity = 60 + gather * 40;
    strikeLight.intensity = t >= 7.1 ? 900 * Math.exp(-(t - 7.1) * 3.8) : 0;
    bellMat.emissiveIntensity = heat * (1.7 + 0.25 * Math.sin((t - 7.2) * 3.2));
    renderer.toneMappingExposure = 0.96 + gather * 0.06 + heat * 0.03;

    rings.forEach((ring, i) => {
      const d = t - 7.14 - i * 0.22;
      if (d < 0) { ring.visible = false; return; }
      const k = clamp01(d / 1.9);
      ring.visible = k < 1;
      const s = 1 + k * 2.6;
      ring.scale.set(s, s, 1);
      ring.material.opacity = (1 - k) * 0.55;
    });

    const bd = t - 7.1;
    if (bd >= 0) {
      burstMat.opacity = Math.max(0, 0.85 - bd * 0.52);
      burst.position.y = -bd * 0.55;
    } else {
      burstMat.opacity = 0;
      burst.position.y = 0;
    }

    dust.rotation.y = idle * 0.004;
    dust.position.y = t * 0.006;
    tag.rotation.z = Math.sin(idle * 0.5) * 0.016 + swing * 0.16;
    tag.rotation.y = Math.sin(idle * 0.33) * 0.08;

    // The inscription turns away as the title lands: the argument leaves the
    // metal and becomes the page. Shift the maps, not the lathe, so the
    // geometry seam stays behind the bell instead of crossing the title.
    const inscriptionShift = smoothstep(10.8, 13.8, t) * 0.34;
    if (bellMat.map) bellMat.map.offset.x = inscriptionShift;
    if (bellMat.bumpMap) bellMat.bumpMap.offset.x = inscriptionShift;
    tag.visible = t < 12.0;
    tagThread.visible = tag.visible;

    const aspect = window.innerWidth / window.innerHeight;
    const portrait = clamp01((1.02 - aspect) / 0.62);
    rig.apply(t, idle, { portrait });
    if (portrait > 0.01 && t > 9.4) {
      const p = portrait * smoothstep(9.4, 12.0, t);
      camera.position.z += p * 4.0;
      camera.fov += p * 6;
      camera.lookAt(0, 5.45, 0);
      camera.updateProjectionMatrix();
    }
    if (t >= 7.1) {
      const e = Math.exp(-(t - 7.1) * 7.5);
      camera.position.x += Math.sin((t - 7.1) * 92) * 0.055 * e;
      camera.position.y += Math.cos((t - 7.1) * 78) * 0.04 * e;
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
      { t: 0, label: 'I. The bell' },
      { t: 3.0, label: 'II. The swing' },
      { t: 7.1, label: 'III. The strike' },
      { t: 8.2, label: 'IV. The inscription' },
      { t: 10.6, label: 'V. The authorization' },
    ],
  });

  requestAnimationFrame(() => {
    loaderEl?.setAttribute('data-done', 'true');
    setTimeout(() => loaderEl?.remove(), 1100);
  });

}

boot().catch((error) => {
  console.error('[sounding] boot failed', error);
  document.body.classList.add('no-webgl');
  document.documentElement.dataset.settled = 'true';
  document.getElementById('loader')?.remove();
});
