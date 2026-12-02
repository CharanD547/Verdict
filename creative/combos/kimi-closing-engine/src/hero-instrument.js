import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createAnodizedGunmetalMaps,
  createBrushedBrassMaps,
  createBrushedSteelMaps,
  createDiamondKnurlMaps,
  createSleeveScaleMaps,
  createThimbleScaleMaps,
  createDialFaceMaps,
  createPlaqueMaps,
} from './hero-textures.js';

/**
 * Subtle Fresnel Contour + Scan Reveal Shader (refined champagne/steel rim so dark gunmetal reads cleanly on #090b10)
 */
function createScanOutlineMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#c9b68a') },
      uRim: { value: new THREE.Color('#7ca3d4') },
      uTime: { value: 0 },
      uScanLevel: { value: 0.0 },
      uScanWidth: { value: 0.42 },
      uOpacity: { value: 0.0 },
      uHover: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uRim;
      uniform float uTime;
      uniform float uScanLevel;
      uniform float uScanWidth;
      uniform float uOpacity;
      uniform float uHover;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      void main() {
        float dist = abs(vWorldPos.y - uScanLevel);
        float band = 1.0 - smoothstep(0.0, uScanWidth * 0.55, dist);
        float fresnel = pow(1.0 - max(dot(normalize(vNormalW), normalize(vViewDir)), 0.0), 3.4);
        vec3 col = mix(uRim, uColor, band * 0.65 + uHover * 0.35);
        float alpha = (band * 0.28 + fresnel * (0.14 + uHover * 0.32)) * uOpacity;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
}

export class ClosingInstrumentScene {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.tier = opts.tier || this.detectTier();
    this.reducedMotion = Boolean(opts.reducedMotion);
    this.onReady = opts.onReady || (() => {});

    this.disposed = false;
    this.pointer = { tx: 0, ty: 0, x: 0, y: 0, hover: 0, targetHover: 0 };
    this.filmProgress = this.reducedMotion ? 1.0 : 0.0;
    this.scrollProgress = 0.0;
    this.clock = new THREE.Clock();
    this.rafId = null;
    this.renderCount = 0;

    this.initRenderer();
    this.initScene();
    this.buildInstrument();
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

  initRenderer() {
    const maxDpr = this.tier === 'desktop' ? 1.75 : this.tier === 'tablet' ? 1.4 : 1.25;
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

    // AgX preserves subtle brushed champagne hue and avoids ACES orange/white clipping
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = this.tier === 'desktop';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  initScene() {
    this.scene = new THREE.Scene();
    const rect = this.canvas.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(1, rect.height || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.tier === 'mobile' ? 37 : 29, aspect, 0.05, 40);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.045).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.74;

    // Controlled sweeping champagne-warm raking light (never blows white on brushed brass)
    this.rakingLight = new THREE.DirectionalLight(0xf6ecd8, 1.38);
    this.rakingLight.position.set(-4.5, 2.8, 3.2);
    if (this.tier === 'desktop') {
      this.rakingLight.castShadow = true;
      this.rakingLight.shadow.mapSize.set(1024, 1024);
      this.rakingLight.shadow.camera.near = 0.5;
      this.rakingLight.shadow.camera.far = 14;
      const d = 2.8;
      this.rakingLight.shadow.camera.left = -d;
      this.rakingLight.shadow.camera.right = d;
      this.rakingLight.shadow.camera.top = d;
      this.rakingLight.shadow.camera.bottom = -d;
      this.rakingLight.shadow.bias = -0.0008;
    }
    this.scene.add(this.rakingLight);

    // Dedicated silhouette rim lights so dark gunmetal C-frame separates cleanly from #090b10
    this.rimLightTop = new THREE.DirectionalLight(0x90bae8, 2.2);
    this.rimLightTop.position.set(-4.2, 3.6, -4.0);
    this.scene.add(this.rimLightTop);

    this.rimLightLower = new THREE.DirectionalLight(0xa3c2e6, 1.6);
    this.rimLightLower.position.set(4.0, -3.2, -3.4);
    this.scene.add(this.rimLightLower);

    // Gentle cool-neutral front-left studio softbox so gunmetal arch shows slate finish rather than pure black
    this.frontFill = new THREE.DirectionalLight(0xc2d0e6, 0.88);
    this.frontFill.position.set(-1.6, 1.2, 4.8);
    this.scene.add(this.frontFill);

    // Tight minimal bounce near arrestor without spilling onto brass sleeve
    this.arrestorGlow = new THREE.PointLight(0xc94b43, 0.14, 0.75, 2);
    this.arrestorGlow.position.set(0.10, 0.25, 0.62);
    this.scene.add(this.arrestorGlow);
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
      this.scene.environmentIntensity = 0.88;
      this.renderOnce();
    } catch {
      // RoomEnvironment fallback already active
    }
  }

  buildInstrument() {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const gunmetalMaps = createAnodizedGunmetalMaps(aniso);
    const brassMaps = createBrushedBrassMaps(aniso);
    const steelMaps = createBrushedSteelMaps(aniso, '#aeb7c4', 66);
    const knurlMaps = createDiamondKnurlMaps(aniso, 12, 4);
    const sleeveMaps = createSleeveScaleMaps(aniso);
    const thimbleScaleMaps = createThimbleScaleMaps(aniso);
    const dialMaps = createDialFaceMaps(aniso);
    const plaqueMaps = createPlaqueMaps(aniso);

    // 1. Dark Anodized Gunmetal / Obsidian (#1a1d26 - #2a2d36) for C-Frame & bosses
    const matGunmetal = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: gunmetalMaps.map,
      roughnessMap: gunmetalMaps.roughnessMap,
      normalMap: gunmetalMaps.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      metalness: 0.72,
      roughness: 0.42,
      anisotropy: 0.28,
      specularIntensity: 0.85,
      specularColor: new THREE.Color('#9cb4d9'),
      envMapIntensity: 1.45,
    });

    // 2. Brushed Champagne-Gold (#c9b68a, roughness 0.28–0.45, anisotropic brushed) — dial/sleeve/thimble/ratchet
    const matChampagneBrass = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: brassMaps.map,
      roughnessMap: brassMaps.roughnessMap,
      normalMap: brassMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      metalness: 0.89,
      roughness: 0.36,
      anisotropy: 0.88,
      anisotropyRotation: 0.0,
      specularIntensity: 0.68,
      specularColor: new THREE.Color('#efe6d2'),
      clearcoat: 0.0,
      envMapIntensity: 1.05,
    });

    // Lacquered champagne bezel ring (only subtle clearcoat on bezel rim / plaque trim)
    const matBrassBezel = new THREE.MeshPhysicalMaterial({
      color: 0xc9b68a,
      roughnessMap: brassMaps.roughnessMap,
      normalMap: brassMaps.normalMap,
      normalScale: new THREE.Vector2(0.25, 0.25),
      metalness: 0.92,
      roughness: 0.28,
      anisotropy: 0.72,
      clearcoat: 0.24,
      clearcoatRoughness: 0.18,
      specularIntensity: 0.72,
      envMapIntensity: 1.12,
    });

    const matKnurlBrass = new THREE.MeshPhysicalMaterial({
      color: 0xc9b68a,
      normalMap: knurlMaps.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: knurlMaps.roughnessMap,
      metalness: 0.86,
      roughness: 0.44,
      anisotropy: 0.42,
      specularIntensity: 0.56,
      envMapIntensity: 1.0,
    });

    const matSleeve = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: sleeveMaps.map,
      roughnessMap: sleeveMaps.roughnessMap,
      normalMap: sleeveMaps.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      bumpMap: sleeveMaps.bumpMap,
      bumpScale: 0.005,
      metalness: 0.88,
      roughness: 0.36,
      anisotropy: 0.84,
      anisotropyRotation: Math.PI * 0.5,
      specularIntensity: 0.62,
      specularColor: new THREE.Color('#eee4cf'),
      envMapIntensity: 0.96,
    });

    const matThimbleScale = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: thimbleScaleMaps.map,
      roughnessMap: thimbleScaleMaps.roughnessMap,
      bumpMap: thimbleScaleMaps.bumpMap,
      bumpScale: 0.005,
      metalness: 0.88,
      roughness: 0.35,
      anisotropy: 0.8,
      specularIntensity: 0.62,
      envMapIntensity: 0.98,
    });

    const matSteel = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: steelMaps.map,
      roughnessMap: steelMaps.roughnessMap,
      normalMap: steelMaps.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      metalness: 0.94,
      roughness: 0.24,
      anisotropy: 0.65,
      specularIntensity: 0.78,
      envMapIntensity: 1.15,
    });

    // 3. Crimson Lacquer Arrestor (deeper #9b221b base so AgX + clearcoat reads true #c94b43 crimson, never salmon)
    const matCrimsonLacquer = new THREE.MeshPhysicalMaterial({
      color: 0x9b221b,
      metalness: 0.10,
      roughness: 0.26,
      clearcoat: 0.94,
      clearcoatRoughness: 0.08,
      ior: 1.54,
      specularIntensity: 0.78,
      envMapIntensity: 1.15,
    });

    // 4. Optical Sapphire Tube (thin walls, crisp rim reflection, visible internal refraction, NO milky haze)
    const matGlassCore = new THREE.MeshPhysicalMaterial({
      color: 0xf4f8fc,
      metalness: 0.0,
      roughness: 0.014,
      transmission: 0.97,
      ior: 1.48,
      thickness: 0.045,
      attenuationColor: new THREE.Color(0xdcebf7),
      attenuationDistance: 6.5,
      specularIntensity: 0.9,
      clearcoat: 0.65,
      clearcoatRoughness: 0.02,
      envMapIntensity: 0.92,
    });

    const matCrystalLens = new THREE.MeshPhysicalMaterial({
      color: 0xdcedff,
      metalness: 0.0,
      roughness: 0.02,
      transparent: true,
      opacity: 0.10,
      depthWrite: false,
      ior: 1.52,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.3,
    });

    const matDialFace = new THREE.MeshStandardMaterial({
      map: dialMaps.map,
      bumpMap: dialMaps.bumpMap,
      bumpScale: 0.004,
      roughnessMap: dialMaps.roughnessMap,
      metalness: 0.32,
      roughness: 0.42,
      envMapIntensity: 0.85,
    });

    const matPlaque = new THREE.MeshStandardMaterial({
      map: plaqueMaps.map,
      bumpMap: plaqueMaps.bumpMap,
      bumpScale: 0.004,
      metalness: 0.48,
      roughness: 0.38,
      envMapIntensity: 0.95,
    });

    this.instrument = new THREE.Group();
    this.scene.add(this.instrument);

    // ------------------------------------------------------------------
    // 1. DARK ANODIZED GUNMETAL C-FRAME (#1a1d26–#2a2d36)
    // ------------------------------------------------------------------
    const frameGroup = new THREE.Group();
    this.instrument.add(frameGroup);

    const frameShape = new THREE.Shape();
    frameShape.moveTo(-1.12, 0.36);
    frameShape.lineTo(-0.78, 0.36);
    frameShape.bezierCurveTo(-0.74, -0.24, -0.52, -0.62, -0.04, -0.66);
    frameShape.bezierCurveTo(0.46, -0.64, 0.60, -0.24, 0.58, 0.36);
    frameShape.lineTo(0.78, 0.36);
    frameShape.bezierCurveTo(0.80, -0.06, 0.72, -0.46, 0.56, -0.76);
    frameShape.bezierCurveTo(0.38, -1.04, 0.14, -1.16, -0.06, -1.16);
    frameShape.bezierCurveTo(-0.36, -1.16, -0.68, -0.98, -0.90, -0.66);
    frameShape.bezierCurveTo(-1.08, -0.38, -1.14, -0.04, -1.12, 0.36);

    const frameGeom = new THREE.ExtrudeGeometry(frameShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.034,
      bevelSegments: this.tier === 'mobile' ? 5 : 8,
      curveSegments: this.tier === 'mobile' ? 34 : 56,
    });
    frameGeom.translate(0, 0, -0.11);
    const frameMesh = new THREE.Mesh(frameGeom, matGunmetal);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    frameGroup.add(frameMesh);

    // Machined satin-steel recessed rib inlay following C-frame arc for high-craft tonal contrast
    const webShape = new THREE.Shape();
    webShape.moveTo(-0.95, 0.06);
    webShape.bezierCurveTo(-0.91, -0.42, -0.60, -0.93, -0.05, -0.95);
    webShape.bezierCurveTo(0.49, -0.93, 0.65, -0.44, 0.63, 0.04);
    webShape.lineTo(0.58, 0.04);
    webShape.bezierCurveTo(0.58, -0.38, 0.41, -0.79, -0.04, -0.81);
    webShape.bezierCurveTo(-0.48, -0.79, -0.80, -0.36, -0.89, 0.06);
    webShape.closePath();

    const webGeom = new THREE.ExtrudeGeometry(webShape, {
      depth: 0.256,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.007,
      bevelSegments: 2,
      curveSegments: 36,
    });
    webGeom.translate(0, 0, -0.128);
    const webMesh = new THREE.Mesh(webGeom, matGunmetal);
    frameGroup.add(webMesh);

    // Engraved M-495 Specification Plaque mounted with thin champagne hairline rim
    const plaqueBezel = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.195, 0.028), matBrassBezel);
    plaqueBezel.position.set(-0.06, -0.91, 0.145);
    frameGroup.add(plaqueBezel);

    const plaqueMesh = new THREE.Mesh(new THREE.BoxGeometry(0.595, 0.165, 0.02), matPlaque);
    plaqueMesh.position.set(-0.06, -0.91, 0.157);
    frameGroup.add(plaqueMesh);

    // Gunmetal Left & Right Jaw Bosses with satin steel collars
    const leftBoss = this.makeTurnedCollar([
      [0.0, -0.15], [0.16, -0.15], [0.185, -0.125], [0.195, -0.08],
      [0.195, 0.08], [0.18, 0.12], [0.15, 0.145], [0.0, 0.145]
    ], matGunmetal, 64);
    leftBoss.rotation.z = -Math.PI / 2;
    leftBoss.position.set(-0.84, 0.25, 0);
    frameGroup.add(leftBoss);

    const anvilPin = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.28, 48), matSteel);
    anvilPin.rotation.z = Math.PI / 2;
    anvilPin.position.set(-0.65, 0.25, 0);
    frameGroup.add(anvilPin);

    const anvilTip = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.082, 0.028, 48), matBrassBezel);
    anvilTip.rotation.z = Math.PI / 2;
    anvilTip.position.set(-0.495, 0.25, 0);
    frameGroup.add(anvilTip);

    const rightBoss = this.makeTurnedCollar([
      [0.0, -0.16], [0.18, -0.16], [0.205, -0.13], [0.21, -0.07],
      [0.21, 0.09], [0.195, 0.135], [0.172, 0.16], [0.0, 0.16]
    ], matGunmetal, 64);
    rightBoss.rotation.z = Math.PI / 2;
    rightBoss.position.set(0.68, 0.25, 0);
    frameGroup.add(rightBoss);

    // ------------------------------------------------------------------
    // 2. OPTICAL SAPPHIRE GLASS CORE (Hollow-wall refraction + crisp internals)
    // ------------------------------------------------------------------
    this.coreGroup = new THREE.Group();
    this.coreGroup.position.set(-0.18, 0.25, 0);
    this.instrument.add(this.coreGroup);

    // Continuous visible satin-steel gauge shaft passing clean through the optical tube
    const coreSpindle = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.48, 36), matSteel);
    coreSpindle.rotation.z = Math.PI / 2;
    this.coreGroup.add(coreSpindle);

    // Dark anodized inner calibration collar + champagne brass gear visible inside clear glass
    const innerSpacer = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.12, 36), matGunmetal);
    innerSpacer.rotation.z = Math.PI / 2;
    this.coreGroup.add(innerSpacer);

    const innerReticle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.009, 14, 48), matCrimsonLacquer);
    innerReticle.rotation.y = Math.PI / 2;
    this.coreGroup.add(innerReticle);

    this.coreGear = this.makeGearRing(0.135, 0.026, 20, matBrassBezel);
    this.coreGear.rotation.y = Math.PI / 2;
    this.coreGroup.add(this.coreGear);

    // Brushed satin-steel end caps with thin champagne accent flange
    const capProfile = [
      [0.085, -0.024], [0.215, -0.024], [0.232, -0.01], [0.232, 0.012],
      [0.212, 0.024], [0.085, 0.024]
    ];
    const capLeft = this.makeTurnedCollar(capProfile, matSteel, 64);
    capLeft.rotation.z = -Math.PI / 2;
    capLeft.position.x = -0.245;
    this.coreGroup.add(capLeft);

    const capRight = this.makeTurnedCollar(capProfile, matSteel, 64);
    capRight.rotation.z = Math.PI / 2;
    capRight.position.x = 0.245;
    this.coreGroup.add(capRight);

    // Hollow-walled optical borosilicate tube (thin 0.024 wall -> crisp refraction, zero milky block)
    const tubeProfile = [
      [0.190, -0.228], [0.216, -0.228], [0.220, -0.215], [0.220, 0.215],
      [0.216, 0.228], [0.190, 0.228], [0.186, 0.215], [0.186, -0.215], [0.190, -0.228]
    ];
    const glassTube = this.makeTurnedCollar(tubeProfile, matGlassCore, this.tier === 'mobile' ? 40 : 72);
    glassTube.rotation.z = Math.PI / 2;
    this.coreGroup.add(glassTube);

    // ------------------------------------------------------------------
    // 3. SPINDLE, CHAMPAGNE GRADUATED SLEEVE, KNURLED THIMBLE & RATCHET
    // ------------------------------------------------------------------
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.080, 0.080, 0.72, 48), matSteel);
    spindle.rotation.z = Math.PI / 2;
    spindle.position.set(0.32, 0.25, 0);
    this.instrument.add(spindle);

    // Brushed Champagne Sleeve (upright horizontal scale along +X)
    const sleeveMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.76, 64, 1, false), matSleeve);
    sleeveMesh.rotation.z = -Math.PI / 2;
    sleeveMesh.rotation.x = Math.PI * 0.5;
    sleeveMesh.position.set(1.16, 0.25, 0);
    this.instrument.add(sleeveMesh);

    // Rotating Thimble Assembly
    this.thimbleGroup = new THREE.Group();
    this.thimbleGroup.position.set(1.48, 0.25, 0);
    this.instrument.add(this.thimbleGroup);

    const vernierCone = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.172, 0.22, 64), matThimbleScale);
    vernierCone.rotation.z = -Math.PI / 2;
    vernierCone.position.set(0.02, 0, 0);
    this.thimbleGroup.add(vernierCone);

    const thimbleKnurl = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.54, 64), matKnurlBrass);
    thimbleKnurl.rotation.z = Math.PI / 2;
    thimbleKnurl.position.set(0.40, 0, 0);
    this.thimbleGroup.add(thimbleKnurl);

    const ringGeo = new THREE.CylinderGeometry(0.218, 0.218, 0.032, 64);
    const ringA = new THREE.Mesh(ringGeo, matChampagneBrass);
    ringA.rotation.z = Math.PI / 2;
    ringA.position.set(0.13, 0, 0);
    this.thimbleGroup.add(ringA);

    const ringB = new THREE.Mesh(ringGeo, matChampagneBrass);
    ringB.rotation.z = Math.PI / 2;
    ringB.position.set(0.67, 0, 0);
    this.thimbleGroup.add(ringB);

    // Stepped Ratchet Speeder
    const ratchetStem = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.162, 0.14, 48), matSteel);
    ratchetStem.rotation.z = Math.PI / 2;
    ratchetStem.position.set(0.76, 0, 0);
    this.thimbleGroup.add(ratchetStem);

    const ratchetCap = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 0.20, 48), matKnurlBrass);
    ratchetCap.rotation.z = Math.PI / 2;
    ratchetCap.position.set(0.92, 0, 0);
    this.thimbleGroup.add(ratchetCap);

    const ratchetEnd = new THREE.Mesh(new THREE.SphereGeometry(0.138, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), matChampagneBrass);
    ratchetEnd.rotation.z = -Math.PI / 2;
    ratchetEnd.position.set(1.02, 0, 0);
    this.thimbleGroup.add(ratchetEnd);

    // ------------------------------------------------------------------
    // 4. PRECISION ARBITER DIAL INDICATOR (Gunmetal Case + Champagne Bezel)
    // ------------------------------------------------------------------
    const bridgeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.175, 0.12, 48), matSteel);
    bridgeBase.position.set(0.66, 0.44, 0);
    bridgeBase.rotation.z = 0.24;
    this.instrument.add(bridgeBase);

    const bridgeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.14, 0.42, 48), matGunmetal);
    bridgeStem.position.set(0.56, 0.68, 0);
    bridgeStem.rotation.z = 0.34;
    this.instrument.add(bridgeStem);

    this.dialGroup = new THREE.Group();
    this.dialGroup.position.set(0.28, 1.18, 0.04);
    this.instrument.add(this.dialGroup);

    const dialBack = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.46, 0.16, 72), matGunmetal);
    dialBack.rotation.x = Math.PI / 2;
    dialBack.position.z = -0.02;
    this.dialGroup.add(dialBack);

    const dialBezel = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 24, 72), matBrassBezel);
    dialBezel.position.z = 0.072;
    this.dialGroup.add(dialBezel);

    const bezelGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.514, 0.514, 0.08, 72, 1, true), matKnurlBrass);
    bezelGrip.rotation.x = Math.PI / 2;
    bezelGrip.position.z = 0.036;
    this.dialGroup.add(bezelGrip);

    const dialFace = new THREE.Mesh(new THREE.CircleGeometry(0.462, 64), matDialFace);
    dialFace.position.z = 0.064;
    this.dialGroup.add(dialFace);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const baton = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.045, 0.012), matBrassBezel);
      baton.position.set(Math.sin(a) * 0.382, Math.cos(a) * 0.382, 0.072);
      baton.rotation.z = -a;
      this.dialGroup.add(baton);
    }

    this.needleGroup = new THREE.Group();
    this.needleGroup.position.z = 0.086;
    this.dialGroup.add(this.needleGroup);

    const needleBlade = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.36, 0.008), matSteel);
    needleBlade.position.y = 0.12;
    this.needleGroup.add(needleBlade);

    const needleTip = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.095, 16), matCrimsonLacquer);
    needleTip.position.y = 0.325;
    this.needleGroup.add(needleTip);

    const needleTail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.014, 24), matCrimsonLacquer);
    needleTail.rotation.x = Math.PI / 2;
    needleTail.position.y = -0.075;
    this.needleGroup.add(needleTail);

    const centerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.045, 0.022, 32), matBrassBezel);
    centerCap.rotation.x = Math.PI / 2;
    centerCap.position.z = 0.095;
    this.dialGroup.add(centerCap);

    const crystal = new THREE.Mesh(new THREE.CircleGeometry(0.464, 64), matCrystalLens);
    crystal.position.z = 0.112;
    this.dialGroup.add(crystal);

    // ------------------------------------------------------------------
    // 5. CRIMSON LACQUER POLICY ARRESTOR BLOCK (#c94b43 clearcoat + machined fasteners)
    // ------------------------------------------------------------------
    this.arrestorGroup = new THREE.Group();
    this.arrestorGroup.position.set(0.32, 0.25, 0);
    this.instrument.add(this.arrestorGroup);

    const arrShape = new THREE.Shape();
    arrShape.moveTo(-0.145, -0.23);
    arrShape.lineTo(0.145, -0.23);
    arrShape.lineTo(0.145, 0.21);
    arrShape.lineTo(0.085, 0.27);
    arrShape.lineTo(-0.085, 0.27);
    arrShape.lineTo(-0.145, 0.21);
    arrShape.closePath();

    const arrGeo = new THREE.ExtrudeGeometry(arrShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.022,
      bevelSegments: 7,
    });
    arrGeo.translate(0, 0, -0.12);
    const arrestorBody = new THREE.Mesh(arrGeo, matCrimsonLacquer);
    arrestorBody.castShadow = true;
    this.arrestorGroup.add(arrestorBody);

    // Slim machined stainless retaining strap + 4 socket-head fasteners so lacquer body dominates cleanly
    const strapGeo = new THREE.BoxGeometry(0.13, 0.30, 0.022);
    const strapFront = new THREE.Mesh(strapGeo, matSteel);
    strapFront.position.set(0, -0.01, 0.145);
    this.arrestorGroup.add(strapFront);

    const strapBack = new THREE.Mesh(strapGeo, matSteel);
    strapBack.position.set(0, -0.01, -0.145);
    this.arrestorGroup.add(strapBack);

    const screwHeadGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.024, 16);
    const screwHexGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.028, 6);
    [-0.10, 0.08].forEach((sy) => {
      [0.156, -0.156].forEach((sz) => {
        const cap = new THREE.Mesh(screwHeadGeo, matSteel);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(0, sy, sz);
        this.arrestorGroup.add(cap);

        const socket = new THREE.Mesh(screwHexGeo, matGunmetal);
        socket.rotation.x = Math.PI / 2;
        socket.position.set(0, sy, sz + (sz > 0 ? 0.002 : -0.002));
        this.arrestorGroup.add(socket);
      });
    });

    const lockPinStem = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.055, 24), matSteel);
    lockPinStem.position.set(0, 0.285, 0);
    this.arrestorGroup.add(lockPinStem);

    const thumbScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.068, 36), matKnurlBrass);
    thumbScrew.position.set(0, 0.325, 0);
    this.arrestorGroup.add(thumbScrew);

    // ------------------------------------------------------------------
    // 6. SUBTLE FRESNEL CONTOUR REVEAL OVERLAY
    // ------------------------------------------------------------------
    this.scanMat = createScanOutlineMaterial();
    const scanTargets = [frameMesh, dialBack, arrestorBody, thimbleKnurl];
    this.scanGroup = new THREE.Group();
    this.instrument.add(this.scanGroup);
    scanTargets.forEach((m) => {
      const clone = new THREE.Mesh(m.geometry, this.scanMat);
      clone.position.copy(m.position);
      clone.rotation.copy(m.rotation);
      clone.scale.copy(m.scale).multiplyScalar(1.004);
      if (m.parent && m.parent !== this.instrument && m.parent !== frameGroup) {
        clone.position.add(m.parent.position);
      }
      this.scanGroup.add(clone);
    });

    // Balance center slightly left so settled desktop clears right HUD corridor cleanly
    this.instrument.position.set(-0.74, -0.10, 0);
  }

  makeTurnedCollar(profilePairs, material, segments = 48) {
    const pts = profilePairs.map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(pts, segments);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  }

  makeGearRing(radius, thickness, teeth, material) {
    const shape = new THREE.Shape();
    const innerR = radius * 0.48;
    const step = (Math.PI * 2) / (teeth * 2);
    for (let i = 0; i < teeth * 2; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.55;
      const r = i % 2 === 0 ? radius : radius * 0.84;
      const x = Math.cos(a0) * r;
      const y = Math.sin(a0) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
      shape.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
    }
    shape.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
    geo.translate(0, 0, -thickness / 2);
    return new THREE.Mesh(geo, material);
  }

  bindEvents() {
    this._onResize = () => {
      if (this.disposed) return;
      this.tier = this.detectTier();
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(200, Math.round(rect.width || window.innerWidth));
      const h = Math.max(200, Math.round(rect.height || window.innerHeight));
      this.camera.aspect = w / h;
      this.camera.fov = this.tier === 'mobile' ? 37 : 29;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.renderOnce();
    };

    this._onPointerMove = (e) => {
      if (this.reducedMotion || this.tier === 'mobile') return;
      const w = window.innerWidth || 1440;
      const h = window.innerHeight || 900;
      this.pointer.tx = (e.clientX / w - 0.5) * 2;
      this.pointer.ty = (e.clientY / h - 0.5) * 2;
      this.pointer.targetHover = 1.0;
    };

    this._onPointerLeave = () => {
      this.pointer.tx = 0;
      this.pointer.ty = 0;
      this.pointer.targetHover = 0.0;
    };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    document.addEventListener('pointerleave', this._onPointerLeave, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._onResize());
      this._ro.observe(this.canvas);
    }
  }

  setFilmProgress(p) {
    this.filmProgress = Math.max(0, Math.min(1, p));
  }

  setScrollProgress(p) {
    this.scrollProgress = Math.max(0, Math.min(1, p));
  }

  /**
   * Compute projected 2D pixel bounding box of the key micrometer landmarks
   * so DOM occlusion audits can verify zero overlap.
   */
  getProjectedBounds() {
    if (!this.instrument || !this.camera) return null;
    this.instrument.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.canvas.getBoundingClientRect();
    const cw = rect.width || window.innerWidth;
    const ch = rect.height || window.innerHeight;

    // Sample extreme points around the dial bezel, arch bottom, anvil tip, and ratchet tip
    const pts = [];
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      pts.push(new THREE.Vector3(0.28 + Math.cos(ang) * 0.53, 1.18 + Math.sin(ang) * 0.53, 0.04));
    }
    pts.push(
      new THREE.Vector3(-1.14, 0.36, 0),
      new THREE.Vector3(-1.14, -0.66, 0),
      new THREE.Vector3(-0.06, -1.20, 0),
      new THREE.Vector3(0.78, -0.45, 0),
      new THREE.Vector3(2.60, 0.25, 0),
      new THREE.Vector3(2.60, 0.45, 0)
    );

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const lp of pts) {
      const wp = lp.clone().applyMatrix4(this.instrument.matrixWorld);
      wp.project(this.camera);
      const sx = rect.left + (wp.x * 0.5 + 0.5) * cw;
      const sy = rect.top + (-wp.y * 0.5 + 0.5) * ch;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
    return {
      minX: Math.round(minX),
      maxX: Math.round(maxX),
      minY: Math.round(minY),
      maxY: Math.round(maxY),
    };
  }

  updatePose(dt) {
    const t = this.clock.elapsedTime;
    const lerpK = 1 - Math.exp(-8.5 * dt);
    this.pointer.x += (this.pointer.tx - this.pointer.x) * lerpK;
    this.pointer.y += (this.pointer.ty - this.pointer.y) * lerpK;
    this.pointer.hover += (this.pointer.targetHover - this.pointer.hover) * (1 - Math.exp(-4.0 * dt));

    const smooth = (x) => {
      const c = Math.max(0, Math.min(1, x));
      return c * c * (3 - 2 * c);
    };

    // Beat timings on 8.5s timeline:
    // p < 0.235 (0-2.0s): Beat 1 macro close-up
    // p 0.235..0.47 (2.0-4.0s): Beat 2 trace visible -> instrument drops cleanly below trace band (0 overlap!)
    // p >= 0.47 (4.0-8.5s): Beat 3-5 settled -> trace collapses to hairline; instrument rises large into center corridor
    const p = this.filmProgress;
    const enterTrace = this.reducedMotion ? 0.0 : smooth((p - 0.19) / 0.10);
    const exitTrace = this.reducedMotion ? 1.0 : smooth((p - 0.44) / 0.12);
    const traceActive = enterTrace * (1.0 - exitTrace);
    const postBeat1 = this.reducedMotion ? 1.0 : smooth((p - 0.19) / 0.14);

    const isPortrait = this.camera.aspect < 0.85;
    const isShortMobile = this.tier === 'mobile' && !isPortrait;

    let camZ, camX, camY, lookX, lookY;
    if (this.tier === 'mobile') {
      // Beat 1: Full-bleed macro filling portrait frame without cutting off left dial bevel;
      // Settled / Beat 2+: Fitted so full 100% silhouette (arch to ratchet) sits clean inside 390px!
      const macroZ = isPortrait ? 4.95 : 5.05;
      const settledZ = isPortrait ? 7.30 : 6.45;
      camZ = THREE.MathUtils.lerp(macroZ, settledZ, postBeat1) + this.scrollProgress * 0.75;
      camX = THREE.MathUtils.lerp(-0.10, -0.10, postBeat1);
      camY = THREE.MathUtils.lerp(0.36, 0.24, postBeat1) - this.scrollProgress * 0.15;
      lookX = THREE.MathUtils.lerp(-0.18, -0.08, postBeat1);
      lookY = THREE.MathUtils.lerp(0.30, 0.20, postBeat1);
    } else {
      const aspectScale = isShortMobile ? 1.2 : this.camera.aspect < 1.15 ? 1.24 : 1.0;
      const macroZ = 5.65 * aspectScale;
      const traceZ = 7.60 * aspectScale;
      const settledZ = 7.00 * aspectScale; // Large >=48% presence centered clear of right HUD!

      camZ = THREE.MathUtils.lerp(macroZ, settledZ, postBeat1) + traceActive * (traceZ - settledZ) + this.scrollProgress * 0.85;
      camX = THREE.MathUtils.lerp(-0.08, 0.06, postBeat1);
      // Lift camera & lookAt during Beat 2 so dial bezel sits strictly below the 64-135px proof trace!
      camY = THREE.MathUtils.lerp(0.28, 0.24, postBeat1) + traceActive * 0.34 - this.scrollProgress * 0.18;
      lookX = THREE.MathUtils.lerp(-0.14, 0.14, postBeat1);
      lookY = THREE.MathUtils.lerp(0.22, 0.20, postBeat1) + traceActive * 0.30;
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lookX, lookY, 0);

    const idleSpin = this.reducedMotion ? 0 : Math.sin(t * 0.45) * 0.03;
    const pointerYaw = this.pointer.x * 0.25;
    const pointerPitch = this.pointer.y * 0.13;
    const scrollYaw = this.scrollProgress * 0.65;
    const baseYaw = this.tier === 'mobile'
      ? THREE.MathUtils.lerp(-0.42, -0.34, postBeat1)
      : THREE.MathUtils.lerp(-0.34, -0.52, postBeat1);

    this.instrument.rotation.y = baseYaw + pointerYaw + scrollYaw + idleSpin;
    this.instrument.rotation.x = 0.13 + pointerPitch + this.scrollProgress * 0.06;
    this.instrument.rotation.z = THREE.MathUtils.lerp(0.06, this.tier === 'mobile' ? 0.04 : 0.07, postBeat1) - this.pointer.x * 0.03;

    const targetNeedle = this.reducedMotion
      ? -0.78
      : -2.35 + Math.min(1, p * 1.45) * 1.57 + this.pointer.x * 0.08;
    this.needleGroup.rotation.z = targetNeedle;

    const spin = this.reducedMotion ? 0.85 : p * 1.25 + this.scrollProgress * 1.8 + this.pointer.x * 0.25;
    this.thimbleGroup.rotation.x = spin;
    this.coreGear.rotation.z = -spin * 0.65;

    // Beat 1 sweeping amber/champagne raking light
    const sweep = this.reducedMotion ? 0.68 : Math.min(1, p / 0.28);
    const rakeX = THREE.MathUtils.lerp(-5.4, 3.6, sweep) + this.pointer.x * 1.6;
    const rakeY = THREE.MathUtils.lerp(1.4, 3.4, sweep) - this.pointer.y * 1.1;
    this.rakingLight.position.set(rakeX, rakeY, 3.6);

    this.scanMat.uniforms.uTime.value = t;
    this.scanMat.uniforms.uHover.value = this.pointer.hover;
    if (this.reducedMotion) {
      this.scanMat.uniforms.uOpacity.value = 0.22;
    } else {
      const scanWave = p < 0.35
        ? Math.sin((p / 0.35) * Math.PI) * 0.36
        : 0.16;
      this.scanMat.uniforms.uScanLevel.value = THREE.MathUtils.lerp(-1.2, 1.6, (p * 2.8) % 1);
      this.scanMat.uniforms.uOpacity.value = Math.max(scanWave, 0.18 + this.pointer.hover * 0.25);
    }
  }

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
      this.camera.fov = this.tier === 'mobile' ? 37 : 29;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }
  }

  renderOnce() {
    if (this.disposed) return;
    this._syncCanvasSize();
    this.updatePose(0.016);
    this.renderer.render(this.scene, this.camera);
    this.renderCount++;
  }

  startLoop() {
    if (this.reducedMotion) {
      this.renderOnce();
      return;
    }
    const tick = () => {
      if (this.disposed) return;
      this._syncCanvasSize();
      const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
      this.updatePose(dt);
      this.renderer.render(this.scene, this.camera);
      this.renderCount++;
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  dispose() {
    this.disposed = true;
    this.stopLoop();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointermove', this._onPointerMove);
    document.removeEventListener('pointerleave', this._onPointerLeave);
    if (this._ro) this._ro.disconnect();
    if (this.envTex) this.envTex.dispose();
    if (this.pmrem) this.pmrem.dispose();
    this.renderer.dispose();
  }
}
