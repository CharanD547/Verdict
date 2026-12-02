import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const DURATION = 12.0;

const BEAT_META = {
  1: {
    time: 0.25,
    cameraName: "BEAT 01 · CARRIAGE CONVERGE",
    caption: "Beat 1 · 00.0s–03.0s — Evidence carriages Arm_01–03 advance inward along machined datum tracks."
  },
  2: {
    time: 4.35,
    cameraName: "BEAT 02 · TOLERANCE INDEX",
    caption: "Beat 2 · 03.0s–06.0s — MainRingGear & CentralPinion resolve +$615.00 TRID cure and flag -$495.00 FC."
  },
  3: {
    time: 7.45,
    cameraName: "BEAT 03 · POLICY ARREST",
    caption: "Beat 3 · 06.0s–09.0s — Arm_04_ComplianceArbiter_StopGate drops into the optical arrestor channel."
  },
  4: {
    time: 10.6,
    cameraName: "BEAT 04 · HUMAN GATE HOLD",
    caption: "Beat 4 · 09.0s–12.0s — Chamber_HumanGate & Deadbolt_FundingLock hold release_allowed = false."
  }
};

export function createInstrumentController(callbacks = {}) {
  const sceneHost = document.getElementById("scene");
  const posterEl = document.getElementById("stagePoster");
  const renderBadge = document.getElementById("renderModeBadge");
  const cameraBadge = document.getElementById("cameraPresetBadge");
  const captionEl = document.getElementById("stageCaption");
  const heroCopyEl = document.querySelector(".hero-copy");
  const calloutEls = Array.from(document.querySelectorAll(".callout"));

  const params = new URLSearchParams(window.location.search);
  const forceFallback = params.get("fallback") === "1";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const state = {
    mode: forceFallback ? "fallback" : "initializing",
    playing: !forceFallback && !reducedMotion,
    time: reducedMotion ? BEAT_META[4].time : 0,
    beat: reducedMotion ? 4 : 1,
    activeMacro: null,
    error: null,
    meshCount: 0,
    animationClips: [],
    assetBounds: null
  };

  let renderer = null;
  let scene = null;
  let camera = null;
  let mixer = null;
  let rootModel = null;
  let clipActions = {};
  let clipDurations = {};
  let semanticNodes = {};
  let crimsonMaterials = [];
  let arrestSpot = null;
  let rimLight = null;
  let camPos = new THREE.Vector3(3.45, 2.55, 4.15);
  let camLook = new THREE.Vector3(-0.78, 0.22, 0.02);
  let rafId = 0;
  let lastFrameMs = 0;
  const boxHelper = new THREE.Box3();
  const vecHelper = new THREE.Vector3();

  function setMode(nextMode, label) {
    state.mode = nextMode;
    document.body.classList.toggle("webgl-live", nextMode === "webgl");
    document.body.classList.toggle("fallback-static", nextMode === "fallback");
    if (renderBadge && label) renderBadge.textContent = label;
    if (nextMode === "fallback") {
      state.playing = false;
      updateCallouts();
    }
  }

  function beatForTime(t) {
    if (t < 3.0) return 1;
    if (t < 6.0) return 2;
    if (t < 9.0) return 3;
    return 4;
  }

  function notifyUI() {
    if (captionEl && BEAT_META[state.beat]) {
      captionEl.textContent = BEAT_META[state.beat].caption;
    }
    if (cameraBadge) {
      if (state.activeMacro) {
        cameraBadge.textContent = `CAM: MACRO ${state.activeMacro.toUpperCase()}`;
      } else {
        cameraBadge.textContent = `CAM: ${BEAT_META[state.beat]?.cameraName || "ORBIT"}`;
      }
    }
    document.body.setAttribute("data-beat", String(state.beat));
    document.body.setAttribute("data-motion", state.playing ? "running" : "paused");
    if (typeof callbacks.onStateChange === "function") {
      callbacks.onStateChange({ ...state });
    }
  }

  function calibrateMaterial(mat) {
    if (!mat) return;
    const name = (mat.name || "").toLowerCase();
    mat.envMapIntensity = 1.25;
    if (mat.normalScale) {
      mat.normalScale.set(0.06, 0.06);
    }
    if (name.includes("titanium") || name.includes("steel") || name.includes("brass") || name.includes("gunmetal") || name.includes("blackoxide")) {
      mat.roughnessMap = null;
      mat.normalMap = null;
    }

    if (name.includes("sapphire") || name.includes("crystal")) {
      mat.color?.setHex?.(0xc4e4ff);
      mat.transparent = true;
      mat.opacity = 0.12;
      mat.roughness = 0.05;
      mat.metalness = 0.06;
      if ("clearcoat" in mat) mat.clearcoat = 1.0;
      if ("clearcoatRoughness" in mat) mat.clearcoatRoughness = 0.04;
      mat.depthWrite = false;
      mat.envMapIntensity = 1.55;
    } else if (name.includes("obsidian") || name.includes("plinth") || name.includes("blackoxide")) {
      mat.color?.setHex?.(0x1b202b);
      mat.metalness = 0.42;
      mat.roughness = 0.34;
      mat.envMapIntensity = 0.90;
    } else if (name.includes("brass")) {
      mat.color?.setHex?.(0xd9ae5f);
      mat.metalness = 0.92;
      mat.roughness = 0.24;
      mat.envMapIntensity = 1.48;
    } else if (name.includes("gunmetal") || name.includes("darktitanium")) {
      mat.color?.setHex?.(0x454f5e);
      mat.metalness = 0.88;
      mat.roughness = 0.28;
      mat.envMapIntensity = 1.30;
    } else if (name.includes("titanium")) {
      mat.color?.setHex?.(0x747e8e);
      mat.metalness = 0.90;
      mat.roughness = 0.24;
      mat.envMapIntensity = 1.36;
    } else if (name.includes("steel")) {
      mat.color?.setHex?.(0xa2acb9);
      mat.metalness = 0.92;
      mat.roughness = 0.18;
      mat.envMapIntensity = 1.42;
    } else if (name.includes("crimson") || name.includes("vermilion") || name.includes("ruby")) {
      mat.emissive = new THREE.Color(name.includes("policy") ? 0xe0281e : 0x7c1612);
      mat.emissiveIntensity = name.includes("policy") ? 1.05 : 0.44;
      mat.roughness = 0.20;
      mat.envMapIntensity = 1.42;
      crimsonMaterials.push(mat);
    } else if (name.includes("evidencepath")) {
      mat.emissive = mat.color ? mat.color.clone() : new THREE.Color(0xc59a52);
      mat.emissiveIntensity = 0.28;
      mat.envMapIntensity = 1.15;
    }
    mat.needsUpdate = true;
  }

  function applyTimeline(t) {
    const clamped = Math.max(0, Math.min(DURATION, t));
    state.time = clamped;
    const nextBeat = beatForTime(clamped);
    state.beat = nextBeat;

    if (mixer) {
      // Zero all actions first, then drive active mechanical stages cleanly
      Object.values(clipActions).forEach((action) => {
        action.enabled = true;
        action.weight = 0;
        action.time = 0;
      });

      const converge = clipActions["01_Converge"];
      const align = clipActions["02_Align_Check"];
      const arrest = clipActions["03_Arrest_Drop"];

      if (converge) {
        const dur = clipDurations["01_Converge"] || 3.0;
        const p1 = Math.min(1, clamped / 3.0);
        converge.weight = 1;
        converge.time = p1 * dur;
      }
      if (align && clamped >= 3.0) {
        const dur = clipDurations["02_Align_Check"] || 3.0;
        const p2 = Math.min(1, (clamped - 3.0) / 3.0);
        align.weight = 1;
        align.time = p2 * dur;
      }
      if (arrest && clamped >= 6.0) {
        const dur = clipDurations["03_Arrest_Drop"] || 3.0;
        const p3 = Math.min(1, (clamped - 6.0) / 3.0);
        arrest.weight = 1;
        arrest.time = p3 * dur;
      }
      mixer.update(0);
    }

    // Subtle mechanical arrestor pulse in beats 3 & 4
    const arrestEnergy = clamped >= 6.0 ? 0.55 + 0.45 * Math.min(1, (clamped - 6.0) / 2.2) : 0.22;
    if (arrestSpot) {
      arrestSpot.intensity = 1.8 + arrestEnergy * 4.2;
    }
    crimsonMaterials.forEach((mat) => {
      const base = (mat.name || "").toLowerCase().includes("policy") ? 0.55 : 0.24;
      mat.emissiveIntensity = base + arrestEnergy * 0.78;
    });
  }

  function getCameraGoal(t, isMobile) {
    if (state.activeMacro === "pods") {
      return {
        pos: isMobile ? new THREE.Vector3(-0.35, 1.48, 2.55) : new THREE.Vector3(-0.65, 1.45, 2.75),
        look: isMobile ? new THREE.Vector3(-0.18, 0.24, -0.15) : new THREE.Vector3(-0.60, 0.24, -0.12),
        fov: 38
      };
    }
    if (state.activeMacro === "tolerance") {
      return {
        pos: isMobile ? new THREE.Vector3(1.25, 1.85, 1.78) : new THREE.Vector3(1.22, 1.72, 1.85),
        look: isMobile ? new THREE.Vector3(-0.08, 0.22, -0.14) : new THREE.Vector3(-0.35, 0.22, -0.14),
        fov: 37
      };
    }
    if (state.activeMacro === "arrestor") {
      return {
        pos: isMobile ? new THREE.Vector3(1.52, 0.88, 1.65) : new THREE.Vector3(1.48, 0.84, 1.68),
        look: isMobile ? new THREE.Vector3(0.45, 0.18, 0.34) : new THREE.Vector3(0.18, 0.16, 0.32),
        fov: 35
      };
    }

    if (isMobile) {
      if (t < 3.0) {
        return { pos: new THREE.Vector3(0.35, 2.65, 3.85), look: new THREE.Vector3(-0.09, 0.22, -0.16), fov: 44 };
      }
      if (t < 6.0) {
        return { pos: new THREE.Vector3(1.85, 2.35, 3.15), look: new THREE.Vector3(-0.08, 0.22, -0.12), fov: 42 };
      }
      if (t < 9.0) {
        return { pos: new THREE.Vector3(1.68, 1.35, 2.25), look: new THREE.Vector3(0.36, 0.18, 0.24), fov: 39 };
      }
      return { pos: new THREE.Vector3(0.95, 2.15, 3.25), look: new THREE.Vector3(-0.04, 0.22, -0.08), fov: 42 };
    }

    // Desktop asymmetrical framing: shift lookAt left (-0.75.. -0.95) so hero copy never hides instrument
    const drift = Math.sin((t / DURATION) * Math.PI) * 0.24;
    if (t < 3.0) {
      return {
        pos: new THREE.Vector3(3.15 + drift, 2.38, 3.92),
        look: new THREE.Vector3(-0.88, 0.20, 0.06),
        fov: 40
      };
    }
    if (t < 6.0) {
      return {
        pos: new THREE.Vector3(2.42, 2.18, 3.08),
        look: new THREE.Vector3(-0.78, 0.22, -0.04),
        fov: 39
      };
    }
    if (t < 9.0) {
      return {
        pos: new THREE.Vector3(1.92, 1.32, 2.32),
        look: new THREE.Vector3(-0.22, 0.18, 0.28),
        fov: 38
      };
    }
    return {
      pos: new THREE.Vector3(2.58, 2.02, 3.32),
      look: new THREE.Vector3(-0.74, 0.21, 0.08),
      fov: 40
    };
  }

  function updateCallouts() {
    if (!calloutEls.length) return;
    if (state.mode !== "webgl" || !camera || !sceneHost || window.innerWidth <= 899) {
      calloutEls.forEach((el) => { el.style.opacity = "0"; });
      return;
    }

    const stageRect = sceneHost.getBoundingClientRect();
    const copyRect = heroCopyEl ? heroCopyEl.getBoundingClientRect() : null;
    const minSafeX = copyRect ? (copyRect.right - stageRect.left + 26) : 340;
    const maxSafeX = Math.max(minSafeX + 80, stageRect.width - 115);

    const macroNodeMap = {
      pods: "Arm_01_Lender_Carriage",
      tolerance: "MainRingGear",
      arrestor: "Arm_04_ComplianceArbiter_StopGate"
    };
    const macroNode = state.activeMacro ? macroNodeMap[state.activeMacro] : null;

    calloutEls.forEach((el) => {
      const nodeName = el.dataset.node;
      const targetBeat = Number(el.dataset.calloutBeat || "1");
      const node = semanticNodes[nodeName];
      const isActive = macroNode ? nodeName === macroNode : targetBeat === state.beat;
      el.classList.toggle("is-active", isActive);

      if (!node || !isActive) {
        el.style.opacity = "0";
        return;
      }

      boxHelper.setFromObject(node);
      if (boxHelper.isEmpty()) {
        el.style.opacity = "0";
        return;
      }
      boxHelper.getCenter(vecHelper);
      vecHelper.y += 0.16;
      vecHelper.project(camera);

      if (vecHelper.z > 1 || vecHelper.z < -1) {
        el.style.opacity = "0";
        return;
      }

      const rawX = (vecHelper.x * 0.5 + 0.5) * stageRect.width;
      const rawY = (-vecHelper.y * 0.5 + 0.5) * stageRect.height;

      if (rawX < minSafeX - 40 || rawX > stageRect.width - 10 || rawY < 60 || rawY > stageRect.height - 96) {
        el.style.opacity = "0";
        return;
      }

      const x = Math.max(minSafeX, Math.min(maxSafeX, rawX));
      const y = Math.max(88, Math.min(stageRect.height - 134, rawY));
      el.style.left = `${x.toFixed(1)}px`;
      el.style.top = `${y.toFixed(1)}px`;
      el.style.opacity = "1";
    });
  }

  function resize() {
    if (!renderer || !camera || !sceneHost) return;
    const w = Math.max(200, sceneHost.clientWidth);
    const h = Math.max(180, sceneHost.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function renderFrame(nowMs) {
    if (state.mode !== "webgl") return;
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 0;
    lastFrameMs = nowMs;

    if (state.playing && !state.activeMacro) {
      let next = state.time + dt;
      if (next >= DURATION) {
        next = DURATION;
        state.playing = false;
      }
      applyTimeline(next);
      notifyUI();
    }

    const isMobile = window.innerWidth <= 899;
    const goal = getCameraGoal(state.time, isMobile);
    const lerpRate = reducedMotion ? 1 : 0.11;
    camPos.lerp(goal.pos, lerpRate);
    camLook.lerp(goal.look, lerpRate);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    if (Math.abs(camera.fov - goal.fov) > 0.05) {
      camera.fov += (goal.fov - camera.fov) * lerpRate;
      camera.updateProjectionMatrix();
    }

    if (rimLight) {
      rimLight.intensity = 1.9 + Math.sin(nowMs * 0.0012) * 0.14;
    }

    renderer.render(scene, camera);
    updateCallouts();

    rafId = window.requestAnimationFrame(renderFrame);
  }

  async function init() {
    if (forceFallback) {
      setMode("fallback", "STATIC CYCLES FALLBACK (?fallback=1)");
      notifyUI();
      return;
    }

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      sceneHost.innerHTML = "";
      sceneHost.appendChild(renderer.domElement);

      renderer.domElement.addEventListener("webglcontextlost", (ev) => {
        ev.preventDefault();
        window.cancelAnimationFrame(rafId);
        setMode("fallback", "STATIC POSTER FALLBACK (CONTEXT LOST)");
        notifyUI();
      });

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x070a10);
      scene.fog = new THREE.FogExp2(0x070a10, 0.052);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 80);
      const initialGoal = getCameraGoal(state.time, window.innerWidth <= 899);
      camPos.copy(initialGoal.pos);
      camLook.copy(initialGoal.look);
      camera.position.copy(camPos);
      camera.lookAt(camLook);

      // Calibrated studio lighting rig
      const hemi = new THREE.HemisphereLight(0xc2d2f0, 0x16120e, 0.30);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff0d8, 3.15);
      keyLight.position.set(4.8, 6.4, 4.2);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 18;
      keyLight.shadow.bias = -0.001;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      rimLight = new THREE.DirectionalLight(0x9ec0ff, 2.35);
      rimLight.position.set(-4.6, 3.9, -3.8);
      scene.add(rimLight);

      const brassFill = new THREE.PointLight(0xd4a85c, 2.2, 10, 1.5);
      brassFill.position.set(-1.6, 1.8, 2.5);
      scene.add(brassFill);

      arrestSpot = new THREE.SpotLight(0xff382e, 3.8, 9, Math.PI / 5, 0.45, 1.2);
      arrestSpot.position.set(1.3, 2.2, 1.6);
      arrestSpot.target.position.set(0.55, 0.12, 0.42);
      scene.add(arrestSpot);
      scene.add(arrestSpot.target);

      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(14, 64),
        new THREE.MeshStandardMaterial({ color: 0x090d14, metalness: 0.25, roughness: 0.68, envMapIntensity: 0.45 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.002;
      floor.receiveShadow = true;
      scene.add(floor);

      await MeshoptDecoder.ready;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const useIntactFallbackModel = params.get("model") === "fallback" || params.get("model") === "intact";
      const modelUrl = useIntactFallbackModel ? "./assets/fallback-intact.glb" : "./assets/mortgage-closing-instrument-web.glb";
      const gltf = await loader.loadAsync(modelUrl);
      rootModel = gltf.scene;
      scene.add(rootModel);

      rootModel.traverse((obj) => {
        if (obj.name === "StudioTable") {
          obj.visible = false;
        }
        if (obj.isMesh && obj.visible) {
          state.meshCount += 1;
          const lname = (obj.name || "").toLowerCase();
          const isCrystal = lname.includes("sapphire") || lname.includes("crystalwindow");
          obj.castShadow = !isCrystal;
          obj.receiveShadow = false;
          if (Array.isArray(obj.material)) {
            obj.material.forEach(calibrateMaterial);
          } else {
            calibrateMaterial(obj.material);
          }
        }
        if (obj.name) {
          semanticNodes[obj.name] = obj;
          // Semantic aliases preserve cinematic callouts on the repaired professional source.
          if (obj.name === "Arm_01_Lender_SledBase") semanticNodes["Arm_01_Lender_Carriage"] = obj;
          if (obj.name === "Arm_02_TitleEscrow_SledBase") semanticNodes["Arm_02_TitleEscrow_Carriage"] = obj;
          if (obj.name === "Gear_ToleranceIndex") semanticNodes["MainRingGear"] = obj;
        }
      });

      const engNode = semanticNodes.ClosingEngineV4 || rootModel;
      const fullBounds = new THREE.Box3().setFromObject(engNode);
      state.assetBounds = {
        min: fullBounds.min.toArray(),
        max: fullBounds.max.toArray(),
        center: fullBounds.getCenter(new THREE.Vector3()).toArray(),
        size: fullBounds.getSize(new THREE.Vector3()).toArray()
      };
      floor.position.y = fullBounds.min.y - 0.002;

      mixer = new THREE.AnimationMixer(rootModel);
      (gltf.animations || []).forEach((clip) => {
        state.animationClips.push(clip.name);
        const action = mixer.clipAction(clip);
        action.play();
        clipActions[clip.name] = action;
        clipDurations[clip.name] = Math.max(0.01, clip.duration || 3.0);
      });

      applyTimeline(state.time);
      resize();
      window.addEventListener("resize", resize);

      setMode("webgl", "WEBGL PBR 3D · ARRESTOR ENGINE");
      notifyUI();
      lastFrameMs = performance.now();
      rafId = window.requestAnimationFrame(renderFrame);
    } catch (err) {
      state.error = err?.message || String(err);
      setMode("fallback", "STATIC CYCLES FALLBACK");
      notifyUI();
    }
  }

  function jumpToBeat(beatNum, snapCamera = true) {
    const b = Math.max(1, Math.min(4, Number(beatNum) || 1));
    state.activeMacro = null;
    applyTimeline(BEAT_META[b].time);
    if (snapCamera && camera) {
      const g = getCameraGoal(state.time, window.innerWidth <= 899);
      camPos.copy(g.pos);
      camLook.copy(g.look);
    }
    notifyUI();
  }

  function setMacro(macroName, snapCamera = true) {
    state.activeMacro = macroName || null;
    if (macroName === "pods") applyTimeline(BEAT_META[1].time);
    if (macroName === "tolerance") applyTimeline(BEAT_META[2].time);
    if (macroName === "arrestor") applyTimeline(BEAT_META[3].time);
    state.playing = false;
    if (snapCamera && camera) {
      const g = getCameraGoal(state.time, window.innerWidth <= 899);
      camPos.copy(g.pos);
      camLook.copy(g.look);
    }
    notifyUI();
  }

  function setScrub(sec) {
    state.activeMacro = null;
    state.playing = false;
    applyTimeline(Number(sec) || 0);
    notifyUI();
  }

  function togglePlay() {
    state.activeMacro = null;
    if (!state.playing && state.time >= DURATION - 0.05) {
      applyTimeline(0);
    }
    state.playing = state.mode === "webgl" ? !state.playing : false;
    notifyUI();
  }

  function pause() {
    state.playing = false;
    notifyUI();
  }

  function replay() {
    state.activeMacro = null;
    applyTimeline(0);
    state.playing = state.mode === "webgl";
    notifyUI();
  }

  function hold() {
    state.activeMacro = null;
    state.playing = false;
    applyTimeline(BEAT_META[4].time);
    if (camera) {
      const g = getCameraGoal(state.time, window.innerWidth <= 899);
      camPos.copy(g.pos);
      camLook.copy(g.look);
    }
    notifyUI();
  }

  window.__rem3dJump = (beatNum, snapCamera = true) => jumpToBeat(beatNum, snapCamera);
  window.__rem3dMacro = (macroName) => setMacro(macroName, true);
  window.__rem3dState = () => ({
    ...state,
    semanticNodeCount: Object.keys(semanticNodes).length,
    posterSrc: posterEl?.currentSrc || posterEl?.src || null
  });

  init();

  return {
    jumpToBeat,
    setMacro,
    setScrub,
    togglePlay,
    pause,
    replay,
    hold,
    getState: () => ({ ...state })
  };
}
