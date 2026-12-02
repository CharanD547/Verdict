// The closing instrument, drawn by us (no external artwork): a micrometer-style dial with a release ring and an arrestor
// bar that stops short of it. Greyscale with tonal shading; it is only ever the SOURCE for halftone dot-screen plates,
// so the output on screen is dots, never a gradient.
export function drawInstrument(ctx, w, h, { ink = "#000", paper = "#fff", needle = 0.18 } = {}) {
  const dark = paper === "#000";
  const tone = (v) => { const c = Math.round((dark ? 255 - v : v)); return `rgb(${c},${c},${c})`; };   // v: 0 black .. 255 white
  ctx.save();
  ctx.fillStyle = paper; ctx.fillRect(0, 0, w, h);
  const R = Math.min(w * 0.46, h * 0.40), cx = w / 2, cy = h * 0.46;
  ctx.lineCap = "butt";

  // soft contact shadow under the dial (tone only)
  let g = ctx.createRadialGradient(cx, cy + R * 1.0, R * 0.1, cx, cy + R * 1.0, R * 1.15);
  g.addColorStop(0, tone(150)); g.addColorStop(1, tone(255));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy + R * 1.0, R * 1.1, R * 0.22, 0, 0, Math.PI * 2); ctx.fill();

  // machined bezel: ring stroked with a diagonal metal gradient
  g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  g.addColorStop(0, tone(30)); g.addColorStop(0.35, tone(190)); g.addColorStop(0.55, tone(60)); g.addColorStop(1, tone(20));
  ctx.strokeStyle = g; ctx.lineWidth = R * 0.14; ring(ctx, cx, cy, R * 0.97);
  ctx.strokeStyle = tone(0); ctx.lineWidth = R * 0.012; ring(ctx, cx, cy, R * 0.88);

  // dial face: pale, lit from upper left
  g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.05, cx, cy, R * 0.88);
  g.addColorStop(0, tone(250)); g.addColorStop(1, tone(205));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 0.87, 0, Math.PI * 2); ctx.fill();

  // 100 ticks in the outer scale band, long every 10
  ctx.strokeStyle = tone(0);
  for (let i = 0; i < 100; i++) {
    const a = (i / 100) * Math.PI * 2 - Math.PI / 2, long = i % 10 === 0, mid = i % 5 === 0;
    const r1 = R * 0.85, r2 = R * (long ? 0.72 : mid ? 0.77 : 0.8);
    ctx.lineWidth = R * (long ? 0.024 : 0.01);
    line(ctx, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
  }
  // dashed RELEASE ring: drawn, and never reached
  ctx.strokeStyle = tone(0); ctx.setLineDash([R * 0.045, R * 0.04]); ctx.lineWidth = R * 0.016; ring(ctx, cx, cy, R * 0.67); ctx.setLineDash([]);
  // four converging strata (Lender / Borrower / Title / Insurance): arcs of different weight, each starting at a different angle
  ctx.lineCap = "butt";
  for (let k = 0; k < 4; k++) {
    const r = R * (0.5 - k * 0.1), a0 = -Math.PI / 2 + k * 0.62, a1 = a0 + Math.PI * (1.28 - k * 0.1);
    g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, tone(15 + k * 20)); g.addColorStop(1, tone(150 + k * 20));
    ctx.strokeStyle = g; ctx.lineWidth = R * (0.075 - k * 0.006);
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
  }
  // needle, and the policy arrestor block that stops it short of the release ring
  const na = needle * Math.PI * 2 - Math.PI / 2 + 0.55;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(na);
  ctx.fillStyle = tone(0); ctx.fillRect(0, -R * 0.014, R * 0.52, R * 0.028);                 // needle
  ctx.fillRect(R * 0.52, -R * 0.07, R * 0.07, R * 0.14);                                       // arrestor block
  ctx.restore();
  // hub
  ctx.fillStyle = tone(0); ctx.beginPath(); ctx.arc(cx, cy, R * 0.07, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = tone(235); ctx.beginPath(); ctx.arc(cx, cy, R * 0.025, 0, Math.PI * 2); ctx.fill();
  // thimble / barrel: cylinder shading
  const by = cy + R * 1.04, bw = R * 1.5, bh = R * 0.26;
  g = ctx.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, tone(30)); g.addColorStop(0.4, tone(185)); g.addColorStop(1, tone(25));
  ctx.fillStyle = g; ctx.fillRect(cx - bw / 2, by, bw, bh);
  ctx.fillStyle = tone(255);
  for (let i = 0; i < 26; i++) ctx.fillRect(cx - bw / 2 + (i + 0.5) * (bw / 26) - R * 0.005, by + bh * 0.3, R * 0.01, bh * (i % 5 === 0 ? 0.5 : 0.28));
  ctx.restore();
}
function ring(ctx, cx, cy, r) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }

/** Canvas halftone dot screen (our own renderer, used in the workspace; the film uses @paper-design/shaders). */
export function drawHalftone(canvas, { cell = 7, dot = "#141210", ground = "#FFFDF9", invert = false } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || canvas.width, cssH = canvas.clientHeight || canvas.height;
  canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
  const src = document.createElement("canvas"); src.width = Math.ceil(cssW / cell); src.height = Math.ceil(cssH / cell);
  const big = document.createElement("canvas"); big.width = cssW * 2; big.height = cssH * 2;
  drawInstrument(big.getContext("2d"), big.width, big.height);
  const sctx = src.getContext("2d", { willReadFrequently: true });
  sctx.imageSmoothingQuality = "high"; sctx.drawImage(big, 0, 0, src.width, src.height);
  const px = sctx.getImageData(0, 0, src.width, src.height).data;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  ctx.fillStyle = ground; ctx.fillRect(0, 0, cssW, cssH); ctx.fillStyle = dot;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const i = (y * src.width + x) * 4, lum = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
    const k = invert ? lum : 1 - lum; const r = Math.sqrt(k) * cell * 0.64;
    if (r < 0.4) continue;
    ctx.beginPath(); ctx.arc((x + 0.5) * cell, (y + 0.5) * cell, r, 0, Math.PI * 2); ctx.fill();
  }
}
