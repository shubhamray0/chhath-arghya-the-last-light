// Procedural texture atelier. Every surface in the game is painted at runtime
// on a 2D canvas: no image files are downloaded.

import * as THREE from 'three';
import { clamp, hash2i, lerp, periodicFbm, periodicNoiseXY, smoothstep, TAU } from './utils.js';

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasTexture(canvas, { srgb = false, repeat = true, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function writeRGB(canvas, data) {
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(canvas.width, canvas.height);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
}

function finishColor(canvas, srgb = true) {
  return canvasTexture(canvas, { srgb });
}

// Builds a tangent-space normal map from a height field (0..1, row-major).
function normalFromHeight(heights, size, strength = 5, repeat = true) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const out = img.data;
  for (let y = 0; y < size; y += 1) {
    const yUp = (y - 1 + size) % size;
    const yDn = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xL = (x - 1 + size) % size;
      const xR = (x + 1) % size;
      const hL = heights[y * size + xL];
      const hR = heights[y * size + xR];
      const hU = heights[yUp * size + x];
      const hD = heights[yDn * size + x];
      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * size + x) * 4;
      out[i] = (nx * inv * 0.5 + 0.5) * 255;
      out[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      out[i + 2] = (inv * 0.5 + 0.5) * 255;
      out[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, { srgb: false, repeat });
}

function heightToBump(heights, size, repeat = true) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const out = img.data;
  for (let i = 0; i < heights.length; i += 1) {
    const v = Math.round(clamp(heights[i], 0, 1) * 255);
    out[i * 4] = v;
    out[i * 4 + 1] = v;
    out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, { srgb: false, repeat });
}

/* ------------------------------------------------------------------ */
/* Sandstone: broad erosion, hairline cracks, pits, wet low-roughness  */
/* ------------------------------------------------------------------ */
function makeStoneSet(seed = 7, size = 512) {
  const n = size * size;
  const heights = new Float32Array(n);
  const color = new Uint8ClampedArray(n * 4);
  const rough = new Uint8ClampedArray(n * 4);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;

      const broad = periodicFbm(u, v, 3, 5, seed);
      const mid = periodicFbm(u, v, 10, 4, seed + 31);
      const fine = periodicFbm(u, v, 44, 2, seed + 67);

      // Sparse hairline cracks: soft ridged contours of low-frequency noise.
      const rid = 1 - Math.abs(periodicFbm(u, v, 3, 3, seed + 9) * 2 - 1);
      const crack = smoothstep(0.93, 0.998, rid);
      const pitHash = hash2i(x, y, seed + 333);
      const pit = pitHash > 0.992 ? 0.04 + ((pitHash - 0.992) / 0.008) * 0.13 : 0;

      const h = clamp(broad * 0.52 + mid * 0.3 + fine * 0.18 - crack * 0.05 - pit, 0, 1);
      heights[idx] = h;

      // Pools of damp, polished stone sit beside dry matte islands.
      const wet = smoothstep(0.53, 0.69, periodicFbm(u, v, 2, 3, seed + 50));
      const tint = periodicFbm(u, v, 4, 2, seed + 5) - 0.5;
      const mineral = hash2i(x, y, seed + 88) > 0.976 ? 0.09 : 0;
      let shade = clamp(0.62 + h * 0.48 - crack * 0.1 - pit * 0.45, 0.28, 1.04);
      shade *= 1 - wet * 0.15;
      shade += mineral;

      color[idx * 4] = clamp(shade * (1.0 + tint * 0.09), 0, 1) * 255;
      color[idx * 4 + 1] = clamp(shade * (0.955 + tint * 0.04), 0, 1) * 255;
      color[idx * 4 + 2] = clamp(shade * (0.88 - tint * 0.04), 0, 1) * 255;
      color[idx * 4 + 3] = 255;

      const dryRough = 0.86 + (fine - 0.5) * 0.18;
      const wetRough = 0.21 + (mid - 0.5) * 0.1;
      const r = clamp(lerp(dryRough, wetRough, wet * 0.88), 0.08, 0.98);
      rough[idx * 4] = r * 255;
      rough[idx * 4 + 1] = r * 255;
      rough[idx * 4 + 2] = r * 255;
      rough[idx * 4 + 3] = 255;
    }
  }

  const colorCanvas = makeCanvas(size);
  writeRGB(colorCanvas, color);
  const roughCanvas = makeCanvas(size);
  writeRGB(roughCanvas, rough);
  return {
    map: finishColor(colorCanvas, true),
    normalMap: normalFromHeight(heights, size, 6.6),
    bumpMap: heightToBump(heights, size),
    roughnessMap: canvasTexture(roughCanvas, { srgb: false }),
  };
}

/* ------------------------------------------------------------------ */
/* Wood: stretched grain, growth rings, pores                          */
/* ------------------------------------------------------------------ */
function makeWoodSet(seed = 11, size = 512) {
  const n = size * size;
  const heights = new Float32Array(n);
  const color = new Uint8ClampedArray(n * 4);
  const rough = new Uint8ClampedArray(n * 4);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;

      const warp = periodicFbm(u, v, 3, 3, seed + 1);
      const g =
        0.5 * periodicNoiseXY(u * 8, v * 2, 8, 2, seed + 2) +
        0.32 * periodicNoiseXY(u * 20, v * 6, 20, 6, seed + 3) +
        0.18 * periodicNoiseXY(u * 48, v * 16, 48, 16, seed + 4);
      const ring = Math.sin((u * 7 + warp * 2.4 + g * 0.4) * TAU);
      const lateWood = smoothstep(0.52, 0.98, 1 - Math.abs(ring));
      const pores = periodicNoiseXY(u * 96, v * 24, 96, 24, seed + 8);
      const h = clamp(g * 0.68 + lateWood * 0.22 + pores * 0.1, 0, 1);
      heights[idx] = h;

      const shade = clamp(0.6 + g * 0.38 - lateWood * 0.3 + (pores - 0.5) * 0.09, 0.2, 1.04);
      color[idx * 4] = shade * 1.0 * 255;
      color[idx * 4 + 1] = shade * 0.86 * 255;
      color[idx * 4 + 2] = shade * 0.69 * 255;
      color[idx * 4 + 3] = 255;

      const r = clamp(0.63 + (g - 0.5) * 0.26 + lateWood * 0.1, 0.34, 0.93);
      rough[idx * 4] = r * 255;
      rough[idx * 4 + 1] = r * 255;
      rough[idx * 4 + 2] = r * 255;
      rough[idx * 4 + 3] = 255;
    }
  }

  const colorCanvas = makeCanvas(size);
  writeRGB(colorCanvas, color);
  const roughCanvas = makeCanvas(size);
  writeRGB(roughCanvas, rough);
  return {
    map: finishColor(colorCanvas, true),
    normalMap: normalFromHeight(heights, size, 6),
    bumpMap: heightToBump(heights, size),
    roughnessMap: canvasTexture(roughCanvas, { srgb: false }),
  };
}

/* ------------------------------------------------------------------ */
/* Woven bamboo (soop basket)                                          */
/* ------------------------------------------------------------------ */
function makeWeaveSet(seed = 23, size = 256) {
  const n = size * size;
  const heights = new Float32Array(n);
  const color = new Uint8ClampedArray(n * 4);
  const rough = new Uint8ClampedArray(n * 4);
  const cells = 12;
  const cell = size / cells;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const ix = Math.floor(x / cell);
      const iy = Math.floor(y / cell);
      const over = (ix + iy) % 2 === 0;
      const lx = (x % cell) / cell;
      const ly = (y % cell) / cell;
      const across = over ? ly : lx;
      const along = over ? lx : ly;
      const bulge = Math.pow(Math.sin(across * Math.PI), 0.55);
      const gap = Math.min(across, 1 - across) < 0.085 ? 0.48 : 1;
      const fibre = periodicNoiseXY((x / size) * 72, (y / size) * 20, 72, 20, seed + 3) - 0.5;
      const strand = Math.sin(along * Math.PI) * 0.08;
      const h = clamp((0.28 + bulge * 0.62 - (over ? 0 : 0.1) + strand + fibre * 0.12) * gap, 0, 1);
      heights[idx] = h;

      const shade = clamp(0.48 + bulge * 0.46 - (over ? 0 : 0.12) + fibre * 0.16, 0.15, 1.05) * gap;
      const tint = over ? 1.0 : 0.9;
      color[idx * 4] = shade * 1.02 * tint * 255;
      color[idx * 4 + 1] = shade * 0.83 * tint * 255;
      color[idx * 4 + 2] = shade * 0.58 * tint * 255;
      color[idx * 4 + 3] = 255;

      const r = clamp(0.62 + (1 - bulge) * 0.2 + fibre * 0.1, 0.35, 0.95);
      rough[idx * 4] = r * 255;
      rough[idx * 4 + 1] = r * 255;
      rough[idx * 4 + 2] = r * 255;
      rough[idx * 4 + 3] = 255;
    }
  }

  const colorCanvas = makeCanvas(size);
  writeRGB(colorCanvas, color);
  const roughCanvas = makeCanvas(size);
  writeRGB(roughCanvas, rough);
  return {
    map: finishColor(colorCanvas, true),
    normalMap: normalFromHeight(heights, size, 5.5),
    bumpMap: heightToBump(heights, size),
    roughnessMap: canvasTexture(roughCanvas, { srgb: false }),
  };
}

/* ------------------------------------------------------------------ */
/* River sand with ripples                                             */
/* ------------------------------------------------------------------ */
function makeSandSet(seed = 41, size = 256) {
  const n = size * size;
  const heights = new Float32Array(n);
  const color = new Uint8ClampedArray(n * 4);
  const rough = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const idx = y * size + x;
      const warp = periodicFbm(u, v, 3, 3, seed + 2);
      const ripple = Math.sin((u * 9 + warp * 1.4 + v * 2) * TAU) * 0.5 + 0.5;
      const grain = periodicNoiseXY(u * 96, v * 96, 96, 96, seed + 3);
      const speck = hash2i(x, y, seed + 4);
      const h = clamp(0.38 + ripple * 0.22 + (grain - 0.5) * 0.3 + (speck - 0.5) * 0.16, 0, 1);
      heights[idx] = h;
      const shade = clamp(0.6 + h * 0.34 + (speck - 0.5) * 0.14, 0.25, 1.05);
      color[idx * 4] = clamp(shade * 1.02, 0, 1) * 255;
      color[idx * 4 + 1] = clamp(shade * 0.92, 0, 1) * 255;
      color[idx * 4 + 2] = clamp(shade * 0.76, 0, 1) * 255;
      color[idx * 4 + 3] = 255;
      const r = clamp(0.7 + (grain - 0.5) * 0.2, 0.45, 0.95);
      rough[idx * 4] = r * 255;
      rough[idx * 4 + 1] = r * 255;
      rough[idx * 4 + 2] = r * 255;
      rough[idx * 4 + 3] = 255;
    }
  }
  const colorCanvas = makeCanvas(size);
  writeRGB(colorCanvas, color);
  const roughCanvas = makeCanvas(size);
  writeRGB(roughCanvas, rough);
  return {
    map: finishColor(colorCanvas, true),
    normalMap: normalFromHeight(heights, size, 5),
    bumpMap: heightToBump(heights, size),
    roughnessMap: canvasTexture(roughCanvas, { srgb: false }),
  };
}

/* ------------------------------------------------------------------ */
/* Tileable water ripple normal map                                    */
/* ------------------------------------------------------------------ */
function makeWaterNormal(seed = 61, size = 256) {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const swell = periodicFbm(u, v, 3, 4, seed, 0.52, 1.35);
      const chop = periodicFbm(u, v, 8, 3, seed + 21, 0.5, 0.8);
      const cross = periodicFbm(u, v, 6, 2, seed + 43) * 0.5 + 0.5;
      heights[y * size + x] = clamp(swell * 0.55 + chop * 0.3 + Math.sin(cross * 8.0) * 0.08 + 0.1, 0, 1);
    }
  }
  return { normalMap: normalFromHeight(heights, size, 3.4, true) };
}

/* ------------------------------------------------------------------ */
/* Caustic light net for the riverbed                                  */
/* ------------------------------------------------------------------ */
function makeCausticTexture(seed = 71, size = 256) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const out = img.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const a = 1 - Math.abs(periodicFbm(u, v, 3, 3, seed) * 2 - 1);
      const b = 1 - Math.abs(periodicFbm(u, v, 5, 3, seed + 17) * 2 - 1);
      const c = Math.pow(clamp(a * b, 0, 1), 2.2) * 1.5 + Math.pow(clamp(a, 0, 1), 8) * 0.35;
      const val = clamp(c, 0, 1) * 255;
      const i = (y * size + x) * 4;
      out[i] = val;
      out[i + 1] = val;
      out[i + 2] = val;
      out[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, { srgb: false });
}

/* ------------------------------------------------------------------ */
/* Sprites: soft dots, lamp flames, halos, labels                      */
/* ------------------------------------------------------------------ */
function makeGlowTexture(size = 128) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,244,220,0.92)');
  g.addColorStop(0.5, 'rgba(255,218,160,0.35)');
  g.addColorStop(1, 'rgba(255,200,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(canvas, { srgb: true, repeat: false });
}

function makeSoftTexture(size = 128) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.09)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(canvas, { srgb: true, repeat: false });
}

function makeFlameTexture() {
  const w = 96;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  // Soft outer aura
  let g = ctx.createRadialGradient(w / 2, h * 0.58, 2, w / 2, h * 0.58, w * 0.55);
  g.addColorStop(0, 'rgba(255,170,70,0.55)');
  g.addColorStop(1, 'rgba(255,120,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Teardrop body
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.06);
  ctx.bezierCurveTo(w * 0.78, h * 0.4, w * 0.78, h * 0.86, w / 2, h * 0.94);
  ctx.bezierCurveTo(w * 0.2, h * 0.86, w * 0.2, h * 0.4, w / 2, h * 0.06);
  g = ctx.createLinearGradient(0, h * 0.06, 0, h * 0.95);
  g.addColorStop(0, 'rgba(255,238,180,1)');
  g.addColorStop(0.35, 'rgba(255,196,96,1)');
  g.addColorStop(0.75, 'rgba(255,128,42,0.95)');
  g.addColorStop(1, 'rgba(255,90,26,0.2)');
  ctx.fillStyle = g;
  ctx.fill();
  // White hot core
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.44);
  ctx.bezierCurveTo(w * 0.62, h * 0.62, w * 0.6, h * 0.82, w / 2, h * 0.85);
  ctx.bezierCurveTo(w * 0.4, h * 0.82, w * 0.38, h * 0.62, w / 2, h * 0.44);
  g = ctx.createLinearGradient(0, h * 0.44, 0, h * 0.86);
  g.addColorStop(0, 'rgba(255,255,245,1)');
  g.addColorStop(1, 'rgba(255,225,150,0.3)');
  ctx.fillStyle = g;
  ctx.fill();
  return canvasTexture(canvas, { srgb: true, repeat: false });
}

function makeLabelTexture(text, sub = '') {
  const w = 512;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const r = 34;
  const x = 20;
  const y = 20;
  const ww = w - 40;
  const hh = h - 40;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + ww - r, y);
  ctx.quadraticCurveTo(x + ww, y, x + ww, y + r);
  ctx.lineTo(x + ww, y + hh - r);
  ctx.quadraticCurveTo(x + ww, y + hh, x + ww - r, y + hh);
  ctx.lineTo(x + r, y + hh);
  ctx.quadraticCurveTo(x, y + hh, x, y + hh - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(5,24,30,0.72)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,201,125,0.65)';
  ctx.stroke();
  ctx.fillStyle = '#fff0d6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 44px Georgia, "Times New Roman", serif';
  ctx.fillText(text, w / 2, sub ? h * 0.43 : h * 0.5);
  if (sub) {
    ctx.font = '500 22px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,214,160,0.82)';
    ctx.fillText(sub, w / 2, h * 0.7);
  }
  return canvasTexture(canvas, { srgb: true, repeat: false });
}

function makeClothTexture() {
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const bands = ['#b23a22', '#e08a2b', '#f3d9a4', '#7b2a1d', '#d86a28', '#f0c478'];
  const bandH = size / 18;
  for (let i = 0; i < 18; i += 1) {
    ctx.fillStyle = bands[i % bands.length];
    ctx.fillRect(0, i * bandH, size, bandH + 1);
  }
  // Weave noise and soft folds
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i += 1) {
    const x = i % size;
    const y = Math.floor(i / size);
    const n = (hash2i(x, y, 5) - 0.5) * 26 + Math.sin(y * 0.11) * 10;
    img.data[i * 4] = clamp(img.data[i * 4] + n, 0, 255);
    img.data[i * 4 + 1] = clamp(img.data[i * 4 + 1] + n, 0, 255);
    img.data[i * 4 + 2] = clamp(img.data[i * 4 + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, { srgb: true, repeat: false });
}

function makeFlagTexture() {
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#ff9a2e');
  g.addColorStop(0.55, '#f26b1f');
  g.addColorStop(1, '#c93c17');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // Sun emblem
  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.strokeStyle = 'rgba(255,240,200,0.92)';
  ctx.fillStyle = 'rgba(255,240,200,0.92)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 48, Math.sin(a) * 48);
    ctx.lineTo(Math.cos(a) * (i % 2 === 0 ? 86 : 68), Math.sin(a) * (i % 2 === 0 ? 86 : 68));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Cloth grain
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i += 1) {
    const n = (hash2i(i % size, Math.floor(i / size), 9) - 0.5) * 18;
    img.data[i * 4] = clamp(img.data[i * 4] + n, 0, 255);
    img.data[i * 4 + 1] = clamp(img.data[i * 4 + 1] + n, 0, 255);
    img.data[i * 4 + 2] = clamp(img.data[i * 4 + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, { srgb: true, repeat: false });
}

/* ------------------------------------------------------------------ */
/* Public factory                                                      */
/* ------------------------------------------------------------------ */
export function createTextures() {
  const stone = makeStoneSet(7, 512);
  const wood = makeWoodSet(11, 512);
  const weave = makeWeaveSet(23, 256);
  const sand = makeSandSet(41, 256);
  const water = makeWaterNormal(61, 256);
  const caustics = makeCausticTexture(71, 256);
  const glow = makeGlowTexture(128);
  const soft = makeSoftTexture(128);
  const flame = makeFlameTexture();

  // Clones with different repeats so one set of maps can dress many surfaces.
  const clone = (set, rx, ry) => {
    const out = {};
    for (const [key, tex] of Object.entries(set)) {
      const t = tex.clone();
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
      out[key] = t;
    }
    return out;
  };

  return {
    stone,
    stoneWet: clone(stone, 1.6, 1.6),
    wood,
    woodDark: clone(wood, 1.2, 1.2),
    weave,
    sand,
    waterNormal: water.normalMap,
    caustics,
    glow,
    soft,
    flame,
    cloth: makeClothTexture(),
    flag: makeFlagTexture(),
    labelThekua: makeLabelTexture('Thekua', 'wheat & jaggery prasad'),
    labelCoconut: makeLabelTexture('Coconut', 'for the arghya'),
    labelSugarcane: makeLabelTexture('Sugarcane', 'sweet stalks'),
    labelBanana: makeLabelTexture('Banana', 'a fruitful bunch'),
    labelDiya: makeLabelTexture('Diya', 'the lamp for the soop'),
  };
}
