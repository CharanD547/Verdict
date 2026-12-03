/**
 * Section 2: Proof-Chain Route Inking + Procedural Halftone Dot Lattice (KIMI Season equivalent)
 */
export function initRouteSection({ sectionEl, latticeCanvas, inkPathEl, stationEls, reducedMotion = false }) {
  if (!sectionEl) return () => {};

  const ctx = latticeCanvas ? latticeCanvas.getContext('2d') : null;
  let pathLen = 1000;
  if (inkPathEl && typeof inkPathEl.getTotalLength === 'function') {
    pathLen = inkPathEl.getTotalLength() || 1000;
    inkPathEl.style.strokeDasharray = `${pathLen}`;
    inkPathEl.style.strokeDashoffset = reducedMotion ? '0' : `${pathLen}`;
  }

  let w = 0;
  let h = 0;
  let pointerX = -9999;
  let pointerY = -9999;
  let scrollProgress = reducedMotion ? 1 : 0;

  function resizeLattice() {
    if (!latticeCanvas || !ctx) return;
    const rect = sectionEl.getBoundingClientRect();
    w = Math.max(300, Math.round(rect.width || window.innerWidth));
    h = Math.max(400, Math.round(rect.height || 700));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    latticeCanvas.width = Math.round(w * dpr);
    latticeCanvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawLattice();
  }

  function drawLattice() {
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const step = w < 720 ? 32 : 26;
    const cols = Math.ceil(w / step);
    const rows = Math.ceil(h / step);
    const sweepX = scrollProgress * w;

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const x = c * step;
        const y = r * step;
        const distPointer = Math.hypot(x - pointerX, y - pointerY);
        const distSweep = Math.abs(x - sweepX);
        const proximity = Math.max(
          distPointer < 170 ? (1 - distPointer / 170) * 0.9 : 0,
          distSweep < 150 ? (1 - distSweep / 150) * 0.45 : 0
        );
        const radius = 0.95 + proximity * 2.1;
        ctx.fillStyle = proximity > 0.35
          ? `rgba(212, 178, 104, ${(0.18 + proximity * 0.45).toFixed(2)})`
          : 'rgba(130, 152, 186, 0.14)';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function updateScroll() {
    const rect = sectionEl.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    const raw = (vh * 0.85 - rect.top) / Math.max(200, rect.height * 0.78);
    scrollProgress = reducedMotion ? 1 : Math.max(0, Math.min(1, raw));

    if (inkPathEl) {
      inkPathEl.style.strokeDashoffset = `${pathLen * (1 - scrollProgress)}`;
    }
    if (stationEls && stationEls.length) {
      const count = stationEls.length;
      stationEls.forEach((el, idx) => {
        const threshold = idx / Math.max(1, count - 1);
        el.dataset.active = scrollProgress >= threshold * 0.88 ? 'true' : 'false';
      });
    }
    drawLattice();
  }

  const onMove = (e) => {
    const rect = sectionEl.getBoundingClientRect();
    pointerX = e.clientX - rect.left;
    pointerY = e.clientY - rect.top;
    drawLattice();
  };

  resizeLattice();
  updateScroll();
  window.addEventListener('resize', resizeLattice);
  window.addEventListener('scroll', updateScroll, { passive: true });
  sectionEl.addEventListener('pointermove', onMove, { passive: true });

  return () => {
    window.removeEventListener('resize', resizeLattice);
    window.removeEventListener('scroll', updateScroll);
    sectionEl.removeEventListener('pointermove', onMove);
  };
}
