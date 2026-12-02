import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const canvas = document.getElementById("scene");
const stage = canvas ? canvas.parentElement : null;
const poster = document.getElementById("stagePoster");
const labelsLayer = document.getElementById("nodeCallouts");
const scrubRange = document.getElementById("timelineScrub");
const scrubTimeReadout = document.getElementById("timelineTime");
const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

const TOTAL_SECONDS = 6.4;
// Timeline beat boundaries normalized in [0, 1]
const BEAT_MARKS = {
  1: 0.24, // Carriages converged inward
  2: 0.54, // Gear & pinion alignment indexed
  3: 0.80, // Policy arrestor latch dropped onto stop
  4: 1.00, // Deterministic settled human-gate hold
};

const GLB_URLS = [
  "./assets/obsidian-travertine-arrestor.glb",
  "../grand-prix-20261202a/rounds/round-1-c01/assets/obsidian-travertine-arrestor.glb",
];

const NODE_CALLOUT_SPECS = [
  { node: "Arm_01_Lender_Carriage", id: "lender", title: "Lender CD · Box A", value: "+$495.00 breach", beats: [1, 4], offset: [-0.22, 0.36, -0.34] },
  { node: "Arm_02_TitleEscrow_Carriage", id: "title", title: "Title Escrow · 10%", value: "+$120.00 excess", beats: [1, 4], offset: [0.12, 0.42, -0.32] },
  { node: "Arm_03_HazardInsurance_Carriage", id: "hazard", title: "Hazard Ins.", value: "Scoped input", beats: [1, 4], offset: [0.40, 0.30, 0.02] },
  { node: "CentralPinion", id: "arbiter", title: "Arbiter Gear", value: "$615 cure · 7.1163→7.1288%", beats: [2, 4], offset: [-0.08, 0.24, -0.82] },
  { node: "Arm_04_ComplianceArbiter_StopGate", id: "arrestor", title: "Policy Arrestor", value: "Physical hold · no release", beats: [3, 4], offset: [0.42, 0.16, 0.36] },
];

let renderer;
let scene;
let camera;
let model;
let instrument;
let mixer;
let action01;
let action02;
let action03;
let loaded = false;
let animHandle = null;
let playing = false;
let progress = reducedQuery.matches ? 1.0 : 0.0;
let lastTs = 0;
let activeBeat = reducedQuery.matches ? 4 : 1;
let crimsonGlowMats = [];
const calloutNodes = [];
const calloutEls = new Map();

const desktopPosCurrent = new THREE.Vector3(2.30, 3.60, 5.15);
const desktopTargetCurrent = new THREE.Vector3(-0.62, 0.04, 0.22);

window.__rescue3dReady = false;
window.__rescue3dRenderCount = 0;
window.__rescue3dError = null;
window.__rescue3dClips = [];
window.__rescue3dMetrics = null;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function buildWatchmakerEnv(ren) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x090d14);

  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 7),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 0.86, 0.64) })
  );
  warmPanel.position.set(-12, 3.4, 6);
  warmPanel.lookAt(0, 0, 0);
  envScene.add(warmPanel);

  const coolPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.50, 0.72, 1.05) })
  );
  coolPanel.position.set(12, 3.2, -7);
  coolPanel.lookAt(0, 0, 0);
  envScene.add(coolPanel);

  const horizonRim = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.38, 0.48) })
  );
  horizonRim.position.set(0, 5.8, -12);
  horizonRim.lookAt(0, 0, 0);
  envScene.add(horizonRim);

  const pmrem = new THREE.PMREMGenerator(ren);
  const tex = pmrem.fromScene(envScene, 0.06).texture;
  pmrem.dispose();
  return tex;
}

function calibrateMaterial(mesh) {
  const mat = mesh.material;
  if (!mat) return;
  const hasUV = !!(mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.uv);
  const n = mat.name || "";

  if (n === "SapphireCrystal") {
    mesh.material = new THREE.MeshPhysicalMaterial({
      name: "SapphireCrystal_Calibrated",
      color: 0xc2d8ee,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      roughness: 0.08,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 0.75,
      side: THREE.DoubleSide,
    });
    mesh.renderOrder = 3;
    return;
  }

  if (!hasUV) {
    mat.map = null;
    mat.normalMap = null;
    mat.roughnessMap = null;
    mat.metalnessMap = null;
  }

  if (n === "DarkGunmetalTitanium") {
    mat.color.setHex(0x1f2630);
    mat.metalness = 0.85;
    mat.roughness = 0.36;
    mat.envMapIntensity = 0.88;
  } else if (n === "BlackOxide") {
    mat.color.setHex(0x10141b);
    mat.metalness = 0.80;
    mat.roughness = 0.34;
    mat.envMapIntensity = 0.78;
  } else if (n === "CircularBrushedTitanium" || n === "LappedSteel") {
    mesh.material = new THREE.MeshStandardMaterial({
      name: n + "_Satin",
      color: 0x626e7e,
      metalness: 0.84,
      roughness: 0.42,
      envMapIntensity: 0.78,
      side: THREE.DoubleSide,
    });
    return;
  } else if (n === "BrushedC360Brass") {
    mesh.material = new THREE.MeshStandardMaterial({
      name: "BrushedC360Brass_Satin",
      color: 0xb08644,
      metalness: 0.86,
      roughness: 0.38,
      envMapIntensity: 0.85,
      side: THREE.DoubleSide,
    });
    return;
  } else if (n === "VermilionAnodized" || n === "RubyBearing") {
    mat.color.setHex(0xc2281e);
    mat.metalness = 0.74;
    mat.roughness = 0.24;
    mat.envMapIntensity = 0.85;
  } else if (n === "PolicyCrimsonLine") {
    mat.color.setHex(0xe02e22);
    mat.emissive.setHex(0x88140d);
    mat.emissiveIntensity = 0.65;
    mat.roughness = 0.22;
    crimsonGlowMats.push(mat);
  } else if (n.includes("Travertine")) {
    mat.color.setHex(0x887c6a);
    mat.roughness = 0.72;
    mat.metalness = 0.04;
    mat.envMapIntensity = 0.40;
  } else {
    mat.envMapIntensity = 0.75;
  }
  mat.needsUpdate = true;
}

function getCameraGoal(normT) {
  const isMobile = window.innerWidth < 900;
  if (isMobile) {
    // Centered full-instrument zoom filling mobile stage cleanly
    const dropFocus = smoothWindow(normT, 0.56, 0.84);
    const pos = new THREE.Vector3(1.55, 3.05 - dropFocus * 0.25, 4.15 - dropFocus * 0.20);
    const target = new THREE.Vector3(0.02 + dropFocus * 0.05, 0.04, 0.08);
    return { pos, target, fov: 35 };
  }

  // Desktop: seamless right-biased studio composition (keeps left third clear for serif typography)
  const convergeT = smoothWindow(normT, 0.0, 0.28);
  const alignT = smoothWindow(normT, 0.28, 0.56);
  const arrestT = smoothWindow(normT, 0.56, 0.82);
  const settleT = smoothWindow(normT, 0.82, 1.0);

  const pos = new THREE.Vector3(2.35, 3.75, 5.40);
  const target = new THREE.Vector3(-0.64, 0.04, 0.20);

  // Subtly glide slightly tighter during align + arrest, then settle back cleanly for Hold
  const zoomIn = alignT * 0.35 + arrestT * 0.45 - settleT * 0.50;
  pos.lerp(new THREE.Vector3(2.15, 2.95, 4.45), clamp(zoomIn, 0, 0.75));
  target.lerp(new THREE.Vector3(-0.36, 0.08, 0.24), clamp(arrestT * (1 - settleT * 0.65), 0, 0.75));

  return { pos, target, fov: 33 };
}

function smoothWindow(t, start, end) {
  const x = clamp((t - start) / Math.max(0.0001, end - start), 0, 1);
  return easeInOutCubic(x);
}

function beatForProgress(t) {
  if (t < 0.28) return 1;
  if (t < 0.56) return 2;
  if (t < 0.82) return 3;
  return 4;
}

function applyTimeline(normT) {
  progress = clamp(normT, 0, 1);
  if (!loaded || !mixer) return;

  // Evaluate disjoint named GLB clips deterministically with clamp
  const p1 = smoothWindow(progress, 0.00, 0.26);
  const p2 = smoothWindow(progress, 0.28, 0.54);
  const p3 = smoothWindow(progress, 0.56, 0.80);

  if (action01) action01.time = p1 * action01.getClip().duration;
  if (action02) action02.time = p2 * action02.getClip().duration;
  if (action03) action03.time = p3 * action03.getClip().duration;

  mixer.update(0);
  model.updateMatrixWorld(true);

  // Subtle ruby witness intensity emphasis once arrestor drops (Beat 3 -> 4)
  const arrestGlow = 0.45 + p3 * 0.75;
  for (const m of crimsonGlowMats) {
    m.emissiveIntensity = arrestGlow;
  }

  const goal = getCameraGoal(progress);
  desktopPosCurrent.copy(goal.pos);
  desktopTargetCurrent.copy(goal.target);
  camera.fov = goal.fov;
  camera.position.copy(desktopPosCurrent);
  camera.lookAt(desktopTargetCurrent);
  camera.updateProjectionMatrix();

  if (scrubRange) scrubRange.value = String(Math.round(progress * 1000));
  if (scrubTimeReadout) {
    const sec = (progress * TOTAL_SECONDS).toFixed(1);
    scrubTimeReadout.textContent = `${sec}s / ${TOTAL_SECONDS.toFixed(1)}s`;
  }

  const nextBeat = beatForProgress(progress);
  if (nextBeat !== activeBeat) {
    activeBeat = nextBeat;
    window.dispatchEvent(new CustomEvent("rescue:beat-sync", { detail: { beat: activeBeat, progress } }));
  }

  renderScene();
  updateCalloutPositions();
}

function renderScene() {
  if (!renderer || !scene || !camera) return;
  renderer.render(scene, camera);
  window.__rescue3dRenderCount += 1;
}

function updateCalloutPositions() {
  if (!labelsLayer || !camera || !stage || !loaded) return;
  const rect = stage.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;

  const isMobile = window.innerWidth < 900;
  for (const spec of calloutNodes) {
    const el = calloutEls.get(spec.id);
    if (!el) continue;
    const worldPos = new THREE.Vector3();
    spec.object.getWorldPosition(worldPos);
    worldPos.x += spec.offset[0];
    worldPos.y += spec.offset[1];
    worldPos.z += spec.offset[2];
    const ndc = worldPos.project(camera);

    const x = (ndc.x * 0.5 + 0.5) * rect.width;
    const y = (-ndc.y * 0.5 + 0.5) * rect.height;
    const inView = ndc.z >= -1 && ndc.z <= 1 && x >= 12 && x <= rect.width - 12 && y >= 12 && y <= rect.height - 54;
    const isRelevant = spec.beats.includes(activeBeat);

    if (isMobile) {
      // On compact 390px screens, show ONLY the primary active callout to prevent clutter
      const mobileVisible = inView && ((activeBeat === 1 && spec.id === "lender") || (activeBeat === 2 && spec.id === "arbiter") || (activeBeat >= 3 && spec.id === "arrestor"));
      el.hidden = !mobileVisible;
    } else {
      el.hidden = !inView;
    }

    el.classList.toggle("active", isRelevant);
    if (!el.hidden) {
      el.style.left = `${clamp(x, 76, rect.width - 76).toFixed(1)}px`;
      el.style.top = `${clamp(y, 26, rect.height - 62).toFixed(1)}px`;
    }
  }
}

function buildCalloutDom() {
  if (!labelsLayer) return;
  labelsLayer.innerHTML = "";
  calloutEls.clear();
  for (const spec of NODE_CALLOUT_SPECS) {
    const obj = model.getObjectByName(spec.node);
    if (!obj) continue;
    calloutNodes.push({ ...spec, object: obj });
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "node-callout";
    chip.dataset.calloutId = spec.id;
    chip.innerHTML = `<span class="nc-dot" aria-hidden="true"></span><span class="nc-copy"><strong>${spec.title}</strong><small>${spec.value}</small></span>`;
    chip.addEventListener("click", () => {
      const targetBeat = spec.beats[0];
      jumpToBeat(targetBeat);
    });
    labelsLayer.appendChild(chip);
    calloutEls.set(spec.id, chip);
  }
}

function startPlayback() {
  if (reducedQuery.matches) {
    playing = false;
    applyTimeline(1.0);
    announceState("Settled human-gate hold (reduced motion).");
    return;
  }
  if (progress >= 0.999) progress = 0.0;
  playing = true;
  lastTs = performance.now();
  window.dispatchEvent(new CustomEvent("rescue:play-state", { detail: { playing: true } }));
  if (!animHandle) animHandle = requestAnimationFrame(tick);
}

function pausePlayback() {
  playing = false;
  if (animHandle) {
    cancelAnimationFrame(animHandle);
    animHandle = null;
  }
  window.dispatchEvent(new CustomEvent("rescue:play-state", { detail: { playing: false } }));
  announceState(`Paused at ${beatForProgress(progress) === 4 ? "settled human gate hold" : `beat 0${beatForProgress(progress)}`}.`);
}

function jumpToBeat(beatNum) {
  pausePlayback();
  const mark = BEAT_MARKS[Number(beatNum)] ?? 0.24;
  activeBeat = Number(beatNum) || 1;
  applyTimeline(mark);
  window.dispatchEvent(new CustomEvent("rescue:beat-sync", { detail: { beat: activeBeat, progress: mark } }));
}

function replaySequence() {
  progress = 0.0;
  activeBeat = 1;
  applyTimeline(0.0);
  if (!reducedQuery.matches) {
    startPlayback();
  }
}

function tick(now) {
  if (!playing) {
    animHandle = null;
    return;
  }
  const dt = Math.min((now - lastTs) / 1000, 0.08);
  lastTs = now;
  const next = progress + dt / TOTAL_SECONDS;
  if (next >= 1.0) {
    applyTimeline(1.0);
    playing = false;
    animHandle = null;
    window.dispatchEvent(new CustomEvent("rescue:play-state", { detail: { playing: false, settled: true } }));
    announceState("Settled deterministic hold. Independent human review required; funding never available.");
    return;
  }
  applyTimeline(next);
  animHandle = requestAnimationFrame(tick);
}

function resize() {
  if (!renderer || !camera || !stage) return;
  const rect = stage.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const goal = getCameraGoal(progress);
  camera.fov = goal.fov;
  camera.position.copy(goal.pos);
  camera.lookAt(goal.target);
  camera.updateProjectionMatrix();
  renderScene();
  updateCalloutPositions();
}

function setPosterFallback(errMsg = null) {
  if (canvas) canvas.hidden = true;
  if (poster) poster.hidden = false;
  if (stage) stage.dataset.webgl = "fallback";
  window.__rescue3dReady = false;
  if (errMsg) window.__rescue3dError = errMsg;
}

function announceState(msg) {
  const live = document.getElementById("motionStatus");
  if (live) live.textContent = msg;
}

function loadGlbWithFallback(loader, urls, onLoad, onErr) {
  let idx = 0;
  function attempt() {
    loader.load(urls[idx], onLoad, undefined, (err) => {
      idx += 1;
      if (idx < urls.length) {
        attempt();
      } else {
        onErr(err);
      }
    });
  }
  attempt();
}

if (canvas && stage) {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "default" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    scene = new THREE.Scene();
    scene.environment = buildWatchmakerEnv(renderer);

    camera = new THREE.PerspectiveCamera(33, 16 / 9, 0.05, 100);

    const key = new THREE.DirectionalLight(0xffdfb4, 1.30);
    key.position.set(-5.8, 5.8, 5.2);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x9fc7ff, 1.25);
    rim.position.set(6.5, 4.6, -5.5);
    scene.add(rim);

    const redGlow = new THREE.PointLight(0xe33a2c, 1.45, 6.5);
    redGlow.position.set(1.5, 1.1, 1.5);
    scene.add(redGlow);

    scene.add(new THREE.HemisphereLight(0x9cb2cf, 0x05070b, 0.34));

    const nativeCreateImageBitmap = window.createImageBitmap;
    window.createImageBitmap = undefined;
    const loader = new GLTFLoader();
    window.createImageBitmap = nativeCreateImageBitmap;

    loadGlbWithFallback(loader, GLB_URLS, (gltf) => {
      model = gltf.scene;
      model.name = "ObsidianClosingInstrument_M495";
      model.traverse((obj) => {
        if (obj.name === "StudioTable") obj.visible = false;
        if (obj.isMesh) calibrateMaterial(obj);
      });

      instrument = model.getObjectByName("ClosingEngineV4") || model;
      const bounds = new THREE.Box3().setFromObject(instrument);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const scale = 4.0 / Math.max(size.x, size.y, size.z, 0.001);
      instrument.scale.multiplyScalar(scale);
      instrument.position.sub(center.multiplyScalar(scale));
      scene.add(model);
      model.updateMatrixWorld(true);

      mixer = new THREE.AnimationMixer(model);
      const clips = gltf.animations || [];
      window.__rescue3dClips = clips.map((c) => c.name);

      const prepAction = (name) => {
        const clip = clips.find((c) => c.name === name);
        if (!clip) return null;
        const act = mixer.clipAction(clip);
        act.loop = THREE.LoopOnce;
        act.clampWhenFinished = true;
        act.enabled = true;
        act.play();
        act.paused = true;
        return act;
      };
      action01 = prepAction("01_Converge");
      action02 = prepAction("02_Align_Check");
      action03 = prepAction("03_Arrest_Drop");

      const arm04Obj = model.getObjectByName("Arm_04_ComplianceArbiter_StopGate") || instrument;
      const arm01Obj = model.getObjectByName("Arm_01_Lender_Carriage") || instrument;
      const gearObj = model.getObjectByName("MainRingGear") || instrument;
      window.__rescue3dMetrics = () => {
        model.updateMatrixWorld(true);
        const a4 = new THREE.Box3().setFromObject(arm04Obj);
        const a1 = new THREE.Vector3();
        arm01Obj.getWorldPosition(a1);
        return {
          progress: +progress.toFixed(3),
          arm01Pos: a1.toArray().map((n) => +n.toFixed(3)),
          gearRotY: +gearObj.rotation.y.toFixed(3),
          arm04MinY: +a4.min.y.toFixed(3),
          arm04MaxY: +a4.max.y.toFixed(3),
        };
      };

      loaded = true;
      canvas.hidden = false;
      if (poster) poster.hidden = true;
      stage.dataset.webgl = "ready";
      window.__rescue3dReady = true;

      buildCalloutDom();
      resize();
      const q = new URLSearchParams(location.search);
      const qSeek = q.get("seek");
      const initialT = qSeek !== null ? clamp(parseFloat(qSeek) || 0, 0, 1) : (reducedQuery.matches ? 1.0 : 0.24);
      applyTimeline(initialT);
      if (!reducedQuery.matches && q.get("autoplay") === "1") {
        startPlayback();
      }
      window.dispatchEvent(new CustomEvent("rescue:ready"));
      announceState(`3D instrument ready from +Y studio elevation (${window.__rescue3dClips.length} clips).`);
    }, (err) => {
      setPosterFallback(String(err?.message || err));
    });

    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); setPosterFallback("webglcontextlost"); }, false);
    window.addEventListener("resize", resize, { passive: true });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(stage);

    if (scrubRange) {
      scrubRange.addEventListener("input", () => {
        pausePlayback();
        applyTimeline(Number(scrubRange.value) / 1000);
      });
    }

    window.addEventListener("rescue:beat", (e) => jumpToBeat(e.detail.beat));
    window.addEventListener("rescue:pause-toggle", () => (playing ? pausePlayback() : startPlayback()));
    window.addEventListener("rescue:replay", () => replaySequence());
    window.addEventListener("rescue:seek", (e) => { pausePlayback(); applyTimeline(e.detail.progress); });
    reducedQuery.addEventListener("change", (e) => {
      if (e.matches) {
        pausePlayback();
        applyTimeline(1.0);
      }
    });
  } catch (err) {
    setPosterFallback(String(err?.message || err));
  }
}

setPosterFallback();
