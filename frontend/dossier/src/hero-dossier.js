/**
 * Closing Package / Loan Dossier — the hero object (original Three.js geometry, no external assets).
 *
 * A heavy gunmetal-leather case file on an obsidian stage. Closed it carries a brass label plate
 * and a crimson HELD stamp. Opened, five tabbed sections slide out of the pocket in order
 * (BORROWER / PROPERTY / UNDERWRITING REVIEW / COMPLIANCE / CLOSING), the closing route inks
 * across a slip beneath them, and the HELD stamp is replaced by the next-action slip.
 *
 * Film time is driven externally (setFilmTime). Interface matches the previous hero scene:
 * renderCount, setScrollProgress, renderOnce, dispose, getProjectedBounds,
 * _syncCanvasSize, onReady, reducedMotion.
 */
import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './dossier-textures.js';
import { FILM_TOTAL_SECONDS, TIMES } from './film-timing.js';
export { FILM_TOTAL_SECONDS, TIMES } from './film-timing.js';

const BW = 2.8;
const BH = 3.0;
const BD = 0.09;
const PAGE_UW = 1.04;
const PAGE_UH = 1.5;
const TAB_UW = 0.8;
const TAB_UH = 0.2;
const PITCH = 1.12;
const PAGE_Y = 0.34;
const SLIP_W = 5.0;
const SLIP_H = (SLIP_W * TX.ROUTE_H) / TX.ROUTE_W;
const SLIP_Y = -1.0;
const PLATE_W = 1.5;
const PLATE_H = 0.585;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const lerp = (a, b, k) => a + (b - a) * k;

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export class ClosingDossierScene {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.tier = opts.tier || this.detectTier();
    this.reducedMotion = Boolean(opts.reducedMotion);
    this.onReady = opts.onReady || (() => {});

    this.disposed = false;
    this.pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    this.filmT = this.reducedMotion ? FILM_TOTAL_SECONDS : 0;
    this.scrollProgress = 0;
    this._lastTick = performance.now();
    this.rafId = null;
    this.playing = false;
    this.renderCount = 0;
    this.auditMode = false;
    this._painted = {};

    this.initRenderer();
    this.initScene();
    this.buildDossier();
    this.bindEvents();
    this.loadEnvironment();

    this.updatePose(0.016);
    this.renderer.render(this.scene, this.camera);
    this.renderCount++;
    this.onReady();
  }

  detectTier() {
    const w = window.innerWidth || 1440;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (w < 720 || coarse) return 'mobile';
    if (w < 1100) return 'tablet';
    return 'desktop';
  }

  isStacked() {
    return (window.innerWidth || 1440) <= 860;
  }

  /* ---------------------------------------------------------------- */
  initRenderer() {
    const maxDpr = this.tier === 'desktop' ? 1.75 : this.tier === 'tablet' ? 1.5 : 1.5;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || window.innerWidth));
    const h = Math.max(200, Math.round(rect.height || window.innerHeight));
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
  }

  initScene() {
    this.scene = new THREE.Scene();
    const rect = this.canvas.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(1, rect.height || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.isStacked() ? 37 : 29, aspect, 0.05, 60);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environment = this.envTex;
    // Hold the same ambient intensity when the local HDRI replaces the fallback.
    this.scene.environmentIntensity = 0.44;

    // Amber raking light that sweeps across the closed cover (beat 1), then settles as a side key.
    this.sweepLight = new THREE.DirectionalLight(0xffc989, 0);
    this.sweepLight.position.set(-8, 0.8, 2.4);
    this.scene.add(this.sweepLight);
    this.scene.add(this.sweepLight.target);
    // A narrow amber pool of light that travels across the cover (visible streak on leather + brass)
    this.sweepSpot = new THREE.SpotLight(0xffbf72, 0, 0, 0.3, 0.9, 2);
    this.sweepSpot.position.set(-2, 2.6, 6.8);
    this.scene.add(this.sweepSpot);
    this.scene.add(this.sweepSpot.target);

    // Warm key (shadow caster)
    this.keyLight = new THREE.DirectionalLight(0xfff0d6, 1.55);
    this.keyLight.position.set(-3.2, 3.6, 6.2);
    this.keyLight.castShadow = true;
    const ms = this.tier === 'desktop' ? 2048 : 1024;
    this.keyLight.shadow.mapSize.set(ms, ms);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 20;
    const d = 4.4;
    Object.assign(this.keyLight.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.012;
    this.keyLight.shadow.radius = 3.5;
    this.scene.add(this.keyLight);

    // Cool rims to separate gunmetal leather from the ground
    this.rimA = new THREE.DirectionalLight(0x9ebde2, 1.75);
    this.rimA.position.set(-4.5, 3.4, -4.0);
    this.scene.add(this.rimA);
    this.rimB = new THREE.DirectionalLight(0xa0c0e8, 1.5);
    this.rimB.position.set(5.0, 0.8, -3.0);
    this.scene.add(this.rimB);
    this.fill = new THREE.DirectionalLight(0xdbe0e9, 0.65);
    this.fill.position.set(2.8, -0.6, 5.0);
    this.scene.add(this.fill);
  }

  async loadEnvironment() {
    try {
      const exr = await new EXRLoader().loadAsync('./assets/hdri/studio_small_09_2k.exr');
      if (this.disposed) {
        exr.dispose();
        return;
      }
      const nextEnv = this.pmrem.fromEquirectangular(exr).texture;
      exr.dispose();
      if (this.envTex) this.envTex.dispose();
      this.envTex = nextEnv;
      this.scene.environment = nextEnv;
      this.canvas.dataset.environmentReady = 'true';
      this.renderOnce();
    } catch {
      // RoomEnvironment fallback stays active
    }
  }

  /* ---------------------------------------------------------------- */
  buildDossier() {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.aniso = aniso;

    const leather = TX.makeLeatherMaps(aniso);
    const brassMaps = TX.makeBrassMaps(aniso);
    const paperBaseCanvas = TX.makePaperBase(7);
    this.paperBaseCanvas = paperBaseCanvas;
    const paperBump = TX.finalizeTexture(TX.makePaperBump(), { srgb: false, aniso, repeat: [1.6, 2.3] });
    const paperBackTex = TX.finalizeTexture(paperBaseCanvas, { srgb: true, aniso });

    this.mats = {
      leather: new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: leather.map,
        normalMap: leather.normal,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughness: 0.58,
        metalness: 0.05,
        clearcoat: 0.15,
        clearcoatRoughness: 0.52,
      }),
      leatherRidge: new THREE.MeshPhysicalMaterial({
        color: 0x2a3140,
        normalMap: leather.normal,
        roughness: 0.42,
        metalness: 0.08,
        clearcoat: 0.3,
        clearcoatRoughness: 0.35,
      }),
      brass: new THREE.MeshStandardMaterial({
        color: 0xc0ac7c,
        metalness: 0.84,
        roughness: 0.53,
        roughnessMap: brassMaps.rough,
        normalMap: brassMaps.normal,
        normalScale: new THREE.Vector2(0.35, 0.35),
      }),
      felt: new THREE.MeshStandardMaterial({
        color: 0x131a2b,
        roughness: 0.98,
        metalness: 0,
        bumpMap: paperBump,
        bumpScale: 1.2,
      }),
      paperBack: new THREE.MeshStandardMaterial({
        map: paperBackTex,
        bumpMap: paperBump,
        bumpScale: 0.02,
        roughness: 0.92,
      }),
      paperEdge: new THREE.MeshStandardMaterial({ color: 0xe2dac4, roughness: 0.95 }),
    };

    // --- root hierarchy -------------------------------------------------
    this.root = new THREE.Group(); // pivot (tilt)
    this.scene.add(this.root);
    this.dossier = new THREE.Group();
    this.root.add(this.dossier);

    // soft contact shadow / stage glow ground
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sg = shadowCanvas.getContext('2d');
    const rg = sg.createRadialGradient(128, 128, 2, 128, 128, 120);
    rg.addColorStop(0, 'rgba(0,0,0,0.78)');
    rg.addColorStop(0.5, 'rgba(0,0,0,0.30)');
    rg.addColorStop(0.85, 'rgba(0,0,0,0.04)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = rg;
    sg.fillRect(0, 0, 256, 256);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    this.groundShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(8.6, 3.2),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    this.groundShadow.rotation.x = -Math.PI / 2;
    this.groundShadow.position.set(0, -2.05, -0.2);
    this.scene.add(this.groundShadow);

    // --- back board (right half, holds the pile) ------------------------
    const boardGeo = (() => {
      const shape = roundedRectShape(BW, BH, 0.09);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: BD - 0.02,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 3,
        curveSegments: 10,
      });
      g.translate(0, 0, -(BD - 0.02) / 2);
      return toCreasedNormals(g, 0.7);
    })();

    this.backBoard = new THREE.Mesh(boardGeo, this.mats.leather);
    this.backBoard.position.set(BW / 2, 0, 0);
    this.backBoard.castShadow = true;
    this.backBoard.receiveShadow = true;
    this.dossier.add(this.backBoard);

    const liningGeo = new THREE.PlaneGeometry(BW - 0.26, BH - 0.26);
    const mkLining = (side) => {
      const c = document.createElement('canvas');
      c.width = TX.LINING_W;
      c.height = TX.LINING_H;
      TX.paintLining(c.getContext('2d'), side, PAGE_UH, PAGE_Y, PITCH, PAGE_UW);
      const t = TX.finalizeTexture(c, { aniso });
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.98, metalness: 0, bumpMap: paperBump, bumpScale: 1.2 });
    };
    const backLining = new THREE.Mesh(liningGeo, mkLining('right'));
    this.backLining = backLining;
    backLining.position.set(BW / 2, 0, BD / 2 + 0.002);
    backLining.receiveShadow = true;
    this.dossier.add(backLining);
    this.addHairlineFrame(this.dossier, BW / 2, 0, BD / 2 + 0.004, BW - 0.22, BH - 0.22, false);
    this.addCornerCaps(this.dossier, BW / 2, 0, BD / 2 + 0.004, 1);

    // --- hinged cover (becomes the left board) --------------------------
    this.zp = 0.085;
    this.coverPivot = new THREE.Group();
    this.coverPivot.position.set(0, 0, this.zp);
    this.dossier.add(this.coverPivot);

    const coverBoard = new THREE.Mesh(boardGeo, this.mats.leather);
    coverBoard.position.set(BW / 2, 0, this.zp);
    coverBoard.castShadow = true;
    coverBoard.receiveShadow = true;
    this.coverPivot.add(coverBoard);

    // outer face (local +z)
    const outerZ = this.zp + BD / 2 + 0.002;
    this.addEmbossFrame(this.coverPivot, BW / 2, 0, outerZ, BW - 0.34, BH - 0.34);
    this.addHairlineFrame(this.coverPivot, BW / 2, 0, outerZ + 0.006, BW - 0.5, BH - 0.5, true);
    this.addCornerCaps(this.coverPivot, BW / 2, 0, outerZ + 0.004, 1);

    // label plate
    const plateCanvas = document.createElement('canvas');
    plateCanvas.width = 1024;
    plateCanvas.height = 400;
    TX.paintPlate(plateCanvas.getContext('2d'), 1024, 400);
    const plateTex = TX.finalizeTexture(plateCanvas, { aniso });
    const plateMat = new THREE.MeshStandardMaterial({
      map: plateTex,
      metalness: 0.5,
      roughness: 0.42,
      normalMap: brassMaps.normal,
      normalScale: new THREE.Vector2(0.15, 0.15),
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(PLATE_W, PLATE_H, 0.03), [
      this.mats.brass,
      this.mats.brass,
      this.mats.brass,
      this.mats.brass,
      plateMat,
      this.mats.brass,
    ]);
    plate.position.set(BW / 2, 0.82, outerZ + 0.016);
    plate.castShadow = true;
    this.coverPivot.add(plate);
    this.plate = plate;
    this.plateTexW = 1024;

    // cover HELD stamp (crimson, printed on a transparent decal)
    const stampCanvas = document.createElement('canvas');
    stampCanvas.width = 1536;
    stampCanvas.height = 768;
    stampCanvas.getContext('2d').scale(2, 2);
    TX.drawStamp(stampCanvas.getContext('2d'), 'cover-stamp', 'HELD', 384, 192, 620, 250, 0, 1, 190);
    const stampTex = TX.finalizeTexture(stampCanvas, { aniso });
    const stamp = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.75),
      new THREE.MeshStandardMaterial({
        map: stampTex,
        transparent: true,
        roughness: 0.5,
        metalness: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    stamp.position.set(BW / 2 + 0.1, -0.78, outerZ + 0.01);
    stamp.rotation.z = -0.13;
    this.coverPivot.add(stamp);

    // amber raking-light sheen that sweeps the closed cover (additive; hidden once the cover opens)
    this.sheenMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPos: { value: -0.5 }, uStr: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform float uPos; uniform float uStr;
        void main(){
          float d = vUv.x * 0.85 + vUv.y * 0.32;
          float band = exp(-pow((d - uPos) * 4.2, 2.0));
          float core = exp(-pow((d - uPos) * 11.0, 2.0));
          float edge = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x) * smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.97, vUv.y);
          vec3 c = vec3(1.0, 0.70, 0.36) * (band * 0.16 + core * 0.30) * edge;
          gl_FragColor = vec4(c * uStr, 1.0);
        }`,
    });
    this.sheen = new THREE.Mesh(new THREE.PlaneGeometry(BW - 0.3, BH - 0.3), this.sheenMat);
    this.sheen.position.set(BW / 2, 0, outerZ + 0.05);
    this.sheen.renderOrder = 5;
    this.coverPivot.add(this.sheen);

    // latch tab on the cover fore-edge
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.56, 0.05), this.mats.brass);
    latch.position.set(BW - 0.02, -0.05, outerZ + 0.03);
    latch.castShadow = true;
    this.coverPivot.add(latch);
    const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 20), this.mats.brass);
    stud.rotation.x = Math.PI / 2;
    stud.position.set(BW - 0.07, -0.05, outerZ + 0.065);
    this.coverPivot.add(stud);

    // inner face of the cover (local -z): felt lining + brass hairline + corner caps
    const innerZ = this.zp - BD / 2 - 0.002;
    this.coverInner = new THREE.Group();
    this.coverInner.position.set(BW / 2, 0, innerZ);
    this.coverInner.rotation.y = Math.PI;
    this.coverPivot.add(this.coverInner);
    const coverLining = new THREE.Mesh(liningGeo, mkLining('left'));
    this.coverLining = coverLining;
    coverLining.receiveShadow = true;
    this.coverInner.add(coverLining);
    this.addHairlineFrame(this.coverInner, 0, 0, 0.002, BW - 0.22, BH - 0.22, false);
    this.addCornerCaps(this.coverInner, 0, 0, 0.002, 1);

    // spine (flexes from closed gusset to flat hinge)
    this.spine = new THREE.Mesh(new THREE.BoxGeometry(0.16, BH - 0.04, 1), this.mats.leatherRidge);
    this.spine.castShadow = true;
    this.dossier.add(this.spine);
    this.spineStraps = [];
    [-1.15, 0, 1.15].forEach((y) => {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 1), this.mats.brass);
      s.position.y = y;
      s.castShadow = true;
      this.dossier.add(s);
      this.spineStraps.push(s);
    });

    // --- pages (sections) -----------------------------------------------
    this.pages = [];
    this.tabCanvases = [];
    const tabShape = new THREE.Shape();
    tabShape.moveTo(-TAB_UW / 2, 0);
    tabShape.lineTo(TAB_UW / 2, 0);
    tabShape.lineTo(TAB_UW / 2 - 0.035, TAB_UH);
    tabShape.lineTo(-TAB_UW / 2 + 0.035, TAB_UH);
    tabShape.closePath();

    TX.SECTIONS.forEach((sec, i) => {
      const group = new THREE.Group();
      this.dossier.add(group);

      const pc = document.createElement('canvas');
      pc.width = TX.PAGE_W;
      pc.height = TX.PAGE_H;
      const pTex = TX.finalizeTexture(pc, { aniso });
      const front = new THREE.MeshStandardMaterial({
        map: pTex,
        bumpMap: this.mats.paperBack.bumpMap,
        bumpScale: 0.02,
        roughness: 0.92,
        metalness: 0,
        emissive: 0x2c2a24,
        emissiveMap: pTex,
      });
      const geo = new THREE.BoxGeometry(PAGE_UW, PAGE_UH, 0.012, 10, 14, 1);
      const pos = geo.attributes.position;
      const bowAmp = 0.008 + 0.003 * (i % 2);
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k);
        const y = pos.getY(k);
        const nx = (2 * x) / PAGE_UW;
        const ny = (2 * y) / PAGE_UH;
        pos.setZ(k, pos.getZ(k) + bowAmp * (1 - nx * nx) + 0.006 * ny * ny);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, [
        this.mats.paperEdge,
        this.mats.paperEdge,
        this.mats.paperEdge,
        this.mats.paperEdge,
        front,
        this.mats.paperBack,
      ]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      // tab
      const tc = document.createElement('canvas');
      tc.width = TX.TAB_W;
      tc.height = TX.TAB_H;
      const tTex = TX.finalizeTexture(tc, { aniso });
      const tabGeo = new THREE.ExtrudeGeometry(tabShape, {
        depth: 0.008,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 1,
      });
      tabGeo.translate(0, 0, -0.004);
      // normalised UVs for the tab label
      const tp = tabGeo.attributes.position;
      const tuv = tabGeo.attributes.uv;
      for (let k = 0; k < tp.count; k++) {
        tuv.setXY(k, (tp.getX(k) + TAB_UW / 2) / TAB_UW, tp.getY(k) / TAB_UH);
      }
      const tabMat = new THREE.MeshStandardMaterial({ map: tTex, roughness: 0.5, metalness: 0.35 });
      const tabSide = new THREE.MeshStandardMaterial({ color: 0x2a303d, roughness: 0.5, metalness: 0.4 });
      const tab = new THREE.Mesh(tabGeo, [tabMat, tabSide]);
      const tabOff = (i % 2 === 0 ? -1 : 1) * 0.07;
      tab.position.set(tabOff, PAGE_UH / 2 - 0.001, 0.003);
      tab.castShadow = true;
      group.add(tab);

      const page = {
        key: sec.key,
        index: i,
        group,
        mesh,
        tab,
        canvas: pc,
        tex: pTex,
        tabCanvas: tc,
        tabTex: tTex,
        label: sec.tab,
        u: 0,
        k: 1,
        tk: 1,
      };
      this.pages.push(page);
    });

    // --- closing route slip -----------------------------------------------
    this.slipK = 1;
    this.slipCanvas = document.createElement('canvas');
    this.slipCanvas.width = TX.ROUTE_W;
    this.slipCanvas.height = TX.ROUTE_H;
    this.slipTex = TX.finalizeTexture(this.slipCanvas, { aniso });
    this.slipMat = new THREE.MeshStandardMaterial({
      map: this.slipTex,
      roughness: 0.55,
      metalness: 0.15,
      transparent: true,
      opacity: 0,
    });
    this.slip = new THREE.Mesh(new THREE.BoxGeometry(SLIP_W, SLIP_H, 0.02), [
      this.mats.brass,
      this.mats.brass,
      this.mats.brass,
      this.mats.brass,
      this.slipMat,
      this.mats.felt,
    ]);
    this.slip.position.set(0, SLIP_Y, 0.07);
    this.slip.castShadow = true;
    this.slip.receiveShadow = true;
    this.slip.visible = false;
    this.dossier.add(this.slip);

    this.repaintAll(true);
  }

  addHairlineFrame(parent, cx, cy, z, w, h, withRidge) {
    const outer = roundedRectShape(w, h, 0.05);
    const inner = roundedRectShape(w - 0.016, h - 0.016, 0.045);
    outer.holes.push(new THREE.Path(inner.getPoints(16).reverse()));
    const geo = new THREE.ExtrudeGeometry(outer, { depth: 0.006, bevelEnabled: false, curveSegments: 12 });
    const m = new THREE.Mesh(geo, this.mats.brass);
    m.position.set(cx, cy, z);
    parent.add(m);
    return m;
  }

  addEmbossFrame(parent, cx, cy, z, w, h) {
    const outer = roundedRectShape(w, h, 0.07);
    const inner = roundedRectShape(w - 0.09, h - 0.09, 0.06);
    outer.holes.push(new THREE.Path(inner.getPoints(16).reverse()));
    const geo = toCreasedNormals(
      new THREE.ExtrudeGeometry(outer, {
        depth: 0.012,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
        curveSegments: 12,
      }),
      0.6
    );
    const m = new THREE.Mesh(geo, this.mats.leatherRidge);
    m.position.set(cx, cy, z);
    m.castShadow = true;
    parent.add(m);
  }

  addCornerCaps(parent, cx, cy, z) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.42, 0);
    s.lineTo(0.42, 0.055);
    s.lineTo(0.055, 0.42);
    s.lineTo(0, 0.42);
    s.closePath();
    const geo = toCreasedNormals(
      new THREE.ExtrudeGeometry(s, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
      }),
      0.7
    );
    const hw = BW / 2 - 0.012;
    const hh = BH / 2 - 0.012;
    [
      [-hw, -hh, 0],
      [hw, -hh, Math.PI / 2],
      [hw, hh, Math.PI],
      [-hw, hh, -Math.PI / 2],
    ].forEach(([x, y, rot]) => {
      const m = new THREE.Mesh(geo, this.mats.brass);
      m.position.set(cx + x, cy + y, z);
      m.rotation.z = rot;
      m.castShadow = true;
      parent.add(m);
    });
  }

  /* ---------------------------------------------------------------- */
  bindEvents() {
    this._onResize = () => {
      if (this.disposed) return;
      this.requestRender();
    };
    this._onPointerMove = (e) => {
      if (this.reducedMotion || this.isStacked()) return;
      const w = window.innerWidth || 1440;
      const h = window.innerHeight || 900;
      this.pointer.tx = (e.clientX / w - 0.5) * 2;
      this.pointer.ty = (e.clientY / h - 0.5) * 2;
      this.requestRender();
    };
    this._onPointerLeave = () => {
      this.pointer.tx = 0;
      this.pointer.ty = 0;
      this.requestRender();
    };
    window.addEventListener('resize', this._onResize);
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    document.addEventListener('pointerleave', this._onPointerLeave, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._onResize());
      this._ro.observe(this.canvas);
    }
  }

  setFilmTime(t) {
    this.filmT = Math.max(0, Math.min(FILM_TOTAL_SECONDS, t));
  }

  setFilmProgress(p) {
    this.setFilmTime(clamp01(p) * FILM_TOTAL_SECONDS);
  }

  setScrollProgress(p) {
    const progress = clamp01(p);
    if (progress !== this.scrollProgress) {
      this.scrollProgress = progress;
      this.requestRender();
    }
  }

  /* ---------------------------------------------------------------- */
  /* State helpers                                                     */
  /* ---------------------------------------------------------------- */
  pageEnd(i) {
    return { x: (i - 2) * PITCH, y: PAGE_Y - 0.012 * (i - 2) * (i - 2), z: 0.075 + i * 0.004 };
  }

  activeIndex(t) {
    if (t < TIMES.slideStart) return -1;
    if (t < 4.05) return Math.min(4, Math.floor((t - TIMES.slideStart) / TIMES.slideStep));
    if (t < TIMES.zoomOut) return 3;
    return 4;
  }

  /** Camera framing for time t. Returns {x, y, z, yaw, pitch, pivotX, open} */
  computeCamera(t) {
    const asp = this.camera.aspect;
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const visH = (z) => 2 * z * tanH;
    const visW = (z) => visH(z) * asp;
    const fitZ = (wU, hU, fW, fH) => Math.max(wU / (fW * asp * 2 * tanH), hU / (fH * 2 * tanH));
    const frame = (cx, cy, z, fx = 0.5, fy = 0.5) => ({
      x: cx + (0.5 - fx) * visW(z),
      y: cy + (fy - 0.5) * visH(z),
      z,
    });
    const mix = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) });

    const stacked = this.isStacked();
    const open = smooth((t - TIMES.openStart) / TIMES.openLen);
    const u = smooth((t - TIMES.openStart) / 1.3);

    const closed = stacked
      ? frame(BW / 2, 0, fitZ(2.9, 3.12, 0.93, 0.9), 0.5, 0.5)
      : frame(BW / 2, 0, fitZ(3.1, 3.3, 0.8, 0.76), 0.5, 0.54);
    let cam;
    let zoom = 0;
    if (!stacked) {
      // desktop / tablet: spread sits right of the left text column
      const vw = window.innerWidth || 1440;
      const leftPx = Math.min(360, vw * 0.27 + 40);
      const regionW = Math.max(300, vw - leftPx - 14);
      const f = regionW / vw;
      const fx = (leftPx + regionW / 2) / vw;
      const zWide = 5.98 / (f * asp * 2 * tanH);
      const wide = frame(0, 0.1, zWide, fx, 0.52);
      cam = mix(closed, wide, u);
      const zoomIn = smooth((t - TIMES.zoomIn) / 0.65);
      const zoomOut = smooth((t - TIMES.zoomOut) / 0.65);
      zoom = zoomIn * (1 - zoomOut);
      const zp = frame(this.pageEnd(3).x, PAGE_Y + 0.08, fitZ(PAGE_UW + 0.2, PAGE_UH + TAB_UH, 0.62, 0.72), 0.5, 0.5);
      cam = mix(cam, zp, zoom);
    } else {
      // stacked / mobile: crop to the active section instead of shrinking the whole spread
      const zFocus = fitZ(PAGE_UW + 0.06, PAGE_UH + TAB_UH + 0.04, 0.94, 0.94);
      // the crop dwells on each section while it lands, then glides to the next
      const rawF = clamp01((t - (TIMES.slideStart + 0.3)) / (TIMES.slideStep * 4)) * 4;
      const baseF = Math.min(3, Math.floor(rawF));
      const idxF = rawF >= 4 ? 4 : baseF + smooth(smooth(rawF - baseF));
      const focusX = (idxF2) => (idxF2 - 2) * PITCH;
      // follow the section while it is still sliding out of the pocket (so the crop never shows half a page)
      const pagePosX = (k) => lerp(BW / 2, this.pageEnd(k).x, easeOutCubic((t - (TIMES.slideStart + TIMES.slideStep * k)) / TIMES.slideLen));
      const followX = () => {
        if (rawF >= 4) return pagePosX(4);
        return lerp(pagePosX(baseF), pagePosX(baseF + 1), smooth(smooth(rawF - baseF)));
      };
      const openMix = u;
      let fxWorld = lerp(BW / 2, followX(), smooth((t - TIMES.openStart) / 0.9));
      let fyWorld = lerp(0, PAGE_Y + 0.08, openMix);
      let z = lerp(closed.z, zFocus, openMix);
      if (t >= 4.0) {
        const toC = smooth((t - 4.0) / 0.6);
        fxWorld = lerp(focusX(4), focusX(3), toC);
      }
      if (t >= TIMES.routeStart - 0.3) {
        const routeP = clamp01((t - TIMES.routeStart) / TIMES.routeLen);
        const toRoute = smooth((t - (TIMES.routeStart - 0.3)) / 0.5);
        const nodeX = (px) => (px / TX.ROUTE_W - 0.5) * SLIP_W;
        const toRouteEnd = smooth((t - (TIMES.routeStart + TIMES.routeLen)) / 0.6);
        const routeAmt = toRoute * (1 - toRouteEnd);
        const zRoute = zFocus * 1.8;
        const halfVis = (visW(zRoute) / 2) * 0.96;
        const headX = Math.max(-SLIP_W / 2 + halfVis, Math.min(SLIP_W / 2 - halfVis, lerp(nodeX(150), nodeX(1760), routeP)));
        const routeX = lerp(focusX(3), headX, toRoute);
        fxWorld = lerp(routeX, focusX(4), toRouteEnd);
        fyWorld = lerp(PAGE_Y + 0.08, SLIP_Y + 0.3, routeAmt);
        z = lerp(zFocus, zRoute, routeAmt);
      }
      cam = { x: fxWorld, y: fyWorld, z };
      zoom = 0;
    }

    // slow push-in while the dossier is still closed
    cam.z *= lerp(stacked ? 1.025 : 1.06, 1.0, smooth(t / 2.0));
    const yaw = lerp(stacked ? -0.2 : -0.34, stacked ? -0.03 : -0.05, u) * (1 - zoom * 0.7);
    const pitch = lerp(0.1, 0.05, u);
    return { ...cam, yaw, pitch, open, pivotX: lerp(BW / 2, 0, open), zoom };
  }

  /* ---------------------------------------------------------------- */
  repaintAll(force = false) {
    const t = this.filmT;
    const active = this.activeIndex(t);
    // compliance rows land one at a time (final values only; alpha fade, no count-up)
    const rows = [0, 1, 2, 3, 4].map((k) => {
      const a = clamp01((t - (TIMES.rowStart + TIMES.rowStep * k)) / TIMES.rowLen);
      return Math.round(a * 24) / 24;
    });
    const decision = Math.round(clamp01((t - TIMES.decisionStart) / TIMES.decisionLen) * 10) / 10;
    const routeP = Math.round(clamp01((t - TIMES.routeStart) / TIMES.routeLen) * 90) / 90;

    this.pages.forEach((p, i) => {
      const sig =
        p.key === 'compliance' ? rows.join(',') : p.key === 'closing' ? String(decision) : 'static';
      if (force || this._painted['p' + i] !== sig) {
        this._painted['p' + i] = sig;
        TX.paintPage(p.canvas.getContext('2d'), p.key, { rows, decision }, this.paperBaseCanvas, p.k);
        p.tex.needsUpdate = true;
      }
      const tsig = (i === active ? 'a' : 'n') + p.tk;
      if (force || this._painted['t' + i] !== tsig) {
        this._painted['t' + i] = tsig;
        TX.paintTab(p.tabCanvas.getContext('2d'), p.label, i === active, p.tk);
        p.tabTex.needsUpdate = true;
      }
    });
    const rsig = routeP + ':' + this.slipK;
    if (force || this._painted.route !== rsig) {
      this._painted.route = rsig;
      TX.paintRoute(this.slipCanvas.getContext('2d'), routeP, this.slipK);
      this.slipTex.needsUpdate = true;
    }
  }

  /**
   * Resolution follows rendered size: textures are re-rasterised so that texel:pixel stays near
   * 1.25:1 (crisp text at the wide settled framing, higher detail at the compliance zoom).
   */
  _pickK(R, texW, cur, buckets) {
    const dpr = this.renderer.getPixelRatio();
    const want = Math.max(buckets[0], Math.min(buckets[buckets.length - 1], (1.3 * R * dpr) / texW));
    if (cur && Math.abs(want / cur - 1) < 0.3) return cur;
    return buckets.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  }

  _projWidth(obj, halfW) {
    const rect = this.canvas.getBoundingClientRect();
    const a = new THREE.Vector3(-halfW, 0, 0);
    const b = new THREE.Vector3(halfW, 0, 0);
    obj.localToWorld(a);
    obj.localToWorld(b);
    a.project(this.camera);
    b.project(this.camera);
    return Math.hypot((b.x - a.x) * 0.5 * rect.width, (b.y - a.y) * 0.5 * rect.height);
  }

  _updateQuality() {
    this.camera.updateMatrixWorld(true);
    this.root.updateMatrixWorld(true);
    this.pages.forEach((p) => {
      if (!p.group.visible || p.u < 0.02) return;
      const R = this._projWidth(p.mesh, PAGE_UW / 2);
      const k = this._pickK(R, TX.PAGE_W, p.k, [0.5, 0.7, 1, 1.4]);
      if (k !== p.k) {
        p.k = k;
        p.canvas.width = Math.round(TX.PAGE_W * k);
        p.canvas.height = Math.round(TX.PAGE_H * k);
        const old = p.tex;
        p.tex = TX.finalizeTexture(p.canvas, { aniso: this.aniso });
        p.mesh.material[4].map = p.tex;
        p.mesh.material[4].emissiveMap = p.tex;
        old.dispose();
        this._painted['p' + p.index] = null;
      }
      const tk = this._pickK(this._projWidth(p.tab, TAB_UW / 2), TX.TAB_W, p.tk, [0.5, 0.75, 1, 1.5]);
      if (tk !== p.tk) {
        p.tk = tk;
        p.tabCanvas.width = Math.round(TX.TAB_W * tk);
        p.tabCanvas.height = Math.round(TX.TAB_H * tk);
        const old = p.tabTex;
        p.tabTex = TX.finalizeTexture(p.tabCanvas, { aniso: this.aniso });
        p.tab.material[0].map = p.tabTex;
        old.dispose();
        this._painted['t' + p.index] = null;
      }
    });
    if (this.slip.visible) {
      const sk = this._pickK(this._projWidth(this.slip, SLIP_W / 2), TX.ROUTE_W, this.slipK, [0.4, 0.55, 0.75, 1]);
      if (sk !== this.slipK) {
        this.slipK = sk;
        this.slipCanvas.width = Math.round(TX.ROUTE_W * sk);
        this.slipCanvas.height = Math.round(TX.ROUTE_H * sk);
        const old = this.slipTex;
        this.slipTex = TX.finalizeTexture(this.slipCanvas, { aniso: this.aniso });
        this.slipMat.map = this.slipTex;
        old.dispose();
        this._painted.route = null;
      }
    }
    this.repaintAll();
  }

  updatePose(dt) {
    const t = this.filmT;
    const cam = this.computeCamera(t);

    // pointer easing
    const k = 1 - Math.pow(0.001, dt);
    this.pointer.x += (this.pointer.tx - this.pointer.x) * Math.min(1, k * 2.5);
    this.pointer.y += (this.pointer.ty - this.pointer.y) * Math.min(1, k * 2.5);

    const s = this.scrollProgress;
    // pivot + tilt
    this.root.position.set(cam.pivotX, 0, 0);
    this.dossier.position.set(-cam.pivotX, 0, 0);
    this.root.rotation.set(
      cam.pitch * 0.9 + this.pointer.y * 0.07 + s * 0.28,
      cam.yaw + this.pointer.x * 0.16 + s * 0.12,
      0
    );
    // slow idle drift while the cover is closed
    if (!this.reducedMotion && t < TIMES.openStart) {
      this.root.rotation.y += Math.sin(t * 0.9) * 0.025;
    }

    // cover opens about the spine: swings toward the camera and lands flat on the left
    const open = cam.open;
    this.coverPivot.rotation.y = -open * Math.PI;

    // spine flexes
    const sd = lerp(0.215, 0.085, open);
    const sz = lerp(this.zp, 0, open);
    this.spine.scale.z = sd;
    this.spine.position.z = sz;
    this.spineStraps.forEach((m) => {
      m.scale.z = sd + 0.012;
      m.position.z = sz;
    });

    // pages slide out of the pocket in order
    const pile = { x: BW / 2, y: -0.06 };
    this.pages.forEach((p, i) => {
      const end = this.pageEnd(i);
      const start = { x: pile.x, y: pile.y, z: 0.056 + (4 - i) * 0.0125 };
      const u = easeOutCubic((t - (TIMES.slideStart + TIMES.slideStep * i)) / TIMES.slideLen);
      p.u = u;
      const lift = Math.sin(Math.PI * u) * 0.38;
      const explode = s * 0.1 * (i + 1);
      p.group.position.set(
        lerp(start.x, end.x, u),
        lerp(start.y, end.y, u),
        lerp(start.z, end.z, u) + lift + explode
      );
      p.group.rotation.set(-0.22 * Math.sin(Math.PI * u), 0, (2 - i) * 0.012 * u);
      // page visible only once the cover is opening (it is hidden under the cover otherwise)
      p.group.visible = t >= TIMES.openStart - 0.05;
    });

    // route slip
    const fade = smooth((t - TIMES.routeFade) / 0.5);
    this.slip.visible = fade > 0.001;
    this.slipMat.opacity = fade;
    this.slip.position.y = lerp(SLIP_Y - 0.12, SLIP_Y, fade);
    this.slip.position.z = 0.07 + s * 0.05;

    // lighting
    const sweep = clamp01(t / 2.2);
    const sweepEnv = Math.sin(Math.PI * clamp01((t - 0.1) / 2.1));
    this.sweepLight.position.set(lerp(-9, 8, sweep), 0.9, 2.6);
    this.sweepLight.target.position.set(BW / 2, 0, 0);
    this.sweepLight.intensity = this.reducedMotion ? 0 : 1.6 * sweepEnv;
    this.sheenMat.uniforms.uPos.value = lerp(-0.25, 1.35, smooth((t - 0.1) / 2.0));
    this.sheenMat.uniforms.uStr.value = this.reducedMotion ? 0 : sweepEnv * 1.25;
    this.sheen.visible = t < TIMES.openStart + 0.3 && !this.reducedMotion;
    const spotX = lerp(-1.0, 4.0, sweep);
    this.sweepSpot.target.position.set(spotX, lerp(1.1, -0.9, sweep), 0.2);
    this.sweepSpot.position.set(spotX * 0.5 - 2.2, 2.8, 6.8);
    this.sweepSpot.intensity = this.reducedMotion ? 0 : 150 * sweepEnv;
    this.keyLight.intensity = lerp(0.8, 2.0, smooth((t - 1.6) / 1.2));

    // ground shadow follows the pivot
    this.groundShadow.position.x = 0;
    const shK = this.isStacked() ? 0.4 : 1;
    this.groundShadow.scale.set(lerp(0.55, 1.0, open) * shK, shK, 1);
    this.groundShadow.position.x = lerp(BW / 2, 0, open);
    this.groundShadow.visible = !this.auditMode;

    // camera
    this.camera.position.set(cam.x, cam.y, cam.z);
    this.camera.lookAt(cam.x, cam.y, 0);
    this._updateQuality();
  }

  /* ---------------------------------------------------------------- */
  getProjectedBounds() {
    if (!this.root || !this.camera) return null;
    this.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.canvas.getBoundingClientRect();
    const cw = rect.width || window.innerWidth;
    const ch = rect.height || window.innerHeight;
    const box = new THREE.Box3();
    this.dossier.children.forEach((c) => {
      if (c.visible !== false && c !== this.groundShadow) box.expandByObject(c);
    });
    if (box.isEmpty()) return null;
    const pts = [];
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
      }
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      p.project(this.camera);
      const sx = (p.x * 0.5 + 0.5) * cw + rect.left;
      const sy = (-p.y * 0.5 + 0.5) * ch + rect.top;
      minX = Math.min(minX, sx);
      maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy);
      maxY = Math.max(maxY, sy);
    }
    return { left: minX, right: maxX, top: minY, bottom: maxY };
  }

  /** Screen rectangles (CSS px) of the dossier's printed content: pages, tabs, plate, stamp, route slip. */
  getContentBounds() {
    this.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.canvas.getBoundingClientRect();
    const out = [];
    const box = new THREE.Box3();
    const add = (name, obj) => {
      if (!obj || !obj.visible) return;
      box.setFromObject(obj);
      if (box.isEmpty()) return;
      let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const v = new THREE.Vector3(x, y, z).project(this.camera);
        const sx = (v.x * 0.5 + 0.5) * rect.width + rect.left;
        const sy = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
        l = Math.min(l, sx); r = Math.max(r, sx); t = Math.min(t, sy); b = Math.max(b, sy);
      }
      out.push({ name, left: l, right: r, top: t, bottom: b });
    };
    this.pages.forEach((p) => {
      if (p.group.visible && p.u > 0.02) {
        add(`page:${p.key}`, p.mesh);
        add(`tab:${p.key}`, p.tab);
      }
    });
    if (this.slip.visible && this.slipMat.opacity > 0.05) add('route', this.slip);
    const closed = Math.abs(this.coverPivot.rotation.y) < 0.05;
    if (closed) {
      add('plate', this.plate);
      add('stamp', this.coverPivot.children.find((c) => c.geometry && c.geometry.parameters && c.geometry.parameters.width === 1.5 && c.geometry.parameters.height === 0.75));
    }
    return out;
  }

  /**
   * Legibility audit: rendered pixel size of the smallest text on each visible surface.
   * scale = rendered CSS px per texture px (measured from projected edge midpoints).
   */
  getLegibility() {
    this.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.canvas.getBoundingClientRect();
    const cw = rect.width;
    const ch = rect.height;
    const proj = (obj, lx, ly) => {
      const v = new THREE.Vector3(lx, ly, 0.006);
      obj.localToWorld(v);
      v.project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * cw, y: (-v.y * 0.5 + 0.5) * ch, z: v.z };
    };
    const inView = (p) => p.x > -1 && p.x < cw + 1 && p.y > -1 && p.y < ch + 1;
    const out = [];
    const measure = (name, obj, halfW, texW, texKey, opacity = 1, settleU = 1) => {
      if (!obj.visible || opacity < 0.9 || settleU < 0.97) return;
      const a = proj(obj, -halfW, 0);
      const b = proj(obj, halfW, 0);
      const scale = Math.hypot(b.x - a.x, b.y - a.y) / texW;
      const log = TX.FONT_LOG.get(texKey);
      const inFrame = inView({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      out.push({
        surface: name,
        scale: Number(scale.toFixed(4)),
        inFrame,
        minFontPx: log ? Number((log.min * scale).toFixed(2)) : null,
        minText: log ? log.minText : null,
        figMinPx: log && log.figMin < Infinity ? Number((log.figMin * scale).toFixed(2)) : null,
        figText: log ? log.figText : null,
      });
    };
    this.pages.forEach((p) => {
      measure(`page:${p.key}`, p.mesh, PAGE_UW / 2, TX.PAGE_W, `page:${p.key}`, 1, p.u);
      measure(`tab:${p.key}`, p.tab, TAB_UW / 2, TX.TAB_W, 'tab', 1, p.u);
    });
    measure('route', this.slip, SLIP_W / 2, TX.ROUTE_W, 'route', this.slipMat.opacity);
    const openU = this.coverPivot ? Math.abs(this.coverPivot.rotation.y) / Math.PI : 0;
    measure('lining:right', this.backLining, (BW - 0.26) / 2, TX.LINING_W, 'lining', 1, openU);
    measure('lining:left', this.coverLining, (BW - 0.26) / 2, TX.LINING_W, 'lining', 1, openU);
    return out;
  }

  /** Screen rectangles (CSS px) of every figure the dossier currently shows. */
  getFigureRects() {
    this.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.canvas.getBoundingClientRect();
    const out = [];
    const toScreen = (obj, lx, ly) => {
      const v = new THREE.Vector3(lx, ly, 0.006);
      obj.localToWorld(v);
      v.project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * rect.width + rect.left, y: (-v.y * 0.5 + 0.5) * rect.height + rect.top };
    };
    const add = (surface, obj, texW, texH, uw, uh, list) => {
      (list || []).forEach((r) => {
        const a = toScreen(obj, (r.x / texW - 0.5) * uw, (0.5 - r.y / texH) * uh);
        const b = toScreen(obj, ((r.x + r.w) / texW - 0.5) * uw, (0.5 - (r.y + r.h) / texH) * uh);
        out.push({
          surface,
          text: r.text,
          left: Math.min(a.x, b.x),
          right: Math.max(a.x, b.x),
          top: Math.min(a.y, b.y),
          bottom: Math.max(a.y, b.y),
        });
      });
    };
    this.pages.forEach((p) => {
      if (!p.group.visible || p.u < 0.97) return;
      add(`page:${p.key}`, p.mesh, TX.PAGE_W, TX.PAGE_H, PAGE_UW, PAGE_UH, TX.FIG_RECTS.get(`page:${p.key}`));
    });
    if (this.slip.visible && this.slipMat.opacity > 0.9) {
      add('route', this.slip, TX.ROUTE_W, TX.ROUTE_H, SLIP_W, SLIP_H, TX.FIG_RECTS.get('route'));
    }
    return out;
  }

  getFigureTexts() {
    return Array.from(TX.FIGURE_TEXTS);
  }

  /** Render once and return the alpha mask of the 3D object (ground shadow hidden) as a 2D canvas. */
  getObjectMaskCanvas() {
    this.auditMode = true;
    this.renderOnce();
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    c.getContext('2d').drawImage(this.canvas, 0, 0);
    this.auditMode = false;
    return c;
  }

  /* ---------------------------------------------------------------- */
  _syncCanvasSize() {
    if (this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || window.innerWidth));
    const h = Math.max(200, Math.round(rect.height || window.innerHeight));
    if (w !== this._lastW || h !== this._lastH) {
      this._lastW = w;
      this._lastH = h;
      this.tier = this.detectTier();
      this.camera.aspect = w / h;
      this.camera.fov = this.isStacked() ? 37 : 29;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }
  }

  renderOnce() {
    if (this.disposed) return;
    this._syncCanvasSize();
    const now = performance.now();
    this.updatePose(Math.max(0.016, Math.min(0.05, (now - this._lastTick) * 0.001)));
    this._lastTick = now;
    this.renderer.render(this.scene, this.camera);
    this.renderCount++;
  }

  requestRender() {
    if (this.disposed || this.playing || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      if (this.playing) return;
      this.renderOnce();
      const { x, y, tx, ty } = this.pointer;
      if (Math.abs(x - tx) + Math.abs(y - ty) > 0.002) this.requestRender();
    });
  }

  dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointermove', this._onPointerMove);
    document.removeEventListener('pointerleave', this._onPointerLeave);
    if (this._ro) this._ro.disconnect();
    if (this.envTex) this.envTex.dispose();
    if (this.pmrem) this.pmrem.dispose();
    this.renderer.dispose();
  }
}
