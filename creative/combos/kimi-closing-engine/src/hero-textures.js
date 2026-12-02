import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function finalizeTex(canvas, { colorSpace = THREE.NoColorSpace, repeatX = 1, repeatY = 1, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic hash PRNG so textures are crisp and reproducible frame-to-frame
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Convert a 1D/2D directional brush heightfield into tangent-space OpenGL normal map
 */
function buildDirectionalBrushNormal(width, height, streaks = 1800, strength = 0.85, horizontal = true) {
  const hField = new Float32Array(width * height);
  for (let i = 0; i < streaks; i++) {
    const pos = Math.floor(hash(i * 1.37) * (horizontal ? height : width));
    const start = Math.floor(hash(i * 2.91) * (horizontal ? width : height));
    const len = 45 + Math.floor(hash(i * 4.73) * 260);
    const amp = (hash(i * 6.13) - 0.5) * 0.6;
    for (let s = 0; s < len; s++) {
      if (horizontal) {
        const x = (start + s) % width;
        hField[pos * width + x] += amp;
      } else {
        const y = (start + s) % height;
        hField[y * width + pos] += amp;
      }
    }
  }

  const [normC, normCtx] = makeCanvas(width, height);
  const img = normCtx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const ym = (y - 1 + height) % height;
    const yp = (y + 1) % height;
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;
      const gx = (hField[y * width + xp] - hField[y * width + xm]) * strength;
      const gy = (hField[yp * width + x] - hField[ym * width + x]) * strength;
      let nx = -gx;
      let ny = gy;
      let nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = (y * width + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  normCtx.putImageData(img, 0, 0);
  return normC;
}

/**
 * Brushed Champagne-Gold Maps (#c9b68a neutral-warm base, varied 0.28–0.45 roughness, directional normal)
 */
export function createBrushedBrassMaps(anisotropy = 8) {
  const w = 1024;
  const h = 512;
  const [colC, colCtx] = makeCanvas(w, h);
  const [rghC, rghCtx] = makeCanvas(w, h);

  // Restrained champagne-gold base (#c9b68a — low saturation, zero orange cast)
  colCtx.fillStyle = '#c9b68a';
  colCtx.fillRect(0, 0, w, h);

  // Roughness centered ~0.36 (92/255) spanning 0.28..0.45 (72..115)
  rghCtx.fillStyle = 'rgb(92,92,92)';
  rghCtx.fillRect(0, 0, w, h);

  for (let i = 0; i < 2000; i++) {
    const y = hash(i * 1.13) * h;
    const x = hash(i * 2.71) * w;
    const len = 90 + hash(i * 3.97) * 340;
    const delta = hash(i * 5.41) - 0.5;
    const lw = 0.5 + hash(i * 7.19) * 1.25;

    const r = Math.round(201 + delta * 24);
    const g = Math.round(182 + delta * 22);
    const b = Math.round(138 + delta * 18);
    colCtx.strokeStyle = `rgba(${r},${g},${b},0.32)`;
    colCtx.lineWidth = lw;
    colCtx.beginPath();
    colCtx.moveTo(x, y);
    colCtx.lineTo(x + len, y);
    colCtx.stroke();

    // Roughness variance strictly within 0.28–0.45 (71..115)
    const rv = Math.max(71, Math.min(115, Math.round(92 - delta * 44)));
    rghCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.55)`;
    rghCtx.lineWidth = lw * 1.1;
    rghCtx.beginPath();
    rghCtx.moveTo(x, y);
    rghCtx.lineTo(x + len, y);
    rghCtx.stroke();
  }

  const normC = buildDirectionalBrushNormal(512, 256, 1500, 0.72, true);

  return {
    map: finalizeTex(colC, { colorSpace: THREE.SRGBColorSpace, repeatX: 2, repeatY: 2, anisotropy }),
    roughnessMap: finalizeTex(rghC, { repeatX: 2, repeatY: 2, anisotropy }),
    normalMap: finalizeTex(normC, { repeatX: 2, repeatY: 2, anisotropy }),
  };
}

/**
 * Dark Anodized Gunmetal / Obsidian Maps (#1a1d26 – #2a2d36 cool slate-metallic) for C-Frame
 */
export function createAnodizedGunmetalMaps(anisotropy = 8) {
  const w = 512;
  const h = 512;
  const [colC, colCtx] = makeCanvas(w, h);
  const [rghC, rghCtx] = makeCanvas(w, h);

  // Subtle cool gunmetal anodized slate base (#1e232e – #2b3140)
  const grad = colCtx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#272c3a');
  grad.addColorStop(0.5, '#202532');
  grad.addColorStop(1, '#2a3040');
  colCtx.fillStyle = grad;
  colCtx.fillRect(0, 0, w, h);

  // Anodized satin roughness ~0.42 (107/255)
  rghCtx.fillStyle = 'rgb(107,107,107)';
  rghCtx.fillRect(0, 0, w, h);

  // Subtle machined grain + bead blast speckles
  for (let i = 0; i < 2200; i++) {
    const x = hash(i * 1.73) * w;
    const y = hash(i * 3.19) * h;
    const d = hash(i * 5.87) - 0.5;
    const r = Math.max(30, Math.min(62, Math.round(42 + d * 18)));
    const g = Math.max(34, Math.min(70, Math.round(48 + d * 20)));
    const b = Math.max(44, Math.min(88, Math.round(61 + d * 24)));
    colCtx.fillStyle = `rgba(${r},${g},${b},0.42)`;
    colCtx.fillRect(x, y, 2.2, 1.5);

    const rv = Math.max(82, Math.min(130, Math.round(107 - d * 36)));
    rghCtx.fillStyle = `rgba(${rv},${rv},${rv},0.48)`;
    rghCtx.fillRect(x, y, 2.5, 2.0);
  }

  const normC = buildDirectionalBrushNormal(256, 256, 950, 0.42, true);

  return {
    map: finalizeTex(colC, { colorSpace: THREE.SRGBColorSpace, repeatX: 2, repeatY: 2, anisotropy }),
    roughnessMap: finalizeTex(rghC, { repeatX: 2, repeatY: 2, anisotropy }),
    normalMap: finalizeTex(normC, { repeatX: 2, repeatY: 2, anisotropy }),
  };
}

/**
 * Brushed Titanium / Satin Steel maps for anvil, spindle, fasteners, arrestor retaining strap
 */
export function createBrushedSteelMaps(anisotropy = 8, tint = '#a5aebc', baseRough = 76) {
  const w = 512;
  const h = 512;
  const [colC, colCtx] = makeCanvas(w, h);
  const [rghC, rghCtx] = makeCanvas(w, h);

  colCtx.fillStyle = tint;
  colCtx.fillRect(0, 0, w, h);
  rghCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rghCtx.fillRect(0, 0, w, h);

  for (let i = 0; i < 1000; i++) {
    const y = hash(i * 1.91) * h;
    const x = hash(i * 4.13) * w;
    const len = 60 + hash(i * 6.37) * 240;
    const d = hash(i * 8.11) - 0.5;
    const lum = Math.max(125, Math.min(205, Math.round(166 + d * 34)));
    colCtx.strokeStyle = `rgba(${lum},${lum + 4},${lum + 10},0.26)`;
    colCtx.lineWidth = 0.7 + hash(i * 2.3) * 1.0;
    colCtx.beginPath();
    colCtx.moveTo(x, y);
    colCtx.lineTo(x + len, y);
    colCtx.stroke();

    const rv = Math.max(54, Math.min(112, Math.round(baseRough - d * 32)));
    rghCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.48)`;
    rghCtx.beginPath();
    rghCtx.moveTo(x, y);
    rghCtx.lineTo(x + len, y);
    rghCtx.stroke();
  }

  const normC = buildDirectionalBrushNormal(256, 256, 800, 0.45, true);

  return {
    map: finalizeTex(colC, { colorSpace: THREE.SRGBColorSpace, repeatX: 2, repeatY: 2, anisotropy }),
    roughnessMap: finalizeTex(rghC, { repeatX: 2, repeatY: 2, anisotropy }),
    normalMap: finalizeTex(normC, { repeatX: 2, repeatY: 2, anisotropy }),
  };
}

/**
 * True tangent-space diamond knurl normal + roughness maps for micrometer thimble & ratchet
 */
export function createDiamondKnurlMaps(anisotropy = 8, repeatX = 12, repeatY = 4) {
  const size = 256;
  const [normC, normCtx] = makeCanvas(size, size);
  const [rghC, rghCtx] = makeCanvas(size, size);

  const normImg = normCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const cells = 8;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = (px / size) * cells;
      const v = (py / size) * cells;
      const d1 = ((u + v) % 1 + 1) % 1;
      const d2 = ((u - v) % 1 + 1) % 1;

      const s1 = d1 < 0.5 ? d1 * 2 : (1 - d1) * 2;
      const s2 = d2 < 0.5 ? d2 * 2 : (1 - d2) * 2;
      const hVal = Math.min(s1, s2);

      const gx = (d1 < 0.5 ? 1 : -1) * (s1 <= s2 ? 1 : 0.25) + (d2 < 0.5 ? 1 : -1) * (s2 < s1 ? 1 : 0.25);
      const gy = (d1 < 0.5 ? 1 : -1) * (s1 <= s2 ? 1 : 0.25) - (d2 < 0.5 ? 1 : -1) * (s2 < s1 ? 1 : 0.25);
      const strength = 1.2;
      let nx = -gx * strength;
      let ny = -gy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (py * size + px) * 4;
      normImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normImg.data[idx + 3] = 255;

      // Valleys matte 0.68 (174), crests satin champagne 0.31 (79) — no blown hotspots
      const rVal = Math.round(174 - hVal * 95);
      rghImg.data[idx] = rVal;
      rghImg.data[idx + 1] = rVal;
      rghImg.data[idx + 2] = rVal;
      rghImg.data[idx + 3] = 255;
    }
  }

  normCtx.putImageData(normImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);

  return {
    normalMap: finalizeTex(normC, { repeatX, repeatY, anisotropy }),
    roughnessMap: finalizeTex(rghC, { repeatX, repeatY, anisotropy }),
  };
}

/**
 * Graduated Champagne-Gold Sleeve Scale (0..20 mm + fine brushed roughness/normal)
 */
export function createSleeveScaleMaps(anisotropy = 8) {
  const w = 1024;
  const h = 1024;
  const [colC, colCtx] = makeCanvas(w, h);
  const [bmpC, bmpCtx] = makeCanvas(w, h);
  const [rghC, rghCtx] = makeCanvas(w, h);

  // Restrained brushed champagne-gold sleeve (#c8b790)
  colCtx.fillStyle = '#c8b790';
  colCtx.fillRect(0, 0, w, h);
  bmpCtx.fillStyle = 'rgb(160,160,160)';
  bmpCtx.fillRect(0, 0, w, h);
  rghCtx.fillStyle = 'rgb(106,106,106)'; // ~0.415 brushed satin base
  rghCtx.fillRect(0, 0, w, h);

  // Fine radial turning lines (along U circumference)
  for (let i = 0; i < 640; i++) {
    const y = hash(i * 3.1) * h;
    const d = hash(i * 9.7) - 0.5;
    colCtx.strokeStyle = `rgba(176,158,116,${0.12 + Math.abs(d) * 0.16})`;
    colCtx.lineWidth = 1.2;
    colCtx.beginPath();
    colCtx.moveTo(0, y);
    colCtx.lineTo(w, y);
    colCtx.stroke();

    const rv = Math.max(76, Math.min(116, Math.round(96 - d * 36)));
    rghCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.48)`;
    rghCtx.lineWidth = 1.4;
    rghCtx.beginPath();
    rghCtx.moveTo(0, y);
    rghCtx.lineTo(w, y);
    rghCtx.stroke();
  }

  const drawAxialScale = (cx) => {
    const yStart = h * 0.14;
    const yEnd = h * 0.86;
    const span = yEnd - yStart;

    [colCtx, bmpCtx, rghCtx].forEach((ctx, i) => {
      const isBump = i === 1;
      const isRough = i === 2;
      ctx.strokeStyle = isBump ? 'rgb(30,30,30)' : isRough ? 'rgb(165,165,165)' : '#121318';
      ctx.fillStyle = isBump ? 'rgb(30,30,30)' : isRough ? 'rgb(165,165,165)' : '#121318';

      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx, yStart - 24);
      ctx.lineTo(cx, yEnd + 24);
      ctx.stroke();

      for (let mm = 0; mm <= 20; mm++) {
        const y = yStart + (mm / 20) * span;
        const isMajor = mm % 5 === 0;
        const tickLen = isMajor ? 46 : 26;
        ctx.lineWidth = isMajor ? 3.4 : 2.0;
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx + tickLen, y);
        ctx.stroke();

        if (isMajor) {
          ctx.save();
          ctx.translate(cx + 68, y);
          ctx.rotate(Math.PI / 2);
          ctx.font = '600 24px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(20 - mm), 0, 0);
          ctx.restore();
        }

        if (mm < 20) {
          const hy = y + span / 40;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(cx, hy);
          ctx.lineTo(cx - 24, hy);
          ctx.stroke();
        }
      }

      ctx.save();
      ctx.translate(cx - 50, h * 0.5);
      ctx.rotate(-Math.PI / 2);
      ctx.font = '500 16px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('0.001mm · M-495', 0, 0);
      ctx.restore();
    });
  };

  drawAxialScale(w * 0.25);
  drawAxialScale(w * 0.75);

  const normC = buildDirectionalBrushNormal(512, 512, 1200, 0.55, true);

  return {
    map: finalizeTex(colC, { colorSpace: THREE.SRGBColorSpace, anisotropy }),
    bumpMap: finalizeTex(bmpC, { anisotropy }),
    roughnessMap: finalizeTex(rghC, { anisotropy }),
    normalMap: finalizeTex(normC, { anisotropy }),
  };
}

/**
 * Thimble Bevel Collar Circumferential Scale (champagne-gold #cbb88b)
 */
export function createThimbleScaleMaps(anisotropy = 8) {
  const w = 1024;
  const h = 256;
  const [colC, colCtx] = makeCanvas(w, h);
  const [bmpC, bmpCtx] = makeCanvas(w, h);
  const [rghC, rghCtx] = makeCanvas(w, h);

  colCtx.fillStyle = '#cbb88b';
  colCtx.fillRect(0, 0, w, h);
  bmpCtx.fillStyle = 'rgb(160,160,160)';
  bmpCtx.fillRect(0, 0, w, h);
  rghCtx.fillStyle = 'rgb(94,94,94)';
  rghCtx.fillRect(0, 0, w, h);

  [colCtx, bmpCtx, rghCtx].forEach((ctx, i) => {
    const isBump = i === 1;
    const isRough = i === 2;
    ctx.strokeStyle = isBump ? 'rgb(30,30,30)' : isRough ? 'rgb(165,165,165)' : '#121318';
    ctx.fillStyle = isBump ? 'rgb(30,30,30)' : isRough ? 'rgb(165,165,165)' : '#121318';

    const divs = 50;
    for (let k = 0; k < divs; k++) {
      const x = (k / divs) * w;
      const major = k % 5 === 0;
      ctx.lineWidth = major ? 3.5 : 2;
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x, h - (major ? 105 : 64));
      ctx.stroke();

      if (major) {
        ctx.save();
        ctx.translate(x, h - 144);
        ctx.rotate(Math.PI / 2);
        ctx.font = '600 24px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(k).padStart(2, '0'), 0, 0);
        ctx.restore();
      }
    }
  });

  return {
    map: finalizeTex(colC, { colorSpace: THREE.SRGBColorSpace, anisotropy }),
    bumpMap: finalizeTex(bmpC, { anisotropy }),
    roughnessMap: finalizeTex(rghC, { anisotropy }),
  };
}

/**
 * Precision Guilloché Arbiter Dial Face (deep obsidian #0b0e16 + champagne #c9b68a ticks)
 */
export function createDialFaceMaps(anisotropy = 8) {
  const size = 1024;
  const [colC, colCtx] = makeCanvas(size, size);
  const [bmpC, bmpCtx] = makeCanvas(size, size);
  const [rghC, rghCtx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  const bg = colCtx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  bg.addColorStop(0, '#121826');
  bg.addColorStop(0.65, '#0b0e16');
  bg.addColorStop(1, '#07090e');
  colCtx.fillStyle = bg;
  colCtx.fillRect(0, 0, size, size);

  bmpCtx.fillStyle = 'rgb(120,120,120)';
  bmpCtx.fillRect(0, 0, size, size);

  rghCtx.fillStyle = 'rgb(104,104,104)';
  rghCtx.fillRect(0, 0, size, size);

  for (let ring = 0; ring < 34; ring++) {
    const baseR = 95 + ring * 9.8;
    const amp = 3.2;
    const lobes = 48;
    const phase = (ring % 2) * (Math.PI / lobes);

    [colCtx, bmpCtx, rghCtx].forEach((ctx, idx) => {
      ctx.beginPath();
      for (let s = 0; s <= 240; s++) {
        const a = (s / 240) * Math.PI * 2;
        const rr = baseR + Math.sin(a * lobes + phase) * amp;
        const px = cx + Math.cos(a) * rr;
        const py = cy + Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (idx === 0) {
        ctx.strokeStyle = 'rgba(201, 182, 138, 0.14)';
        ctx.lineWidth = 1.1;
      } else if (idx === 1) {
        ctx.strokeStyle = 'rgba(185, 185, 185, 0.48)';
        ctx.lineWidth = 1.6;
      } else {
        ctx.strokeStyle = 'rgba(64, 64, 64, 0.55)';
        ctx.lineWidth = 1.3;
      }
      ctx.stroke();
    });
  }

  [448, 434, 378, 368, 224].forEach((r, idx) => {
    colCtx.strokeStyle = idx === 0 || idx === 2 ? 'rgba(201, 182, 138, 0.88)' : 'rgba(201, 182, 138, 0.32)';
    colCtx.lineWidth = idx === 0 ? 3 : 1.5;
    colCtx.beginPath();
    colCtx.arc(cx, cy, r, 0, Math.PI * 2);
    colCtx.stroke();

    bmpCtx.strokeStyle = 'rgb(210,210,210)';
    bmpCtx.lineWidth = idx === 0 ? 3.5 : 1.5;
    bmpCtx.beginPath();
    bmpCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bmpCtx.stroke();
  });

  colCtx.strokeStyle = '#c94b43';
  colCtx.lineWidth = 8;
  colCtx.beginPath();
  colCtx.arc(cx, cy, 412, -Math.PI * 0.28, Math.PI * 0.08);
  colCtx.stroke();

  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2 - Math.PI / 2;
    const isMajor = i % 10 === 0;
    const isMid = i % 5 === 0;
    const rOuter = 434;
    const rInner = isMajor ? 390 : isMid ? 404 : 418;

    colCtx.strokeStyle = isMajor ? '#d8c79d' : 'rgba(201, 182, 138, 0.58)';
    colCtx.lineWidth = isMajor ? 3.4 : isMid ? 2.0 : 1.2;
    colCtx.beginPath();
    colCtx.moveTo(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner);
    colCtx.lineTo(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter);
    colCtx.stroke();

    bmpCtx.strokeStyle = isMajor ? 'rgb(235,235,235)' : 'rgb(185,185,185)';
    bmpCtx.lineWidth = isMajor ? 3.4 : 1.4;
    bmpCtx.beginPath();
    bmpCtx.moveTo(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner);
    bmpCtx.lineTo(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter);
    bmpCtx.stroke();
  }

  colCtx.fillStyle = '#d8c79d';
  colCtx.textAlign = 'center';
  colCtx.font = '600 28px "IBM Plex Mono", monospace';
  colCtx.fillText('M-495', cx, cy - 125);

  colCtx.fillStyle = 'rgba(235, 232, 224, 0.78)';
  colCtx.font = '500 17px "IBM Plex Mono", monospace';
  colCtx.fillText('TRID TOLERANCE ARBITER', cx, cy - 92);

  colCtx.fillStyle = '#c9b68a';
  colCtx.font = '500 20px "IBM Plex Mono", monospace';
  colCtx.fillText('0.001 · HELD', cx, cy + 148);

  colCtx.fillStyle = '#c94b43';
  colCtx.font = '600 16px "IBM Plex Mono", monospace';
  colCtx.fillText('GATE STOP', cx + 225, cy - 115);

  return {
    map: finalizeTex(colC, { colorSpace: THREE.SRGBColorSpace, anisotropy }),
    bumpMap: finalizeTex(bmpC, { anisotropy }),
    roughnessMap: finalizeTex(rghC, { anisotropy }),
  };
}

/**
 * Frame Specification Plaque (dark gunmetal plate with champagne brass lettering)
 */
export function createPlaqueMaps(anisotropy = 8) {
  const w = 1024;
  const h = 320;
  const [colC, colCtx] = makeCanvas(w, h);
  const [bmpC, bmpCtx] = makeCanvas(w, h);

  colCtx.fillStyle = '#12151e';
  colCtx.fillRect(0, 0, w, h);
  bmpCtx.fillStyle = 'rgb(110,110,110)';
  bmpCtx.fillRect(0, 0, w, h);

  colCtx.strokeStyle = '#c9b68a';
  colCtx.lineWidth = 4;
  colCtx.strokeRect(18, 18, w - 36, h - 36);
  bmpCtx.strokeStyle = 'rgb(210,210,210)';
  bmpCtx.lineWidth = 4;
  bmpCtx.strokeRect(18, 18, w - 36, h - 36);

  [colCtx, bmpCtx].forEach((ctx, i) => {
    const isBump = i === 1;
    ctx.fillStyle = isBump ? 'rgb(225,225,225)' : '#d6c59c';
    ctx.textAlign = 'center';
    ctx.font = '600 48px "IBM Plex Mono", monospace';
    ctx.fillText('SPECIMEN M-495', w / 2, 128);
    ctx.fillStyle = isBump ? 'rgb(195,195,195)' : 'rgba(229, 224, 214, 0.88)';
    ctx.font = '500 28px "IBM Plex Mono", monospace';
    ctx.fillText('CURE $615.00 · HUMAN ARBITER', w / 2, 198);
    ctx.fillStyle = isBump ? 'rgb(175,175,175)' : '#c94b43';
    ctx.font = '600 24px "IBM Plex Mono", monospace';
    ctx.fillText('RELEASE_ALLOWED = FALSE', w / 2, 254);
  });

  return {
    map: finalizeTex(colC, { colorSpace: THREE.SRGBColorSpace, anisotropy }),
    bumpMap: finalizeTex(bmpC, { anisotropy }),
  };
}
