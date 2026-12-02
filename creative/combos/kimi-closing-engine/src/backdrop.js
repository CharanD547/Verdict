/**
 * Original Procedural Topographic Contour Canvases (hero obsidian & parchment journal)
 */
export function initContourBackdrop(canvas, { dark = true, reducedMotion = false } = {}) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let rafId = null;
  let w = 0;
  let h = 0;
  let dpr = 1;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    w = Math.max(200, Math.round(rect.width || canvas.parentElement?.clientWidth || window.innerWidth));
    h = Math.max(200, Math.round(rect.height || canvas.parentElement?.clientHeight || window.innerHeight));
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(tSec = 0) {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.52;
    const cy = h * 0.48;
    const rings = dark ? 14 : 11;
    const maxR = Math.hypot(w, h) * 0.62;

    for (let i = 1; i <= rings; i++) {
      const frac = i / rings;
      const baseR = frac * maxR;
      const drift = reducedMotion ? 0 : Math.sin(tSec * 0.35 + i * 0.55) * 6;
      ctx.beginPath();
      const segs = 72;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const wobble =
          Math.sin(a * 3 + i * 0.7 + tSec * 0.14) * (10 + i * 1.4) +
          Math.cos(a * 5 - i * 0.4) * 6;
        const rx = cx + Math.cos(a) * (baseR + wobble + drift);
        const ry = cy + Math.sin(a) * (baseR * 0.76 + wobble * 0.8 + drift);
        if (s === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      if (dark) {
        ctx.strokeStyle = i % 4 === 0 ? 'rgba(212, 178, 104, 0.14)' : 'rgba(130, 152, 186, 0.08)';
      } else {
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(156, 126, 66, 0.18)' : 'rgba(18, 18, 18, 0.07)';
      }
      ctx.lineWidth = i % 4 === 0 ? 1.2 : 0.9;
      ctx.stroke();
    }

    // Subtle metrology crosshair axis in background
    ctx.strokeStyle = dark ? 'rgba(212, 178, 104, 0.09)' : 'rgba(18, 18, 18, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();
  }

  resize();
  draw(0);
  window.addEventListener('resize', () => {
    resize();
    draw(0);
  });

  if (!reducedMotion && dark) {
    const start = performance.now();
    const tick = (now) => {
      draw((now - start) * 0.001);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
  };
}
