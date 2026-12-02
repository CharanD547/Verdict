import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const params = new URLSearchParams(window.location.search);
const modelVariant = params.get('glb') === 'debug' ? '../micrometer-hero-debug.glb' : '../micrometer-hero-web.glb';
const hideHud = params.get('hud') === '0';

const canvas = document.getElementById('viewport');
const hudEl = document.getElementById('hud');
const hudToggle = document.getElementById('hudToggle');
const statsEl = document.getElementById('stats');
const statusBadge = document.getElementById('statusBadge');

if (hideHud) {
  hudEl.classList.add('hidden');
  hudToggle.style.display = 'none';
}
hudToggle.addEventListener('click', () => hudEl.classList.toggle('hidden'));

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x090b10);
scene.environmentIntensity = 1.05;

const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.01, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.25;
controls.maxDistance = 5.0;

// Calibrated 3-point studio fill matching Cycles light rig
const keyStrip = new THREE.DirectionalLight(0xfff5e6, 1.45);
keyStrip.position.set(-0.35, 1.35, 1.55);
scene.add(keyStrip);

const fillLeft = new THREE.DirectionalLight(0xeaf4ff, 0.55);
fillLeft.position.set(-1.55, 0.18, 1.35);
scene.add(fillLeft);

const rimCool = new THREE.DirectionalLight(0xd9eaff, 1.15);
rimCool.position.set(1.45, 0.55, -0.95);
scene.add(rimCool);

const dialAccent = new THREE.PointLight(0xfff1de, 0.65, 3.0, 2.0);
dialAccent.position.set(0.32, 0.64, 1.25);
scene.add(dialAccent);

// Blender Z-up -> glTF Y-up coordinate mapping: (x, y, z)_blender => (x, z, -y)_gltf
const CAM_PRESETS = {
  hero: { pos: [0.40, 0.22, 2.14], target: [0.0, 0.0, 0.0], lensMm: 52 },
  portrait: { pos: [0.46, 0.14, 1.46], target: [0.0, -0.08, 0.0], lensMm: 50 },
  macro: { pos: [0.12, 0.14, 0.92], target: [-0.14, 0.08, 0.02], lensMm: 62 },
  dial: { pos: [-0.02, 0.26, 0.98], target: [-0.05, 0.20, 0.0], lensMm: 58 },
};

let activePresetName = params.get('cam') || (window.innerWidth < 600 ? 'portrait' : 'hero');

function applyHorizontalLens(cam, lensMm, aspect) {
  const halfH = Math.atan(18.0 / lensMm);
  const halfV = Math.atan(Math.tan(halfH) / Math.max(aspect, 0.2));
  cam.fov = THREE.MathUtils.radToDeg(2.0 * halfV);
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
}

function setCameraPreset(name) {
  const preset = CAM_PRESETS[name] || CAM_PRESETS.hero;
  activePresetName = name;
  camera.position.set(...preset.pos);
  controls.target.set(...preset.target);
  applyHorizontalLens(camera, preset.lensMm, window.innerWidth / window.innerHeight);
  controls.update();
  document.querySelectorAll('#camButtons button').forEach((b) => {
    b.classList.toggle('active', b.dataset.cam === name);
  });
}

setCameraPreset(activePresetName);

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  const preset = CAM_PRESETS[activePresetName] || CAM_PRESETS.hero;
  applyHorizontalLens(camera, preset.lensMm, w / h);
});

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

let envHdrRT = null;
let envRoomRT = null;

async function setEnvironment(mode) {
  if (mode === 'room') {
    if (!envRoomRT) {
      const room = new RoomEnvironment();
      envRoomRT = pmrem.fromScene(room, 0.04);
      room.dispose();
    }
    scene.environment = envRoomRT.texture;
  } else {
    if (!envHdrRT) {
      const hdrLoader = new HDRLoader();
      const hdrTex = await hdrLoader.loadAsync('../hdr/studio_small_09_1k.hdr');
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      envHdrRT = pmrem.fromEquirectangular(hdrTex);
      hdrTex.dispose();
    }
    scene.environment = envHdrRT.texture;
    scene.environmentRotation = new THREE.Euler(0, THREE.MathUtils.degToRad(26), 0);
  }
  document.querySelectorAll('#envButtons button').forEach((b) => {
    b.classList.toggle('active', b.dataset.env === mode);
  });
}

const clock = new THREE.Clock();
let mixer = null;
let activeAction = null;
const clipActions = new Map();

function playClip(name) {
  if (!mixer) return;
  if (activeAction) {
    activeAction.stop();
    activeAction = null;
  }
  if (name !== 'static' && clipActions.has(name)) {
    activeAction = clipActions.get(name);
    activeAction.reset();
    activeAction.setLoop(THREE.LoopRepeat, Infinity);
    activeAction.play();
  } else {
    mixer.stopAllAction();
  }
  document.querySelectorAll('#animButtons button').forEach((b) => {
    b.classList.toggle('active', b.dataset.clip === name);
  });
}

document.querySelectorAll('#camButtons button').forEach((b) => {
  b.addEventListener('click', () => setCameraPreset(b.dataset.cam));
});
document.querySelectorAll('#animButtons button').forEach((b) => {
  b.addEventListener('click', () => playClip(b.dataset.clip));
});
document.querySelectorAll('#envButtons button').forEach((b) => {
  b.addEventListener('click', () => setEnvironment(b.dataset.env));
});

function countStats(root, animations) {
  let triangles = 0;
  let meshes = 0;
  const nodeNames = [];
  const materialNames = new Set();
  root.traverse((obj) => {
    if (obj.name) nodeNames.push(obj.name);
    if (obj.isMesh) {
      meshes += 1;
      const g = obj.geometry;
      triangles += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m && materialNames.add(m.name || '(unnamed)'));
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  return {
    triangles: Math.round(triangles),
    meshes,
    nodeNames,
    materials: Array.from(materialNames),
    clips: animations.map((a) => ({ name: a.name, durationSec: Number(a.duration.toFixed(3)) })),
    bboxMin: box.min.toArray().map((v) => Number(v.toFixed(4))),
    bboxMax: box.max.toArray().map((v) => Number(v.toFixed(4))),
    bboxSize: size.toArray().map((v) => Number(v.toFixed(4))),
    bboxCenter: center.toArray().map((v) => Number(v.toFixed(4))),
  };
}

async function init() {
  const t0 = performance.now();
  await setEnvironment(params.get('env') === 'room' ? 'room' : 'hdr');
  await MeshoptDecoder.ready;

  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  const dracoLoader = new DRACOLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const gltf = await gltfLoader.loadAsync(modelVariant);
  const loadMs = Math.round(performance.now() - t0);

  // Tune transparent sapphire materials to match Cycles clarity in WebGL2
  gltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.frustumCulled = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat) => {
      if (!mat) return;
      if (mat.transmission > 0) {
        mat.envMapIntensity = 0.62;
        mat.ior = 1.49;
        mat.roughness = 0.012;
      } else {
        mat.envMapIntensity = 1.05;
      }
      mat.needsUpdate = true;
    });
  });

  scene.add(gltf.scene);

  mixer = new THREE.AnimationMixer(gltf.scene);
  for (const clip of gltf.animations) {
    clipActions.set(clip.name, mixer.clipAction(clip));
  }

  const clipParam = params.get('clip');
  if (clipParam) playClip(clipParam);

  const report = {
    glbPath: modelVariant,
    loadTimeMs: loadMs,
    ...countStats(gltf.scene, gltf.animations),
  };
  window.__MICROMETER_REPORT__ = report;
  window.__MICROMETER_READY__ = true;

  const coreNodes = ['Instrument_Root', 'Frame', 'Dial_Crystal', 'Glass_Core', 'Spindle', 'Arrestor', 'Thimble', 'Dial_Rotor']
    .filter((n) => report.nodeNames.includes(n));
  statusBadge.textContent = 'HELD • READY';
  statsEl.textContent =
    `Load: ${loadMs}ms | ${report.triangles.toLocaleString()} tris | [${report.bboxSize.join('×')}]m\n` +
    `Nodes: ${coreNodes.join(', ')}\n` +
    `Clips: ${report.clips.map((c) => `${c.name}(${c.durationSec}s)`).join(', ')}`;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (mixer && activeAction) mixer.update(dt);
    controls.update();
    renderer.render(scene, camera);
  });
}

init().catch((err) => {
  console.error(err);
  statusBadge.textContent = 'ERROR';
  statsEl.textContent = String(err);
  window.__MICROMETER_ERROR__ = String(err);
});
