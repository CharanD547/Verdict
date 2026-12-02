// Film-asset build ONLY (never the workspace). Bundles the vanilla core of @paper-design/shaders (Apache-2.0)
// into one static IIFE: window.PaperHalftone.mount(parent, imageEl, params) -> { setUniforms, dispose }.
import { ShaderMount, halftoneDotsFragmentShader, getShaderColorFromString, ShaderFitOptions, defaultObjectSizing, HalftoneDotsTypes, HalftoneDotsGrids } from "@paper-design/shaders";

window.PaperHalftone = {
  mount(parent, image, p = {}) {
    const uniforms = (q) => ({
      u_image: image,
      u_colorFront: getShaderColorFromString(q.colorFront),
      u_colorBack: getShaderColorFromString(q.colorBack),
      u_size: q.size, u_radius: q.radius, u_contrast: q.contrast,
      u_grid: HalftoneDotsGrids[q.grid], u_type: HalftoneDotsTypes[q.type],
      u_originalColors: false, u_inverted: false,
      u_grainMixer: q.grainMixer, u_grainOverlay: q.grainOverlay, u_grainSize: 0.5,
      u_fit: ShaderFitOptions[q.fit], u_scale: 1, u_rotation: 0, u_originX: 0.5, u_originY: 0.5, u_offsetX: 0, u_offsetY: 0,
      u_worldWidth: defaultObjectSizing.worldWidth, u_worldHeight: defaultObjectSizing.worldHeight,
    });
    const cfg = { colorFront: "#141210", colorBack: "#FFFDF9", size: 0.06, radius: 1.1, contrast: 0.75, grid: "hex", type: "classic",
      grainMixer: 0, grainOverlay: 0, fit: "contain", ...p };
    const mount = new ShaderMount(parent, halftoneDotsFragmentShader, uniforms(cfg), { preserveDrawingBuffer: true }, 0, 0, 2);
    return {
      set(next) { Object.assign(cfg, next); mount.setUniforms(uniforms(cfg)); },
      dispose() { mount.dispose(); },
    };
  },
};
