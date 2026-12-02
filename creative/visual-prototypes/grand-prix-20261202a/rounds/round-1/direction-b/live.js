import * as THREE from "three";
import { GLTFLoader } from "../vendor/three/examples/jsm/loaders/GLTFLoader.js";

const stage = document.getElementById("braid-stage");
const canvas = document.getElementById("braid-3d");
window.__grandprix3dReady = false;
window.__grandprix3dRenderCount = 0;

if (stage && canvas) {
  let renderer;
  let scene;
  let camera;
  let model;
  let disposed = false;

  function render() {
    if (!renderer || !scene || !camera || disposed) return;
    renderer.render(scene, camera);
    window.__grandprix3dRenderCount += 1;
  }

  function applyState(state) {
    if (!model) return;
    const settings = {
      "0": { rotation: -0.28, scale: 0.96, y: 0 },
      "1": { rotation: 0.16, scale: 1.02, y: 0 },
      "2": { rotation: 0.46, scale: 1.04, y: 0 },
      "3": { rotation: 0.72, scale: 0.98, y: -0.08 },
    }[state] || { rotation: 0, scale: 1, y: 0 };
    model.rotation.z = settings.rotation;
    model.scale.setScalar(settings.scale);
    model.position.y = settings.y;
    canvas.dataset.state = state;
    render();
  }

  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "default" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xf0ece3, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0.25, 5.4);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 4, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xa92720, 0.5);
    rim.position.set(-4, -1, -3);
    scene.add(rim);

    const resize = () => {
      const box = stage.getBoundingClientRect();
      const width = Math.max(1, Math.floor(box.width));
      const height = Math.max(1, Math.floor(box.height));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      render();
    };

    const loader = new GLTFLoader();
    loader.load("rendered/evidence-braid.glb", (gltf) => {
      if (disposed) return;
      model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const scale = 3.8 / Math.max(size.x, size.y, size.z, 0.001);
      model.position.sub(center.multiplyScalar(scale));
      model.scale.setScalar(scale);
      scene.add(model);
      canvas.hidden = false;
      canvas.dataset.state = document.documentElement.dataset.grandprixState || "0";
      applyState(canvas.dataset.state);
      resize();
      window.__grandprix3dReady = true;
    }, undefined, (error) => {
      window.__grandprix3dReady = false;
      window.__grandprix3dError = String(error && error.message ? error.message : error);
      canvas.hidden = true;
    });

    stage.addEventListener("grandprix:state", (event) => applyState(event.detail.state));
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      canvas.hidden = true;
      window.__grandprix3dReady = false;
    });
    window.addEventListener("resize", resize, { passive: true });
    resize();
  } catch (error) {
    window.__grandprix3dReady = false;
    window.__grandprix3dError = String(error && error.message ? error.message : error);
    canvas.hidden = true;
  }
}
