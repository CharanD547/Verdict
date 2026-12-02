import * as THREE from "three";
import { GLTFLoader } from "./vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "./vendor/three/examples/jsm/environments/RoomEnvironment.js";

const canvas = document.getElementById("scene");
const stage = canvas && canvas.parentElement;
const poster = document.querySelector(".poster");
const CLIPS = { 1: "01_Converge", 2: "02_Align_Check", 3: "03_Arrest_Drop", 4: "04_Human_Gate_Hold" };
const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const clock = new THREE.Clock();
let renderer;
let scene;
let camera;
let model;
let instrument;
let mixer;
let currentAction;
let clips = [];
let currentBeat = 1;
let paused = reducedQuery.matches;
let scrubActive = false;
let loaded = false;
let scrubStart = null;

window.__grandprix3dReady = false;
window.__grandprix3dRenderCount = 0;
window.__grandprix3dError = null;
window.__grandprix3dClips = [];

function setPosterFallback(message = null) {
  if (canvas) canvas.hidden = true;
  if (poster) poster.hidden = false;
  if (stage) stage.dataset.webgl = "fallback";
  window.__grandprix3dReady = false;
  if (message) window.__grandprix3dError = message;
}

function render() {
  if (!renderer || !scene || !camera) return;
  renderer.render(scene, camera);
  window.__grandprix3dRenderCount += 1;
}

function resize() {
  if (!renderer || !camera || !stage) return;
  const rect = stage.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  render();
}

function setPaused(value) {
  paused = value || reducedQuery.matches;
  if (mixer) mixer.timeScale = paused ? 0 : 1;
  if (paused) render();
}

function setBeat(beat) {
  currentBeat = Number(beat) || 1;
  if (!mixer) return;
  const name = CLIPS[currentBeat] || CLIPS[1];
  const clip = clips.find((item) => item.name === name) || clips[currentBeat - 1];
  mixer.stopAllAction();
  currentAction = clip ? mixer.clipAction(clip).reset().play() : null;
  if (currentAction) currentAction.loop = THREE.LoopRepeat;
  if (paused) { if (currentAction) currentAction.paused = true; mixer.timeScale = 0; }
  render();
}

function animationLoop() {
  requestAnimationFrame(animationLoop);
  const delta = Math.min(clock.getDelta(), 0.1);
  if (!loaded) return;
  if (!paused && !scrubActive) {
    if (mixer) mixer.update(delta);
    if (instrument) instrument.rotation.y += delta * 0.018;
  }
  render();
}

if (canvas && stage) {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "default" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x070a0f, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a0f);
    scene.fog = new THREE.Fog(0x070a0f, 12, 32);
    camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
    camera.position.set(4.8, -6.2, 3.8);
    camera.lookAt(0, 0, 0.7);
    const key = new THREE.DirectionalLight(0xffd8a8, 2.4);
    key.position.set(-12, -10, 7.5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc7ff, 1.55);
    rim.position.set(11, 10, 8.5);
    scene.add(rim);
    scene.add(new THREE.HemisphereLight(0xdce8ff, 0x070a0f, 0.55));
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    pmrem.dispose();

    const nativeCreateImageBitmap = window.createImageBitmap;
    window.createImageBitmap = undefined;
    const loader = new GLTFLoader();
    window.createImageBitmap = nativeCreateImageBitmap;
    loader.load("./assets/obsidian-travertine-arrestor.glb", (gltf) => {
      model = gltf.scene;
      model.name = "ObsidianTravertineArrestor_M495";
      model.traverse((object) => { if (object.name === "StudioTable") object.visible = false; });
      instrument = model.getObjectByName("ClosingEngineV4") || model;
      const bounds = new THREE.Box3().setFromObject(instrument);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const scale = 4.0 / Math.max(size.x, size.y, size.z, 0.001);
      instrument.scale.multiplyScalar(scale);
      instrument.position.sub(center.multiplyScalar(scale));
      scene.add(model);
      mixer = new THREE.AnimationMixer(model);
      clips = gltf.animations;
      window.__grandprix3dClips = clips.map((clip) => clip.name);
      loaded = true;
      canvas.hidden = false;
      if (poster) poster.hidden = true;
      stage.dataset.webgl = "ready";
      window.__grandprix3dReady = true;
      setPaused(paused);
      setBeat(currentBeat);
      resize();
      announce3D();
    }, undefined, (error) => { setPosterFallback(String(error && error.message ? error.message : error)); });
    canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); setPosterFallback("webglcontextlost"); }, false);
    canvas.addEventListener("webglcontextrestored", () => { if (loaded) { canvas.hidden = false; if (poster) poster.hidden = true; window.__grandprix3dReady = true; } render(); }, false);
    stage.addEventListener("pointerdown", (event) => { if (!scrubActive) return; scrubStart = event.clientX; if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId); }, { passive: true });
    stage.addEventListener("pointermove", (event) => {
      if (!scrubActive || scrubStart === null || !mixer || !currentAction) return;
      const ratio = Math.max(0, Math.min(1, (event.clientX - scrubStart) / 240));
      mixer.setTime(currentAction.getClip().duration * ratio);
      render();
    }, { passive: true });
    stage.addEventListener("pointerup", () => { scrubStart = null; }, { passive: true });
    window.addEventListener("grandprix:beat", (event) => setBeat(event.detail.beat));
    window.addEventListener("grandprix:pause", (event) => setPaused(event.detail.paused));
    window.addEventListener("grandprix:scrub", (event) => { scrubActive = event.detail.active; if (scrubActive) { setPaused(true); render(); } });
    window.addEventListener("grandprix:skip", () => setBeat(4));
    window.addEventListener("grandprix:replay", () => { setBeat(1); if (currentAction) { currentAction.reset().play(); currentAction.paused = paused; } });
    window.addEventListener("resize", resize, { passive: true });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(stage);
    reducedQuery.addEventListener("change", (event) => setPaused(event.matches));
    resize();
    animationLoop();
  } catch (error) { setPosterFallback(String(error && error.message ? error.message : error)); }
}

function announce3D() {
  const status = document.getElementById("motionStatus");
  if (status) status.textContent = `Local 3D ready. ${window.__grandprix3dClips.length || 4} mechanism clips; continuous motion ${paused ? "paused" : "enabled"}; no funding.`;
}

setPosterFallback();
