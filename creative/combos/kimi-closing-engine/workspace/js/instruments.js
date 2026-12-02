/**
 * instruments.js — Direct MIT port of ThreeUI Community patterns (github.com/MengTo/threeui, MIT)
 * 1. Engraved Certificate (kinetic-lathe-certificate.html): Canvas 2D guilloché rosette seal
 * 2. Diagnostics Panel (diagnostics-panel.html): Isometric Compliance/Audit strata planes
 * Both respect prefers-reduced-motion and sit strictly inside dedicated frames (zero overlap over text/figures).
 */

export function mountEngravedCertificate(canvas, opts) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext("2d");
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let rafId = null;
  let angle = 0;

  function draw(phase) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width || 340));
    const h = Math.max(210, Math.round(rect.height || 240));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.37;

    // Plate border
    ctx.strokeStyle = "rgba(201, 162, 75, 0.25)";
    ctx.lineWidth = 1;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Guilloché lathe rosette curves (ported from ThreeUI kinetic-lathe-certificate.html)
    const rings = [
      { r: R * 0.92, amp: 5, lobes: 24, stroke: "rgba(201, 162, 75, 0.50)" },
      { r: R * 0.78, amp: 4, lobes: 18, stroke: "rgba(92, 168, 199, 0.36)" },
      { r: R * 0.62, amp: 3, lobes: 12, stroke: "rgba(230, 199, 122, 0.65)" }
    ];

    rings.forEach((ring, rIdx) => {
      ctx.beginPath();
      const steps = 180;
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const rad = ring.r + ring.amp * Math.sin(ring.lobes * theta + phase * (rIdx % 2 === 0 ? 1 : -1));
        const px = cx + Math.cos(theta) * rad;
        const py = cy + Math.sin(theta) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = ring.stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // 4 Proof Chain nodes on perimeter
    const nodes = ["Evidence", "Check", "Auth", "Receipt"];
    nodes.forEach((name, idx) => {
      const a = -Math.PI * 0.75 + (idx * Math.PI) / 2;
      const nx = cx + Math.cos(a) * (R * 1.08);
      const ny = cy + Math.sin(a) * (R * 1.08);
      ctx.fillStyle = "#121927";
      ctx.strokeStyle = "#c9a24b";
      ctx.lineWidth = 1;
      ctx.fillRect(nx - 3, ny - 3, 6, 6);
      ctx.strokeRect(nx - 3, ny - 3, 6, 6);
      ctx.fillStyle = "#d4dae4";
      ctx.font = "500 11px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(name.toUpperCase(), nx, ny + (a > 0 ? 14 : -8));
    });

    // Center seal text
    ctx.fillStyle = "#9fa6b2";
    ctx.font = "500 11px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(opts.specimen || "M-495", cx, cy - 8);
    ctx.fillStyle = opts.blocked ? "#ffb9b4" : "#e6c77a";
    ctx.font = "500 11px 'IBM Plex Mono', monospace";
    ctx.fillText(opts.sealText || "VERIFIED", cx, cy + 8);
  }

  if (reduced) {
    draw(0);
    return () => {};
  }

  function frame() {
    angle += 0.008;
    draw(angle);
    rafId = window.requestAnimationFrame(frame);
  }
  draw(0);
  rafId = window.requestAnimationFrame(frame);
  return () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
  };
}

export function mountDiagnosticsStrata(canvas, strata) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext("2d");

  function draw() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width || 340));
    const h = Math.max(210, Math.round(rect.height || 240));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const list = strata || [
      { label: "LE v1", color: "#5ca8c7", status: "OBSERVED" },
      { label: "CD v2", color: "#c9a24b", status: "VALIDATED" },
      { label: "ARBITER", color: "#e6c77a", status: "DETERMINISTIC" },
      { label: "FIREWALL", color: "#c94b43", status: "ENFORCED" },
      { label: "RECEIPT", color: "#7ab98c", status: "SHA-256" }
    ];

    const cx = w * 0.44;
    const planeW = Math.min(130, w * 0.38);
    const planeD = planeW * 0.38;
    const stepY = (h - 56) / Math.max(1, list.length);

    list.forEach((item, idx) => {
      const y = 32 + idx * stepY;
      // Isometric diamond plane (ported from ThreeUI diagnostics-panel.html)
      ctx.beginPath();
      ctx.moveTo(cx, y - planeD * 0.45);
      ctx.lineTo(cx + planeW * 0.55, y);
      ctx.lineTo(cx, y + planeD * 0.45);
      ctx.lineTo(cx - planeW * 0.55, y);
      ctx.closePath();

      ctx.fillStyle = "rgba(18, 25, 39, 0.88)";
      ctx.fill();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Connector line to solid side label
      const labelX = cx + planeW * 0.55 + 14;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.beginPath();
      ctx.moveTo(cx + planeW * 0.55, y);
      ctx.lineTo(labelX - 4, y);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "500 11px 'IBM Plex Mono', monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(`${item.label} · ${item.status}`, labelX, y);
    });
  }

  draw();
  window.addEventListener("resize", draw);
  return () => window.removeEventListener("resize", draw);
}
