// Builds the whole ghat diorama at runtime: sky, ghat stones, riverbank,
// water, flora scatter, shrine, stall, banyan tree, boat, toran and lamps.
//
// Sections
//   1. Helpers (UV projection, vertex-colour wear, rock / grass geometry)
//   2. Materials
//   3. Architecture batch (plaza, steps, walls, shrine, stall, tree wood, boat)
//   4. Riverbank + water + riverbed
//   5. Instanced scatter (rocks, pebbles, moss, grass)
//   6. Props and lamps (diyas, toran, lotus, petals, mist, fireflies)
//   7. Update + public API

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createTextures } from './textures.js';
import { createSky } from './sky.js';
import { clamp, hash2i, lerp, mulberry32, pick, rand, smoothstep, TAU } from './utils.js';
import {
  ARGHYA_SPOT,
  PLAZA_Y,
  STAIR_BOTTOM_Z,
  STEP_COUNT,
  STEP_RISE,
  STEP_RUN,
  STEP_TOP_Z,
  STEP_WIDTHS,
  bankBase,
  bankEdge,
  bankYAt,
  groundY,
  stairHalfWidth,
  stepCenterZ,
  stepFrontZ,
  stepIndexAtZ,
  stepTopY,
} from './terrain.js';

export {
  ARGHYA_SPOT,
  PLAZA_Y,
  STAIR_BOTTOM_Z,
  STEP_COUNT,
  STEP_RISE,
  STEP_RUN,
  STEP_TOP_Z,
  STEP_WIDTHS,
  bankYAt,
  groundY,
  stairHalfWidth,
  stepFrontZ,
  stepTopY,
};

const UP = new THREE.Vector3(0, 1, 0);
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _v0 = new THREE.Vector3();

const STONE_TINTS = [
  [1.05, 0.98, 0.9],
  [0.98, 0.97, 0.93],
  [0.9, 0.94, 0.97],
  [1.07, 0.94, 0.82],
  [0.93, 0.9, 0.85],
  [1.01, 1.0, 0.95],
  [1.03, 0.9, 0.8],
  [0.96, 0.91, 0.87],
];
const WOOD_TINTS = [
  [1.02, 0.97, 0.92],
  [0.94, 0.9, 0.86],
  [1.06, 0.98, 0.88],
  [0.88, 0.86, 0.84],
];
const ROCK_COLORS = ['#d8b48d', '#c59b75', '#9da4a4', '#b88f6c', '#e0c29e', '#91847d', '#b58b70', '#d2b08b'];
const PEBBLE_COLORS = ['#cdb39a', '#a39186', '#e2d2bd', '#8f7a6a', '#b7876a', '#748084', '#d6b58f', '#5f6d70'];
const MOSS_COLORS = ['#3e5d2a', '#57762f', '#738f3b', '#365c36', '#8c9a43', '#4c6f3d', '#667d33'];
const GRASS_COLORS = ['#c6d99a', '#a8c480', '#dfd59c', '#92b472', '#b4c18a', '#d8cf8a'];
const MARIGOLD_COLORS = ['#ff9a1f', '#ffb52e', '#ffd04a', '#f47a1c', '#ffc23a', '#ffa52a'];
const PETAL_COLORS = ['#ff9d2e', '#ffbe3d', '#f07a25', '#ffd066'];

/* ------------------------------------------------------------------ */
/* 1. Geometry helpers                                                 */
/* ------------------------------------------------------------------ */

function makeMatrix(px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _dummy.position.set(px, py, pz);
  _dummy.rotation.set(rx, ry, rz);
  _dummy.scale.set(sx, sy, sz);
  _dummy.updateMatrix();
  return _dummy.matrix.clone();
}

// Box-projected UVs in metres so textures keep the same density on every block.
function projectWorldUV(geo, scale = 0.55, ox = 0, oy = 0) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    let u;
    let v;
    if (ax >= ay && ax >= az) {
      u = z * scale + ox;
      v = y * scale + oy;
    } else if (ay >= az) {
      u = x * scale + ox;
      v = z * scale + oy;
    } else {
      u = x * scale + ox;
      v = y * scale + oy;
    }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function scaleUV(geo, su, sv, ou = 0, ov = 0) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * su + ou, uv.getY(i) * sv + ov);
  uv.needsUpdate = true;
}

// Per-vertex tint plus lighter worn edges (second-largest normalised axis).
function tintGeometry(geo, tint = [1, 1, 1], edge = 0.15, seed = 1) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const sx = Math.max(1e-4, (bb.max.x - bb.min.x) * 0.5);
  const sy = Math.max(1e-4, (bb.max.y - bb.min.y) * 0.5);
  const sz = Math.max(1e-4, (bb.max.z - bb.min.z) * 0.5);
  const cx = (bb.max.x + bb.min.x) * 0.5;
  const cy = (bb.max.y + bb.min.y) * 0.5;
  const cz = (bb.max.z + bb.min.z) * 0.5;
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs((x - cx) / sx);
    const ny = Math.abs((y - cy) / sy);
    const nz = Math.abs((z - cz) / sz);
    // Median of the three normalised coordinates is high only at an edge/corner.
    const edgeCoord = nx + ny + nz - Math.min(nx, ny, nz) - Math.max(nx, ny, nz);
    const edgeFactor = smoothstep(0.72, 1.0, edgeCoord);
    const grain = 0.9 + 0.2 * hash2i(Math.round(x * 41 + seed * 7), Math.round(y * 43 + z * 29), seed);
    const wear = edge * edgeFactor * (0.55 + 0.45 * grain);
    colors[i * 3] = tint[0] * grain + wear;
    colors[i * 3 + 1] = tint[1] * grain + wear * 0.95;
    colors[i * 3 + 2] = tint[2] * grain + wear * 0.82;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function nonIndexed(geo) {
  return geo.index ? geo.toNonIndexed() : geo;
}

// Rounded, noise-displaced stone. Merging vertices keeps the shading smooth.
function makeRockGeometry(seed = 1, detail = 2) {
  let geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1 +
      0.19 * Math.sin(x * 2.9 + seed) * Math.cos(z * 2.4 - seed * 0.6) +
      0.12 * Math.sin(y * 3.7 + seed * 1.3) +
      0.055 * Math.sin((x + y + z) * 6.1 + seed);
    pos.setXYZ(i, x * n, y * n * 0.86, z * n);
  }
  geo = mergeVertices(geo, 1e-4);
  geo.computeVertexNormals();
  projectWorldUV(geo, 0.85, seed * 0.37, seed * 0.53);
  return geo;
}

// A tuft of six tapered, bent blades. Unit height, so instance scale sets size.
function makeGrassGeometry(seed = 3) {
  const rng = mulberry32(seed);
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const bladeColors = [
    [0.22, 0.3, 0.12],
    [0.45, 0.62, 0.24],
    [1.05, 1.0, 0.55],
  ];
  const pushVert = (x, y, z, c, u, v) => {
    positions.push(x, y, z);
    colors.push(c[0], c[1], c[2]);
    uvs.push(u, v);
  };
  const blades = 6;
  for (let b = 0; b < blades; b += 1) {
    const angle = (b / blades) * TAU + rand(rng, -0.4, 0.4);
    const bend = rand(rng, 0.25, 0.55);
    const h = rand(rng, 0.72, 1.0);
    const w = rand(rng, 0.055, 0.085);
    const rootR = rand(rng, 0.0, 0.12);
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    // Blade is built along +X (bend direction) then rotated around Y.
    const local = [
      [-w + rootR, 0, 0],
      [w + rootR, 0, 0],
      [rootR + bend * 0.45 - w * 0.65, 0.56 * h, 0],
      [rootR + bend * 0.45 + w * 0.65, 0.56 * h, 0],
      [rootR + bend * 1.15, h, 0],
    ];
    const base = positions.length / 3;
    const cs = [bladeColors[0], bladeColors[0], bladeColors[1], bladeColors[1], bladeColors[2]];
    const vs = [0, 0, 0.56, 0.56, 1];
    const us = [0, 1, 0, 1, 0.5];
    local.forEach((p, k) => {
      const x = p[0] * ca - p[2] * sa;
      const z = p[0] * sa + p[2] * ca;
      pushVert(x, p[1], z, cs[k], us[k], vs[k]);
    });
    indices.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeDiyaGeometry() {
  const profile = [
    [0.001, 0.0],
    [0.075, 0.0],
    [0.105, 0.022],
    [0.122, 0.06],
    [0.118, 0.076],
    [0.103, 0.068],
    [0.094, 0.052],
    [0.032, 0.03],
    [0.001, 0.03],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(profile, 20);
}

function makeBoatHullGeometry() {
  const nz = 18;
  const ns = 8;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  for (let iz = 0; iz <= nz; iz += 1) {
    const t = iz / nz;
    const z = (t - 0.5) * 3.6;
    const taper = Math.pow(Math.max(0.001, Math.sin(Math.PI * t)), 0.55);
    const halfW = 0.62 * taper + 0.015;
    const keel = -0.28 + 0.26 * Math.pow(1 - taper, 1.4);
    for (let is = 0; is <= ns; is += 1) {
      const q = (is / ns) * 2 - 1;
      const x = halfW * q;
      const y = keel + 0.5 * Math.pow(Math.abs(q), 2.0) * (0.55 + 0.45 * taper) + 0.05 * taper;
      positions.push(x, y, z);
      uvs.push((is / ns) * 2.0, t * 4.0);
      const wear = 0.22 * Math.pow(Math.abs(q), 5.0) + 0.08 * Math.sin(t * 19);
      const shade = 0.82 + 0.12 * Math.sin(is * 1.4 + iz * 0.6) + wear;
      colors.push(shade * 1.02, shade * 0.92, shade * 0.82);
    }
  }
  for (let iz = 0; iz < nz; iz += 1) {
    for (let is = 0; is < ns; is += 1) {
      const a = iz * (ns + 1) + is;
      const b = a + 1;
      const c = a + ns + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/* World factory                                                       */
/* ------------------------------------------------------------------ */

export function createWorld(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b222c');
  const tex = createTextures();
  const rng = mulberry32(20261227);
  const uTime = { value: 0 };
  const colliders = [];
  const rawStone = [];
  const rawWood = [];
  const rawBamboo = [];

  /* ---------------- 2. Materials ---------------- */

  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stone.map,
    normalMap: tex.stone.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    bumpMap: tex.stone.bumpMap,
    bumpScale: 0.05,
    roughnessMap: tex.stone.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    color: 0xcbb39b,
    vertexColors: true,
    envMapIntensity: 0.75,
  });

  const soilMat = new THREE.MeshStandardMaterial({
    map: tex.stoneWet.map,
    normalMap: tex.stoneWet.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    bumpMap: tex.stoneWet.bumpMap,
    bumpScale: 0.07,
    roughnessMap: tex.stoneWet.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    color: 0x8f7d68,
    vertexColors: true,
    side: THREE.DoubleSide,
    envMapIntensity: 0.45,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    map: tex.wood.map,
    normalMap: tex.wood.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    bumpMap: tex.wood.bumpMap,
    bumpScale: 0.04,
    roughnessMap: tex.wood.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    color: 0xb38460,
    vertexColors: true,
    envMapIntensity: 0.55,
  });

  const woodMatDS = woodMat.clone();
  woodMatDS.side = THREE.DoubleSide;

  const bambooMat = new THREE.MeshStandardMaterial({
    map: tex.wood.map,
    normalMap: tex.wood.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: tex.wood.roughnessMap,
    roughness: 0.85,
    metalness: 0.0,
    color: 0xb3a263,
    vertexColors: true,
    envMapIntensity: 0.5,
  });

  const rockMat = new THREE.MeshStandardMaterial({
    map: tex.stone.map,
    normalMap: tex.stone.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    bumpMap: tex.stone.bumpMap,
    bumpScale: 0.055,
    roughnessMap: tex.stone.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    color: 0xffffff,
    envMapIntensity: 0.8,
  });

  const mossMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap: tex.stone.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    bumpMap: tex.stone.bumpMap,
    bumpScale: 0.03,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });

  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.3,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader =
      'uniform float uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        float sway = sin(uTime * 1.9 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.7);
        transformed.x += sway * 0.16 * uv.y * (0.35 + uv.y * 0.65);
        transformed.z += cos(uTime * 1.4 + instanceMatrix[3].z * 0.8) * 0.08 * uv.y;`
      );
  };
  grassMat.customProgramCacheKey = () => 'chhath-grass-sway';

  const clothMat = new THREE.MeshStandardMaterial({
    map: tex.cloth,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.25,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a441,
    metalness: 0.85,
    roughness: 0.28,
    envMapIntensity: 1.25,
  });

  const clayMat = new THREE.MeshStandardMaterial({
    color: 0xb7623a,
    roughness: 0.82,
    metalness: 0.0,
    normalMap: tex.stone.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    bumpMap: tex.stone.bumpMap,
    bumpScale: 0.02,
    envMapIntensity: 0.3,
    side: THREE.DoubleSide,
  });

  /* ---------------- Sky, lights ---------------- */

  const sky = createSky(renderer, scene);
  sky.setMap(tex.glow);

  const hemi = new THREE.HemisphereLight(0x74adba, 0x4a3d33, 1.05);
  scene.add(hemi);

  // The single key: a large warm "softbox" positioned camera-left.
  const keyLight = new THREE.DirectionalLight(0xffcfa0, 3.3);
  keyLight.position.set(-18, 24, 16);
  keyLight.target.position.set(0, 0.6, 2.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -18;
  keyLight.shadow.camera.right = 18;
  keyLight.shadow.camera.top = 19;
  keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 72;
  keyLight.shadow.bias = -0.0008;
  keyLight.shadow.normalBias = 0.035;
  keyLight.shadow.radius = 4.5;
  keyLight.shadow.blurSamples = 14;
  scene.add(keyLight, keyLight.target);

  const flickerLights = [];
  function addLampLight(x, y, z, color, intensity, distance) {
    const light = new THREE.PointLight(color, intensity, distance, 2.0);
    light.position.set(x, y, z);
    scene.add(light);
    flickerLights.push({ light, base: intensity, phase: rng() * TAU });
    return light;
  }
  addLampLight(8.3, 3.3, 10.3, 0xffa24f, 26, 9.5); // shrine doorway
  addLampLight(-7.55, 3.35, 9.5, 0xffb060, 15, 7.5); // stall lantern
  addLampLight(1.35, 1.35, 3.4, 0xffa858, 7, 5.5); // lamps on the steps

  /* ---------------- 3. Architecture batch ---------------- */

  const tintOf = (palette) => pick(rng, palette);

  function addRoundedBox(target, w, h, d, x, y, z, opts = {}) {
    const minDim = Math.min(w, h, d);
    const radius = Math.max(0.002, Math.min(opts.radius ?? 0.045, minDim * 0.45));
    let geo = new RoundedBoxGeometry(w, h, d, opts.segments ?? 2, radius);
    geo = nonIndexed(geo);
    projectWorldUV(geo, opts.uvScale ?? 0.55, rand(rng, 0, 9), rand(rng, 0, 9));
    tintGeometry(geo, opts.tint ?? tintOf(STONE_TINTS), opts.edge ?? 0.15, opts.seed ?? Math.floor(rng() * 9999));
    geo.applyMatrix4(makeMatrix(x, y, z, opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0));
    target.push(geo);
    return geo;
  }

  function addStoneBox(w, h, d, x, y, z, opts = {}) {
    return addRoundedBox(rawStone, w, h, d, x, y, z, opts);
  }

  function addStoneCylinder(rTop, rBot, h, x, y, z, opts = {}) {
    let geo = nonIndexed(new THREE.CylinderGeometry(rTop, rBot, h, opts.radial ?? 12, 1, false));
    projectWorldUV(geo, opts.uvScale ?? 0.6, rand(rng, 0, 8), rand(rng, 0, 8));
    tintGeometry(geo, opts.tint ?? tintOf(STONE_TINTS), opts.edge ?? 0.1, opts.seed ?? Math.floor(rng() * 9999));
    geo.applyMatrix4(makeMatrix(x, y, z, opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0));
    rawStone.push(geo);
    return geo;
  }

  function addWoodBox(w, h, d, x, y, z, opts = {}) {
    return addRoundedBox(rawWood, w, h, d, x, y, z, {
      tint: opts.tint ?? tintOf(WOOD_TINTS),
      uvScale: opts.uvScale ?? 0.85,
      edge: opts.edge ?? 0.06,
      radius: opts.radius ?? 0.03,
      segments: opts.segments ?? 1,
      ...opts,
    });
  }

  function addCylinderRaw(target, a, b, rBot, rTop, opts = {}) {
    const dir = _v0.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-5) return;
    let geo = nonIndexed(new THREE.CylinderGeometry(rTop, rBot, len, opts.radial ?? 9, 1, false));
    if (opts.uv) scaleUV(geo, opts.uv[0], opts.uv[1], rand(rng, 0, 1), rand(rng, 0, 1));
    tintGeometry(geo, opts.tint ?? tintOf(WOOD_TINTS), opts.edge ?? 0.05, opts.seed ?? Math.floor(rng() * 9999));
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
    const m = new THREE.Matrix4().compose(a.clone(), q, new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    target.push(geo);
  }

  function addWoodCylinder(a, b, rBot, rTop, opts = {}) {
    addCylinderRaw(rawWood, a, b, rBot, rTop, opts);
  }

  function addBambooCylinder(a, b, r, opts = {}) {
    addCylinderRaw(rawBamboo, a, b, r, r, {
      radial: 8,
      uv: [2, Math.max(1, a.distanceTo(b) * 2.2)],
      tint: [1.08, 1.02, 0.84],
      edge: 0.04,
      ...opts,
    });
  }

  /* ----- Plaza foundation and flagstones ----- */
  addStoneBox(22.4, 1.75, 11.15, 0, 0.52, 12.23, {
    tint: [0.66, 0.62, 0.57],
    edge: 0,
    radius: 0.05,
    segments: 1,
    uvScale: 0.35,
  });

  const slabCols = 9;
  const slabRows = 5;
  const cellW = 21.6 / slabCols;
  const cellD = 11.0 / slabRows;
  for (let r = 0; r < slabRows; r += 1) {
    for (let c = 0; c < slabCols; c += 1) {
      const x = -10.8 + cellW * (c + 0.5) + rand(rng, -0.025, 0.025);
      const z = STEP_TOP_Z + cellD * (r + 0.5) + rand(rng, -0.02, 0.02);
      const w = cellW - 0.075 - rand(rng, 0, 0.035);
      const d = cellD - 0.075 - rand(rng, 0, 0.035);
      const top = PLAZA_Y + rand(rng, -0.013, 0.013);
      // Split a few slabs into two worn halves for a hand-laid look.
      if (rng() < 0.16) {
        const w1 = w * rand(rng, 0.42, 0.58);
        addStoneBox(w1 - 0.03, 0.22, d, x - w * 0.5 + w1 * 0.5, top - 0.11, z, {
          radius: 0.035,
          edge: 0.17,
          tint: tintOf(STONE_TINTS),
        });
        addStoneBox(w - w1 - 0.03, 0.22, d, x + w * 0.5 - (w - w1) * 0.5, top - 0.11 + rand(rng, -0.008, 0.008), z, {
          radius: 0.035,
          edge: 0.17,
          tint: tintOf(STONE_TINTS),
        });
      } else {
        addStoneBox(w, 0.22, d, x, top - 0.11, z, {
          radius: 0.04,
          edge: 0.15,
          tint: tintOf(STONE_TINTS),
          rx: rand(rng, -0.004, 0.004),
          rz: rand(rng, -0.004, 0.004),
        });
      }
    }
  }

  /* ----- Descending steps and their stepped balustrades ----- */
  for (let i = 0; i < STEP_COUNT; i += 1) {
    const w = STEP_WIDTHS[i];
    const top = stepTopY(i);
    const zc = stepCenterZ(i);
    addStoneBox(w + 0.06, 0.46, STEP_RUN + 0.08, 0, top - 0.23, zc, {
      radius: 0.05,
      segments: 3,
      edge: 0.19,
      uvScale: 0.58,
      rx: rand(rng, -0.007, 0.007),
      tint: tintOf(STONE_TINTS),
    });
    for (const side of [-1, 1]) {
      const px = side * (w / 2 + 0.32);
      addStoneBox(0.56, 0.62, STEP_RUN + 0.05, px, top - 0.01, zc, {
        radius: 0.055,
        segments: 2,
        edge: 0.2,
        tint: tintOf(STONE_TINTS),
      });
      addStoneBox(0.68, 0.11, STEP_RUN + 0.14, px, top + 0.355, zc, {
        radius: 0.045,
        edge: 0.22,
        tint: tintOf(STONE_TINTS),
      });
    }
  }
  // Rounded newel stones where the balustrade meets the river.
  for (const side of [-1, 1]) {
    addStoneCylinder(0.24, 0.34, 0.72, side * (STEP_WIDTHS[STEP_COUNT - 1] / 2 + 0.32), 0.22, stepFrontZ(STEP_COUNT - 1) + 0.42, {
      radial: 14,
      tint: tintOf(STONE_TINTS),
      edge: 0.22,
    });
  }

  /* ----- Side walls, back wall, corner pillars, kerbs ----- */
  for (const side of [-1, 1]) {
    for (let k = 0; k < 7; k += 1) {
      const zc = 7.6 + k * 1.5;
      addStoneBox(0.52, 0.76, 1.46, side * 11.08, PLAZA_Y + 0.38, zc, {
        radius: 0.05,
        edge: 0.16,
        tint: tintOf(STONE_TINTS),
      });
      addStoneBox(0.66, 0.12, 1.54, side * 11.08, PLAZA_Y + 0.8, zc, {
        radius: 0.045,
        edge: 0.22,
        tint: tintOf(STONE_TINTS),
      });
    }
    // Front corner pillar
    addStoneBox(0.72, 1.32, 0.72, side * 11.08, PLAZA_Y + 0.66, 6.88, {
      radius: 0.07,
      edge: 0.18,
      tint: tintOf(STONE_TINTS),
    });
    addStoneCylinder(0.24, 0.32, 0.2, side * 11.08, PLAZA_Y + 1.42, 6.88, { radial: 14, edge: 0.2 });
    addStoneCylinder(0.13, 0.2, 0.22, side * 11.08, PLAZA_Y + 1.63, 6.88, { radial: 12, edge: 0.25 });

    // Kerb along the plaza edge beside the staircase opening.
    for (let k = 0; k < 4; k += 1) {
      const xc = side * (3.45 + k * 1.8);
      addStoneBox(1.74, 0.25, 0.44, xc, PLAZA_Y + 0.125 + rand(rng, -0.008, 0.01), 6.8, {
        radius: 0.05,
        edge: 0.2,
        tint: tintOf(STONE_TINTS),
      });
    }
  }
  // Back parapet
  for (let k = 0; k < 10; k += 1) {
    const xc = -9.72 + k * 2.16;
    addStoneBox(2.1, 0.7, 0.5, xc, PLAZA_Y + 0.35, 17.55, {
      radius: 0.05,
      edge: 0.15,
      tint: tintOf(STONE_TINTS),
    });
    addStoneBox(2.16, 0.12, 0.64, xc, PLAZA_Y + 0.76, 17.55, {
      radius: 0.045,
      edge: 0.22,
      tint: tintOf(STONE_TINTS),
    });
  }
  for (const side of [-1, 1]) {
    addStoneBox(0.74, 1.1, 0.74, side * 11.08, PLAZA_Y + 0.55, 17.55, {
      radius: 0.07,
      edge: 0.18,
      tint: tintOf(STONE_TINTS),
    });
    addStoneCylinder(0.2, 0.3, 0.22, side * 11.08, PLAZA_Y + 1.2, 17.55, { radial: 14, edge: 0.2 });
  }

  /* ----- Shrine (Nagara-style turret) ----- */
  const shrineX = 8.4;
  const shrineZ = 8.25;
  const shrinePlinthTop = PLAZA_Y + 0.6;
  addStoneBox(3.4, 0.22, 3.0, shrineX, PLAZA_Y + 0.11, shrineZ, { radius: 0.06, edge: 0.2, tint: [1.06, 0.98, 0.86] });
  addStoneBox(2.8, 0.2, 2.4, shrineX, PLAZA_Y + 0.32, shrineZ, { radius: 0.06, edge: 0.2, tint: [1.0, 0.95, 0.88] });
  addStoneBox(2.4, 0.18, 2.0, shrineX, PLAZA_Y + 0.51, shrineZ, { radius: 0.06, edge: 0.2, tint: [1.04, 0.97, 0.86] });

  const sPillarTints = [
    [1.08, 0.98, 0.84],
    [1.0, 0.94, 0.86],
  ];
  for (const sx of [-0.74, 0.74]) {
    for (const sz of [-0.62, 0.62]) {
      addStoneBox(0.3, 2.0, 0.3, shrineX + sx, shrinePlinthTop + 1.0, shrineZ + sz, {
        radius: 0.05,
        edge: 0.22,
        tint: pick(rng, sPillarTints),
      });
      addStoneBox(0.42, 0.16, 0.42, shrineX + sx, shrinePlinthTop + 0.08, shrineZ + sz, {
        radius: 0.045,
        edge: 0.2,
        tint: [1.05, 0.96, 0.84],
      });
      addStoneBox(0.42, 0.16, 0.42, shrineX + sx, shrinePlinthTop + 1.92, shrineZ + sz, {
        radius: 0.045,
        edge: 0.22,
        tint: [1.05, 0.96, 0.84],
      });
    }
  }
  // Back and side walls of the sanctum
  addStoneBox(1.6, 1.8, 0.26, shrineX, shrinePlinthTop + 1.0, shrineZ - 0.68, { radius: 0.045, edge: 0.12, tint: [0.94, 0.9, 0.86] });
  for (const sx of [-0.82, 0.82]) {
    addStoneBox(0.26, 1.8, 1.46, shrineX + sx, shrinePlinthTop + 1.0, shrineZ, { radius: 0.045, edge: 0.14, tint: [0.96, 0.92, 0.87] });
  }
  // A warm, over-bright sanctum door (HDR colour feeds bloom).
  const sanctumMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.65, 0.62) });
  const sanctum = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.62), sanctumMat);
  sanctum.position.set(shrineX, shrinePlinthTop + 0.93, shrineZ - 0.53);
  scene.add(sanctum);
  const doorDark = new THREE.Mesh(
    new THREE.PlaneGeometry(1.24, 1.72),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.025, 0.012) })
  );
  doorDark.position.set(shrineX, shrinePlinthTop + 0.93, shrineZ - 0.54);
  scene.add(doorDark);
  // Inner lamp silhouette
  const lampSilhouette = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.1, 0.03) })
  );
  lampSilhouette.scale.set(1.2, 0.7, 0.5);
  lampSilhouette.position.set(shrineX, shrinePlinthTop + 0.42, shrineZ - 0.46);
  scene.add(lampSilhouette);

  // Roof slab and stepped shikhara
  addStoneBox(2.34, 0.22, 2.06, shrineX, shrinePlinthTop + 2.11, shrineZ, { radius: 0.055, edge: 0.24, tint: [1.08, 0.97, 0.82] });
  addStoneBox(1.98, 0.12, 1.76, shrineX, shrinePlinthTop + 2.28, shrineZ, { radius: 0.04, edge: 0.22, tint: [0.98, 0.9, 0.8] });
  const towerTiers = [
    [1.62, 0.42, 1.48],
    [1.36, 0.42, 1.24],
    [1.12, 0.42, 1.02],
    [0.88, 0.4, 0.8],
    [0.66, 0.36, 0.6],
    [0.46, 0.32, 0.42],
    [0.3, 0.28, 0.28],
  ];
  let tierY = shrinePlinthTop + 2.55;
  towerTiers.forEach(([w, h, d], idx) => {
    addStoneBox(w, h, d, shrineX, tierY, shrineZ, {
      radius: 0.07,
      segments: 2,
      edge: 0.22,
      uvScale: 0.85,
      tint: idx % 2 === 0 ? [1.1, 0.99, 0.83] : [1.02, 0.93, 0.82],
    });
    // Carved string course under each tier
    addStoneBox(w + 0.1, 0.055, d + 0.1, shrineX, tierY - h * 0.42, shrineZ, {
      radius: 0.025,
      edge: 0.2,
      tint: [1.08, 0.95, 0.8],
    });
    tierY += h + 0.015;
  });
  addStoneCylinder(0.24, 0.3, 0.1, shrineX, tierY + 0.02, shrineZ, { radial: 16, tint: [1.12, 0.96, 0.78], edge: 0.2 });
  addStoneCylinder(0.12, 0.18, 0.16, shrineX, tierY + 0.14, shrineZ, { radial: 14, tint: [1.1, 0.97, 0.8], edge: 0.2 });
  const kalash = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), brassMat);
  kalash.position.set(shrineX, tierY + 0.32, shrineZ);
  scene.add(kalash);
  const kalashTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 10), brassMat);
  kalashTip.position.set(shrineX, tierY + 0.55, shrineZ);
  scene.add(kalashTip);

  // Brass bell hanging in the doorway
  const bell = new THREE.Group();
  const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.115, 0.2, 14, 1, true), brassMat);
  bellBody.material.side = THREE.DoubleSide;
  const bellClapper = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), brassMat);
  bellClapper.position.y = -0.12;
  const bellStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), brassMat);
  bellStem.position.y = 0.17;
  bell.add(bellBody, bellClapper, bellStem);
  bell.position.set(shrineX, shrinePlinthTop + 1.92, shrineZ + 0.7);
  scene.add(bell);

  // Flag pole + cloth flag animated in the vertex shader
  const flagPoleTop = tierY + 1.18;
  addStoneCylinder(0.025, 0.04, 1.15, shrineX, tierY + 0.62, shrineZ, { radial: 8, tint: [0.8, 0.72, 0.55], edge: 0.05 });
  const flagUniforms = { uTime, uMap: { value: tex.flag } };
  const flagMat = new THREE.ShaderMaterial({
    uniforms: flagUniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w = uv.x;
        p.z += sin(uTime * 3.4 + w * 7.0 + uv.y * 2.5) * 0.14 * w;
        p.y += sin(uTime * 2.2 + w * 4.5) * 0.035 * w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(uMap, vUv).rgb;
        gl_FragColor = vec4(c * 1.15, 1.0);
      }`,
  });
  const flagGeo = new THREE.PlaneGeometry(0.95, 0.58, 14, 6);
  flagGeo.translate(0.48, 0, 0);
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(shrineX + 0.02, flagPoleTop - 0.25, shrineZ);
  flag.rotation.y = 0.18;
  flag.castShadow = true;
  scene.add(flag);

  // Colliders for shrine and stall (player is kept outside these footprints).
  colliders.push({ type: 'rect', minX: shrineX - 1.95, maxX: shrineX + 1.95, minZ: shrineZ - 1.75, maxZ: shrineZ + 1.85 });

  /* ----- Stall (bamboo posts, cloth canopy, wooden table) ----- */
  const stall = { x: -7.55, z: 8.6 };
  const postTopY = PLAZA_Y + 2.5;
  for (const [px, pz] of [
    [-8.75, 7.45],
    [-6.35, 7.45],
    [-8.75, 9.7],
    [-6.35, 9.7],
  ]) {
    addBambooCylinder(new THREE.Vector3(px, PLAZA_Y, pz), new THREE.Vector3(px, postTopY, pz), 0.06);
    for (let k = 1; k <= 4; k += 1) {
      const ny = PLAZA_Y + k * 0.52;
      addCylinderRaw(rawBamboo, new THREE.Vector3(px, ny, pz), new THREE.Vector3(px, ny + 0.035, pz), 0.075, 0.075, {
        radial: 8,
        uv: [1, 1],
        tint: [0.92, 0.86, 0.66],
        edge: 0.02,
      });
    }
  }
  // Cross beams
  addBambooCylinder(new THREE.Vector3(-8.75, postTopY - 0.06, 7.45), new THREE.Vector3(-6.35, postTopY - 0.06, 7.45), 0.045);
  addBambooCylinder(new THREE.Vector3(-8.75, postTopY - 0.06, 9.7), new THREE.Vector3(-6.35, postTopY - 0.06, 9.7), 0.045);

  // Cloth canopy with a gentle sag.
  {
    const cw = 2.95;
    const cd = 2.72;
    const geo = new THREE.PlaneGeometry(cw, cd, 14, 12);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const u = clamp((x + cw / 2) / cw, 0, 1);
      const v = clamp((z + cd / 2) / cd, 0, 1);
      const sag = 0.22 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      const tilt = -0.09 * v;
      p.setY(i, sag * -1 + tilt);
    }
    geo.computeVertexNormals();
    const canopy = new THREE.Mesh(geo, clothMat);
    canopy.position.set(stall.x, postTopY + 0.03, stall.z);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    scene.add(canopy);
    // Hanging scalloped valance on the customer-facing edge.
    const valGeo = new THREE.PlaneGeometry(cw, 0.36, 14, 1);
    const vp = valGeo.attributes.position;
    for (let i = 0; i < vp.count; i += 1) {
      const u = (vp.getX(i) + cw / 2) / cw;
      if (vp.getY(i) < 0) vp.setY(i, vp.getY(i) - 0.1 * Math.abs(Math.sin(u * Math.PI * 7)));
    }
    valGeo.computeVertexNormals();
    const valance = new THREE.Mesh(valGeo, clothMat);
    valance.position.set(stall.x, postTopY - 0.14, stall.z + cd / 2 - 0.01);
    scene.add(valance);
  }

  // Table
  addWoodBox(2.3, 0.085, 1.5, stall.x, PLAZA_Y + 0.68, stall.z, { tint: [1.05, 0.96, 0.86], uvScale: 1.0, radius: 0.025 });
  for (const [lx, lz] of [
    [-1.0, -0.6],
    [1.0, -0.6],
    [-1.0, 0.6],
    [1.0, 0.6],
  ]) {
    addWoodBox(0.11, 0.64, 0.11, stall.x + lx, PLAZA_Y + 0.32, stall.z + lz, { tint: tintOf(WOOD_TINTS), radius: 0.02 });
  }
  colliders.push({ type: 'rect', minX: stall.x - 1.32, maxX: stall.x + 1.32, minZ: stall.z - 0.88, maxZ: stall.z + 0.9 });

  const tableTop = PLAZA_Y + 0.725;
  // Brass thali with a stack of thekua
  const thali = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.035, 24), brassMat);
  thali.position.set(stall.x + 0.42, tableTop + 0.02, stall.z - 0.18);
  thali.castShadow = true;
  scene.add(thali);
  for (let k = 0; k < 4; k += 1) {
    const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.035, 18), new THREE.MeshStandardMaterial({ color: 0xb97435, roughness: 0.75, envMapIntensity: 0.3 }));
    cookie.position.set(stall.x + 0.42 + rand(rng, -0.03, 0.03), tableTop + 0.07 + k * 0.038, stall.z - 0.18 + rand(rng, -0.03, 0.03));
    cookie.rotation.y = rand(rng, 0, TAU);
    cookie.castShadow = true;
    scene.add(cookie);
  }
  // Clay pots
  const potProfile = [
    [0.001, 0],
    [0.11, 0],
    [0.19, 0.12],
    [0.2, 0.24],
    [0.14, 0.4],
    [0.125, 0.46],
    [0.155, 0.5],
    [0.14, 0.51],
    [0.1, 0.44],
    [0.1, 0.3],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const potGeo = new THREE.LatheGeometry(potProfile, 20);
  for (const [ox, oz, s] of [
    [-0.68, -0.28, 1.0],
    [-0.35, 0.3, 0.72],
  ]) {
    const pot = new THREE.Mesh(potGeo, clayMat);
    pot.position.set(stall.x + ox, tableTop, stall.z + oz);
    pot.scale.setScalar(s);
    pot.castShadow = true;
    scene.add(pot);
  }
  // Woven soop basket on the table
  const tableSoop = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        [0.001, 0],
        [0.24, 0.02],
        [0.36, 0.12],
        [0.42, 0.24],
        [0.38, 0.24],
        [0.3, 0.12],
        [0.001, 0.08],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      20
    ),
    new THREE.MeshStandardMaterial({
      map: tex.weave.map,
      normalMap: tex.weave.normalMap,
      roughnessMap: tex.weave.roughnessMap,
      roughness: 0.85,
      side: THREE.DoubleSide,
      envMapIntensity: 0.3,
    })
  );
  tableSoop.position.set(stall.x - 0.62, tableTop + 0.02, stall.z + 0.05);
  tableSoop.castShadow = true;
  scene.add(tableSoop);
  // Hanging lantern under the canopy
  const lanternMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.2, 0.08, 0.03),
    emissive: new THREE.Color(3.2, 1.45, 0.5),
    roughness: 0.7,
  });
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), lanternMat);
  lantern.scale.y = 1.25;
  lantern.position.set(stall.x, postTopY - 0.72, stall.z + 0.68);
  addBambooCylinder(new THREE.Vector3(stall.x, postTopY - 0.03, stall.z + 0.68), new THREE.Vector3(stall.x, postTopY - 0.55, stall.z + 0.68), 0.012);
  scene.add(lantern);
  const lanternGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex.glow, color: 0xffb25c, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  lanternGlow.scale.set(1.5, 1.5, 1);
  lanternGlow.position.copy(lantern.position);
  scene.add(lanternGlow);

  /* ----- Banyan-style tree (left) and a smaller tree (outside right wall) ----- */
  function addTree(baseX, baseZ, baseY, leanX, leanZ, mainScale, blobs, seed, targetRaw) {
    const tr = mulberry32(seed);
    // Trunk in three tapering sections
    const p0 = new THREE.Vector3(baseX, baseY - 0.05, baseZ);
    const p1 = new THREE.Vector3(baseX + leanX * 0.35, baseY + 2.3 * mainScale, baseZ + leanZ * 0.35);
    const p2 = new THREE.Vector3(baseX + leanX * 0.8, baseY + 4.7 * mainScale, baseZ + leanZ * 0.8);
    const p3 = new THREE.Vector3(baseX + leanX * 1.15, baseY + 6.5 * mainScale, baseZ + leanZ * 1.15);
    addCylinderRaw(targetRaw, p0, p1, 0.82 * mainScale, 0.62 * mainScale, { radial: 12, uv: [2.4, 3.2], tint: [0.9, 0.86, 0.8], edge: 0.06 });
    addCylinderRaw(targetRaw, p1, p2, 0.62 * mainScale, 0.48 * mainScale, { radial: 11, uv: [2.2, 3.0], tint: [0.86, 0.83, 0.78], edge: 0.06 });
    addCylinderRaw(targetRaw, p2, p3, 0.48 * mainScale, 0.34 * mainScale, { radial: 10, uv: [2.0, 2.8], tint: [0.84, 0.82, 0.78], edge: 0.06 });

    // Buttress roots
    const rootCount = 6;
    for (let r = 0; r < rootCount; r += 1) {
      const a = (r / rootCount) * TAU + rand(tr, -0.3, 0.3);
      const len = rand(tr, 1.5, 2.3) * mainScale;
      const top = new THREE.Vector3(baseX + Math.cos(a) * 0.35, baseY + rand(tr, 1.0, 1.8), baseZ + Math.sin(a) * 0.35);
      const mid = new THREE.Vector3(baseX + Math.cos(a) * len * 0.55, baseY + 0.55, baseZ + Math.sin(a) * len * 0.55);
      const foot = new THREE.Vector3(baseX + Math.cos(a) * len, baseY - 0.12, baseZ + Math.sin(a) * len);
      addCylinderRaw(targetRaw, top, mid, 0.26 * mainScale, 0.2 * mainScale, { radial: 8, uv: [1.4, 1.6], tint: [0.84, 0.8, 0.74], edge: 0.05 });
      addCylinderRaw(targetRaw, mid, foot, 0.2 * mainScale, 0.09 * mainScale, { radial: 8, uv: [1.4, 1.6], tint: [0.8, 0.77, 0.72], edge: 0.05 });
    }

    // Main boughs
    const top = p3.clone();
    const boughEnds = [
      top.clone().add(new THREE.Vector3(3.2 * mainScale, 1.1 * mainScale, -1.3 * mainScale)),
      top.clone().add(new THREE.Vector3(-2.2 * mainScale, 1.4 * mainScale, -1.6 * mainScale)),
      top.clone().add(new THREE.Vector3(1.2 * mainScale, 1.9 * mainScale, 2.2 * mainScale)),
      top.clone().add(new THREE.Vector3(-1.8 * mainScale, 0.9 * mainScale, 1.6 * mainScale)),
    ];
    for (const end of boughEnds) {
      const mid = top.clone().lerp(end, 0.55);
      mid.y += 0.25 * mainScale;
      addCylinderRaw(targetRaw, top, mid, 0.3 * mainScale, 0.2 * mainScale, { radial: 8, uv: [1.2, 2.0], tint: [0.86, 0.82, 0.77], edge: 0.05 });
      addCylinderRaw(targetRaw, mid, end, 0.2 * mainScale, 0.08 * mainScale, { radial: 7, uv: [1.0, 1.6], tint: [0.84, 0.8, 0.74], edge: 0.05 });
    }

    // Hanging aerial roots
    for (let k = 0; k < 9; k += 1) {
      const e = boughEnds[k % boughEnds.length];
      const t = rand(tr, 0.3, 0.95);
      const x = lerp(top.x, e.x, t) + rand(tr, -0.6, 0.6);
      const z = lerp(top.z, e.z, t) + rand(tr, -0.6, 0.6);
      const yStart = lerp(top.y, e.y, t) - 0.15;
      const yEnd = k % 3 === 0 ? baseY + rand(tr, 0.0, 0.2) : rand(tr, baseY + 1.6, yStart - 0.8);
      const sag = rand(tr, -0.18, 0.18);
      addCylinderRaw(
        targetRaw,
        new THREE.Vector3(x, yStart, z),
        new THREE.Vector3(x + sag, (yStart + yEnd) * 0.5, z + sag * 0.5),
        0.035 * mainScale,
        0.026 * mainScale,
        { radial: 5, uv: [0.6, 3.5], tint: [0.82, 0.78, 0.68], edge: 0.03 }
      );
      addCylinderRaw(
        targetRaw,
        new THREE.Vector3(x + sag, (yStart + yEnd) * 0.5, z + sag * 0.5),
        new THREE.Vector3(x + rand(tr, -0.15, 0.15), yEnd, z + rand(tr, -0.15, 0.15)),
        0.026 * mainScale,
        0.02 * mainScale,
        { radial: 5, uv: [0.6, 3.5], tint: [0.8, 0.76, 0.66], edge: 0.03 }
      );
    }

    // Canopy of flattened leaf masses
    const leafGeos = [];
    const center = new THREE.Vector3(baseX + leanX * 1.15 + 0.2, baseY + 7.1 * mainScale, baseZ + leanZ * 1.15);
    for (let k = 0; k < blobs; k += 1) {
      const a = rand(tr, 0, TAU);
      const rad = Math.sqrt(tr()) * rand(tr, 2.4, 4.9) * mainScale;
      const bx = center.x + Math.cos(a) * rad + rand(tr, -1.2, 1.2);
      const bz = center.z + Math.sin(a) * rad * 0.82 + rand(tr, -0.8, 0.8);
      const by = center.y + rand(tr, -1.0, 1.7) * mainScale - rad * 0.1;
      const s = rand(tr, 0.85, 1.7) * mainScale;
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        const n = 1 + 0.16 * Math.sin(pos.getX(i) * 5.1 + k) * Math.cos(pos.getY(i) * 4.3 + k * 0.7);
        pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n, pos.getZ(i) * n);
      }
      geo.scale(s, s * rand(tr, 0.5, 0.72), s * rand(tr, 0.8, 1.1));
      geo.rotateY(rand(tr, 0, TAU));
      geo.translate(bx, by, bz);
      leafGeos.push(geo);
    }
    return { leafGeos, center, top };
  }

  const tree = addTree(-9.0, 14.35, PLAZA_Y, 1.15, -0.95, 1.0, 40, 3301, rawWood);
  const farTree = addTree(11.9, 14.2, PLAZA_Y - 0.2, -0.4, 0.2, 0.72, 15, 4407, rawWood);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.93,
    metalness: 0.0,
    flatShading: true,
    envMapIntensity: 0.3,
  });
  const leafGeos = tree.leafGeos.concat(farTree.leafGeos);
  const leafMesh = new THREE.InstancedMesh(mergeGeometries(leafGeos.map(nonIndexed), false), leafMat, leafGeos.length);
  const leafColors = ['#24452f', '#2f5638', '#3c6438', '#4e7038', '#6d7c3c', '#8a7f3c', '#1f3c30', '#587a44'];
  leafGeos.forEach((geo, i) => {
    geo.computeBoundingBox();
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) / 2;
    const cy = (geo.boundingBox.min.y + geo.boundingBox.max.y) / 2;
    const cz = (geo.boundingBox.min.z + geo.boundingBox.max.z) / 2;
    _color.set(pick(rng, leafColors)).multiplyScalar(rand(rng, 0.85, 1.08));
    leafMesh.setColorAt(i, _color);
    geo.dispose();
    void cx; void cy; void cz;
  });
  leafMesh.instanceColor.needsUpdate = true;
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;
  scene.add(leafMesh);
  colliders.push({ type: 'circle', x: -9.0, z: 14.35, r: 1.15 });

  /* ----- Country boat, moored at the right bank ----- */
  const boatM = makeMatrix(5.4, 0.0, -2.95, 0, -0.38, 0.02);
  {
    const hullGeo = makeBoatHullGeometry();
    hullGeo.applyMatrix4(boatM);
    const hull = new THREE.Mesh(hullGeo, woodMatDS);
    hull.castShadow = true;
    hull.receiveShadow = true;
    scene.add(hull);
    // Thwarts (seats) and prow blocks, merged into the wood batch.
    for (const [tz, y, w, d] of [
      [-0.95, 0.26, 0.6, 0.16],
      [0.0, 0.24, 1.06, 0.18],
      [0.95, 0.26, 0.64, 0.16],
    ]) {
      const local = makeMatrix(0, y, tz, 0, 0, 0);
      void local;
      _dummy.position.set(0, y, tz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      const M = boatM.clone().multiply(_dummy.matrix);
      let g = nonIndexed(new RoundedBoxGeometry(w, 0.055, d, 1, 0.02));
      projectWorldUV(g, 1.0, rand(rng, 0, 5), rand(rng, 0, 5));
      tintGeometry(g, [1.02, 0.94, 0.84], 0.1, 55 + tz * 10);
      g.applyMatrix4(M);
      rawWood.push(g);
      void local;
    }
    // Oar resting in the boat
    const oarA = new THREE.Vector3(-0.2, 0.36, -1.2).applyMatrix4(boatM);
    const oarB = new THREE.Vector3(0.32, 0.42, 1.15).applyMatrix4(boatM);
    addWoodCylinder(oarA, oarB, 0.028, 0.035, { radial: 7, uv: [0.8, 3], tint: [1.04, 0.95, 0.84], edge: 0.04 });
    const bladeA = oarB.clone();
    const bladeB = oarB.clone().add(new THREE.Vector3(0.12, 0.045, 0.62).applyAxisAngle(UP, -0.38));
    let blade = nonIndexed(new RoundedBoxGeometry(0.2, 0.035, 0.62, 1, 0.015));
    // Orient blade roughly along its direction
    projectWorldUV(blade, 1.2, 1, 2);
    tintGeometry(blade, [1.03, 0.95, 0.85], 0.12, 77);
    const bm = makeMatrix((bladeA.x + bladeB.x) / 2, (bladeA.y + bladeB.y) / 2, (bladeA.z + bladeB.z) / 2, 0.04, -0.38, 0);
    blade.applyMatrix4(bm);
    rawWood.push(blade);
  }
  // Mooring post and rope
  const moorPost = new THREE.Vector3(4.98, -0.05, -1.55);
  addWoodCylinder(moorPost.clone().add(new THREE.Vector3(0, -0.5, 0)), moorPost.clone().add(new THREE.Vector3(0, 1.02, 0)), 0.085, 0.07, {
    radial: 9,
    uv: [1.4, 2.6],
    tint: [0.92, 0.85, 0.76],
    edge: 0.08,
  });
  {
    const bow = new THREE.Vector3(0, 0.28, -1.85).applyMatrix4(boatM);
    const ropeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(moorPost.x, 0.82, moorPost.z),
      new THREE.Vector3(moorPost.x + 0.05, 0.55, moorPost.z - 0.1),
      bow.clone().lerp(new THREE.Vector3(moorPost.x, 0.7, moorPost.z), 0.45).add(new THREE.Vector3(0, -0.28, 0)),
      bow,
    ]);
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(ropeCurve, 18, 0.022, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xb9a382, roughness: 0.95, envMapIntensity: 0.3 })
    );
    rope.castShadow = true;
    scene.add(rope);
  }

  /* ----- Toran poles (bamboo) ----- */
  for (const side of [-1, 1]) {
    const x = side * 3.55;
    colliders.push({ type: 'circle', x, z: 6.98, r: 0.3 });
    addBambooCylinder(new THREE.Vector3(x, PLAZA_Y, 6.98), new THREE.Vector3(x, PLAZA_Y + 3.72, 6.98), 0.062);
    for (let k = 1; k <= 7; k += 1) {
      const y = PLAZA_Y + k * 0.46;
      addCylinderRaw(rawBamboo, new THREE.Vector3(x, y, 6.98), new THREE.Vector3(x, y + 0.035, 6.98), 0.078, 0.078, {
        radial: 8,
        uv: [1, 1],
        tint: [0.9, 0.85, 0.65],
        edge: 0.02,
      });
    }
    // A tiny brass pot at the pole top
    const potTop = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), brassMat);
    potTop.position.set(x, PLAZA_Y + 3.8, 6.98);
    potTop.scale.y = 1.2;
    scene.add(potTop);
  }

  /* ----- Merge static batches ----- */
  const ghatMesh = new THREE.Mesh(mergeGeometries(rawStone, false), stoneMat);
  ghatMesh.castShadow = true;
  ghatMesh.receiveShadow = true;
  scene.add(ghatMesh);

  const woodMesh = new THREE.Mesh(mergeGeometries(rawWood, false), woodMat);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  scene.add(woodMesh);

  const bambooMesh = new THREE.Mesh(mergeGeometries(rawBamboo, false), bambooMat);
  bambooMesh.castShadow = true;
  bambooMesh.receiveShadow = true;
  scene.add(bambooMesh);

  /* ----- Riverbank meshes ----- */
  function buildBank(side, seed) {
    const rows = 38;
    const cols = 9;
    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    for (let r = 0; r <= rows; r += 1) {
      const z = lerp(6.64, -4.0, r / rows);
      const edge = bankEdge(z);
      for (let c = 0; c <= cols; c += 1) {
        const t = Math.pow(c / cols, 1.12);
        let x = side * (edge + t * (12.8 - edge));
        let y = bankYAt(x, z) - (c === cols ? 0.22 : 0);
        if (z > 6.55 && y > 1.45) y = Math.min(y, 1.46);
        positions.push(x, y, z);
        uvs.push(x * 0.42, z * 0.42);
        const shade = 0.72 + 0.16 * hash2i(r, c, seed) + 0.09 * Math.sin(x * 1.7 + z);
        const wet = smoothstep(0.3, -0.12, y);
        colors.push(shade * (1 - 0.24 * wet), shade * 0.93 * (1 - 0.08 * wet), shade * 0.84 * (1 - 0.14 * wet));
      }
    }
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const a = r * (cols + 1) + c;
        const b = a + 1;
        const d = a + cols + 1;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, soilMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  buildBank(-1, 51);
  buildBank(1, 67);

  /* ---------------- 4. Riverbed, water, submerged stones ---------------- */

  // Riverbed with caustic light net
  const sandMaps = [tex.sand.map, tex.sand.normalMap, tex.sand.bumpMap, tex.sand.roughnessMap];
  sandMaps.forEach((m) => {
    m.wrapS = THREE.RepeatWrapping;
    m.wrapT = THREE.RepeatWrapping;
    m.repeat.set(16, 16);
  });
  tex.caustics.repeat.set(7, 7);
  const bedGeo = new THREE.PlaneGeometry(84, 86, 70, 70);
  bedGeo.rotateX(-Math.PI / 2);
  {
    const p = bedGeo.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i);
      const localZ = p.getZ(i);
      const worldZ = localZ - 41;
      let y = -0.62 + 0.035 * Math.sin(x * 0.9 + worldZ * 0.6) + 0.025 * Math.sin(x * 2.2 - worldZ * 1.4);
      if (worldZ > STAIR_BOTTOM_Z - 0.1) y = -1.4;
      p.setY(i, y);
    }
    bedGeo.computeVertexNormals();
  }
  const bedMat = new THREE.MeshStandardMaterial({
    map: tex.sand.map,
    normalMap: tex.sand.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    bumpMap: tex.sand.bumpMap,
    bumpScale: 0.04,
    roughnessMap: tex.sand.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    color: 0xc0a17e,
    emissive: new THREE.Color('#63c9bd'),
    emissiveMap: tex.caustics,
    emissiveIntensity: 0.16,
    envMapIntensity: 0.2,
  });
  const bed = new THREE.Mesh(bedGeo, bedMat);
  bed.position.set(0, 0, -41);
  bed.receiveShadow = true;
  scene.add(bed);

  // Clear water: physical transmission refracts the riverbed and stones below.
  const waterNormal = tex.waterNormal;
  waterNormal.wrapS = THREE.RepeatWrapping;
  waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(12, 15);
  waterNormal.anisotropy = 8;
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#8ac4ba'),
    roughness: 0.07,
    metalness: 0.0,
    transmission: 1.0,
    thickness: 0.55,
    ior: 1.333,
    attenuationColor: new THREE.Color('#2f7f86'),
    attenuationDistance: 2.6,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    envMapIntensity: 0.85,
    specularIntensity: 1.0,
    side: THREE.FrontSide,
  });
  const waterGeo = new THREE.PlaneGeometry(360, 340, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(0, 0, -168);
  scene.add(water);

  /* ---------------- 5. Instanced scatter ---------------- */

  const dummy = new THREE.Object3D();
  function place(mesh, i, px, py, pz, sx, sy, sz, rx, ry, rz, colorHex, colorScale = 1) {
    dummy.position.set(px, py, pz);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (colorHex) {
      _color.set(colorHex).multiplyScalar(colorScale);
      mesh.setColorAt(i, _color);
    }
  }

  /* ----- Rocks (bank + waterline + submerged) ----- */
  const rockGeo = makeRockGeometry(17, 2);
  const rockList = [];
  const emergentRocks = []; // {x, y, z, r} tops for moss and grass
  // Bank boulders
  for (const side of [-1, 1]) {
    for (let k = 0; k < 24; k += 1) {
      const z = rand(rng, -1.2, 6.25);
      const edge = bankEdge(z);
      const span = Math.max(0.2, 11.7 - edge);
      const x = side * (edge + rand(rng, 0.15, Math.min(4.0, span)));
      const s = rand(rng, 0.55, 1.25);
      const sy = s * rand(rng, 0.62, 1.0);
      const y = bankYAt(x, z) - 0.2 * s + rand(rng, -0.04, 0.12);
      rockList.push({ x, y, z, sx: s * rand(rng, 0.85, 1.3), sy, sz: s * rand(rng, 0.85, 1.35), ry: rand(rng, 0, TAU), color: pick(rng, ROCK_COLORS), scale: rand(rng, 0.85, 1.1) });
      if (rng() < 0.32) emergentRocks.push({ x, y: y + sy * 0.72, z, r: s * 0.55 });
    }
  }
  // Emergent waterline rocks beside the steps and banks
  for (const side of [-1, 1]) {
    for (let k = 0; k < 7; k += 1) {
      const z = rand(rng, -4.8, -0.9);
      const edge = bankEdge(z);
      const x = side * (edge + rand(rng, 0.05, 1.9));
      const s = rand(rng, 0.35, 0.8);
      const sy = s * rand(rng, 0.7, 0.95);
      const topY = rand(rng, -0.02, 0.28);
      const y = topY - 0.86 * sy;
      rockList.push({ x, y, z, sx: s * rand(rng, 0.9, 1.3), sy, sz: s * rand(rng, 0.9, 1.3), ry: rand(rng, 0, TAU), color: pick(rng, ROCK_COLORS), scale: rand(rng, 0.82, 1.05) });
      emergentRocks.push({ x, y: topY, z, r: s * 0.62 });
    }
  }
  // Submerged stones clearly visible through the water
  const submergedCount = 22;
  for (let k = 0; k < submergedCount; k += 1) {
    const z = rand(rng, -12.0, -2.3);
    const x = rand(rng, -5.2, 5.2);
    // Keep a clear line between the devotee and the Sun's reflection.
    if (Math.abs(x + 0.2) < 0.8 && z > -6) continue;
    const s = rand(rng, 0.32, 0.72);
    const sy = s * rand(rng, 0.68, 0.9);
    const topY = rand(rng, -0.44, -0.09);
    const y = topY - 0.86 * sy;
    rockList.push({ x, y, z, sx: s * rand(rng, 0.9, 1.35), sy, sz: s * rand(rng, 0.9, 1.35), ry: rand(rng, 0, TAU), color: pick(rng, ROCK_COLORS), scale: rand(rng, 0.8, 1.05), submerged: true });
  }
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockList.length);
  rockList.forEach((r, i) => {
    place(rocks, i, r.x, r.y, r.z, r.sx, r.sy, r.sz, rand(rng, -0.3, 0.3), r.ry, rand(rng, -0.25, 0.25), r.color, r.scale);
  });
  rocks.instanceMatrix.needsUpdate = true;
  rocks.instanceColor.needsUpdate = true;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  scene.add(rocks);

  /* ----- Pebbles (~1,700) ----- */
  const PEBBLE_COUNT = 1700;
  const pebbleGeo = new THREE.DodecahedronGeometry(1, 0);
  pebbleGeo.computeVertexNormals();
  projectWorldUV(pebbleGeo, 0.9, 0.2, 0.4);
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, rockMat, PEBBLE_COUNT);
  for (let i = 0; i < PEBBLE_COUNT; i += 1) {
    let x;
    let y;
    let z;
    let s;
    if (i < 520) {
      // Plaza: gather near walls, kerbs, the tree and the stall.
      const mode = rng();
      if (mode < 0.42) {
        z = rand(rng, 7.0, 17.25);
        x = (rng() < 0.5 ? -1 : 1) * rand(rng, 9.0, 10.72);
      } else if (mode < 0.68) {
        x = rand(rng, -10.4, 10.4);
        z = rand(rng, 16.6, 17.2);
      } else if (mode < 0.86) {
        x = (rng() < 0.5 ? -1 : 1) * rand(rng, 3.2, 10.3);
        z = rand(rng, 6.95, 7.36);
      } else {
        const a = rand(rng, 0, TAU);
        const rr = rand(rng, 1.2, 2.8);
        x = -9.0 + Math.cos(a) * rr;
        z = 14.35 + Math.sin(a) * rr;
      }
      s = rand(rng, 0.025, 0.072);
      y = PLAZA_Y + s * 0.42;
    } else if (i < 940) {
      // Steps: corners and tread backs, plus a few on balustrade caps.
      const si = Math.floor(rand(rng, 0, STEP_COUNT));
      const side = rng() < 0.5 ? -1 : 1;
      const halfW = STEP_WIDTHS[si] / 2;
      z = rand(rng, stepFrontZ(si) + 0.05, stepFrontZ(si) + STEP_RUN - 0.03);
      x = side * rand(rng, halfW - 0.92, halfW - 0.05);
      s = rand(rng, 0.022, 0.058);
      y = stepTopY(si) + s * 0.4;
      if (rng() < 0.12) {
        x = side * rand(rng, halfW + 0.08, halfW + 0.5);
        y = stepTopY(si) + 0.415 + s * 0.4;
      }
    } else if (i < 1380) {
      // Riverbed pebbles seen through the water
      z = rand(rng, -9.5, -1.8);
      x = rand(rng, -5.4, 5.4);
      s = rand(rng, 0.03, 0.085);
      y = Math.max(-0.6, -0.15 - (STAIR_BOTTOM_Z - z) * 0.35) + s * 0.32;
    } else if (i < 1600) {
      // Riverbank
      z = rand(rng, -1.6, 6.35);
      const edge = bankEdge(z);
      x = (rng() < 0.5 ? -1 : 1) * rand(rng, edge + 0.12, 11.5);
      s = rand(rng, 0.03, 0.08);
      y = bankYAt(x, z) + s * 0.32;
    } else {
      // Extra gravel around tree roots and stall legs
      if (rng() < 0.5) {
        const a = rand(rng, 0, TAU);
        const rr = rand(rng, 1.05, 2.6);
        x = -9.0 + Math.cos(a) * rr;
        z = 14.35 + Math.sin(a) * rr;
      } else {
        x = stall.x + rand(rng, -1.45, 1.45);
        z = stall.z + rand(rng, -1.05, 1.1);
      }
      s = rand(rng, 0.025, 0.065);
      y = PLAZA_Y + s * 0.4;
    }
    place(pebbleMesh, i, x, y, z, s * rand(rng, 0.8, 1.3), s * rand(rng, 0.5, 0.9), s * rand(rng, 0.8, 1.3), rand(rng, 0, TAU), rand(rng, 0, TAU), rand(rng, 0, TAU), pick(rng, PEBBLE_COLORS), rand(rng, 0.85, 1.08));
  }
  pebbleMesh.instanceMatrix.needsUpdate = true;
  pebbleMesh.instanceColor.needsUpdate = true;
  pebbleMesh.castShadow = false;
  pebbleMesh.receiveShadow = true;
  scene.add(pebbleMesh);

  /* ----- Moss clumps (~900) ----- */
  const MOSS_COUNT = 900;
  const mossGeo = new THREE.IcosahedronGeometry(1, 1);
  const mossMesh = new THREE.InstancedMesh(mossGeo, mossMat, MOSS_COUNT);
  for (let i = 0; i < MOSS_COUNT; i += 1) {
    let x;
    let y;
    let z;
    let rad;
    if (i < 290) {
      // Steps: moss in the corners and along riser feet
      const si = Math.floor(rand(rng, 0, STEP_COUNT));
      const side = rng() < 0.5 ? -1 : 1;
      const halfW = STEP_WIDTHS[si] / 2;
      if (rng() < 0.3) {
        x = side * rand(rng, halfW + 0.08, halfW + 0.52);
        z = rand(rng, stepFrontZ(si) + 0.08, stepFrontZ(si) + STEP_RUN - 0.06);
        y = stepTopY(si) + 0.415;
      } else {
        x = side * rand(rng, halfW - 0.95, halfW - 0.04);
        z = rand(rng, stepFrontZ(si) + 0.035, stepFrontZ(si) + STEP_RUN * 0.42);
        y = stepTopY(si) + 0.004;
      }
      rad = rand(rng, 0.045, 0.16);
    } else if (i < 540) {
      // Plaza edges, wall bases, kerbs, tree roots and stall legs
      const mode = rng();
      if (mode < 0.36) {
        z = rand(rng, 7.0, 17.2);
        x = (rng() < 0.5 ? -1 : 1) * rand(rng, 10.25, 10.82);
        y = PLAZA_Y + 0.004;
      } else if (mode < 0.58) {
        x = rand(rng, -10.5, 10.5);
        z = rand(rng, 17.05, 17.3);
        y = PLAZA_Y + 0.004;
      } else if (mode < 0.84) {
        x = (rng() < 0.5 ? -1 : 1) * rand(rng, 3.25, 10.25);
        z = rand(rng, 6.7, 7.02);
        y = PLAZA_Y + 0.255;
      } else if (mode < 0.93) {
        const a = rand(rng, 0, TAU);
        const rr = rand(rng, 0.8, 2.4);
        x = -9.0 + Math.cos(a) * rr;
        z = 14.35 + Math.sin(a) * rr;
        y = PLAZA_Y + 0.004;
      } else {
        x = stall.x + pick(rng, [-1.06, 1.06]) + rand(rng, -0.1, 0.1);
        z = stall.z + rand(rng, -0.65, 0.65);
        y = PLAZA_Y + 0.004;
      }
      rad = rand(rng, 0.05, 0.2);
    } else if (i < 790) {
      // Riverbank slopes
      z = rand(rng, -0.5, 6.35);
      const edge = bankEdge(z);
      x = (rng() < 0.5 ? -1 : 1) * rand(rng, edge + 0.05, 11.55);
      y = bankYAt(x, z) + 0.004;
      rad = rand(rng, 0.055, 0.2);
    } else if (i < 845) {
      // On emergent rocks
      const r = pick(rng, emergentRocks.length ? emergentRocks : [{ x: 4.8, y: 0.05, z: -2, r: 0.5 }]);
      const a = rand(rng, 0, TAU);
      const rr = rand(rng, 0, r.r * 0.75);
      x = r.x + Math.cos(a) * rr;
      z = r.z + Math.sin(a) * rr;
      y = r.y - rr * 0.22;
      rad = rand(rng, 0.04, 0.11);
    } else {
      // Balustrade caps and bank rocks
      const r = pick(rng, emergentRocks.length ? emergentRocks : [{ x: 5.2, y: 0.1, z: -1.6, r: 0.5 }]);
      x = r.x + rand(rng, -r.r * 0.6, r.r * 0.6);
      z = r.z + rand(rng, -r.r * 0.6, r.r * 0.6);
      y = r.y - 0.02;
      rad = rand(rng, 0.05, 0.15);
    }
    const sx = rad * rand(rng, 0.85, 1.45);
    const sy = rad * rand(rng, 0.26, 0.46);
    const sz = rad * rand(rng, 0.85, 1.45);
    place(mossMesh, i, x, y + sy * 0.35, z, sx, sy, sz, rand(rng, -0.15, 0.15), rand(rng, 0, TAU), rand(rng, -0.15, 0.15), pick(rng, MOSS_COLORS), rand(rng, 0.82, 1.1));
  }
  mossMesh.instanceMatrix.needsUpdate = true;
  mossMesh.instanceColor.needsUpdate = true;
  mossMesh.castShadow = false;
  mossMesh.receiveShadow = true;
  scene.add(mossMesh);

  /* ----- Grass tufts and reeds (~1,450) ----- */
  const GRASS_COUNT = 1450;
  const grassGeo = makeGrassGeometry(97);
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_COUNT);
  for (let i = 0; i < GRASS_COUNT; i += 1) {
    let x;
    let y;
    let z;
    let sc;
    let xz = 1.25;
    if (i < 400) {
      const si = Math.floor(rand(rng, 0, STEP_COUNT));
      const side = rng() < 0.5 ? -1 : 1;
      const halfW = STEP_WIDTHS[si] / 2;
      x = side * rand(rng, halfW - 0.88, halfW - 0.05);
      z = rand(rng, stepFrontZ(si) + 0.025, stepFrontZ(si) + STEP_RUN * 0.4);
      y = stepTopY(si) - 0.006;
      sc = rand(rng, 0.1, 0.23);
    } else if (i < 880) {
      z = rand(rng, -1.2, 6.32);
      const edge = bankEdge(z);
      x = (rng() < 0.5 ? -1 : 1) * rand(rng, edge + 0.08, 11.7);
      y = bankYAt(x, z) - 0.01;
      sc = rand(rng, 0.11, 0.27);
    } else if (i < 1040) {
      const mode = rng();
      if (mode < 0.42) {
        z = rand(rng, 7.0, 17.15);
        x = (rng() < 0.5 ? -1 : 1) * rand(rng, 10.35, 10.78);
        y = PLAZA_Y - 0.01;
      } else if (mode < 0.72) {
        x = (rng() < 0.5 ? -1 : 1) * rand(rng, 3.3, 10.2);
        z = rand(rng, 6.68, 6.98);
        y = PLAZA_Y + 0.24;
      } else if (mode < 0.86) {
        x = rand(rng, -10.5, 10.5);
        z = rand(rng, 17.05, 17.3);
        y = PLAZA_Y + 0.24;
      } else {
        const a = rand(rng, 0, TAU);
        const rr = rand(rng, 0.95, 2.5);
        x = -9.0 + Math.cos(a) * rr;
        z = 14.35 + Math.sin(a) * rr;
        y = PLAZA_Y - 0.01;
      }
      sc = rand(rng, 0.1, 0.22);
    } else if (i < 1270) {
      // Taller reeds leaning over the water at the bank edge
      z = rand(rng, -2.4, 1.9);
      const side = rng() < 0.5 ? -1 : 1;
      const edge = bankEdge(z);
      x = side * (edge + rand(rng, -0.15, 0.75));
      y = Math.max(bankYAt(x, z) - 0.04, -0.3);
      sc = rand(rng, 0.34, 0.68);
      xz = 0.85;
    } else {
      // Tufts tucked beside shoreline rocks and on the doorsteps of the shrine
      if (rng() < 0.5) {
        const r = pick(rng, emergentRocks.length ? emergentRocks : [{ x: 5, y: 0, z: -1, r: 0.4 }]);
        x = r.x + rand(rng, -r.r, r.r);
        z = r.z + rand(rng, -r.r, r.r);
        y = r.y - 0.05;
        sc = rand(rng, 0.13, 0.28);
      } else {
        x = 7.15 + rand(rng, -0.15, 0.15);
        z = rand(rng, 6.65, 7.0);
        y = PLAZA_Y - 0.01;
        sc = rand(rng, 0.1, 0.2);
      }
    }
    place(grassMesh, i, x, y, z, sc * xz, sc, sc * xz, rand(rng, -0.08, 0.08), rand(rng, 0, TAU), rand(rng, -0.08, 0.08), pick(rng, GRASS_COLORS), rand(rng, 0.85, 1.08));
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  grassMesh.instanceColor.needsUpdate = true;
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;
  grassMesh.frustumCulled = false;
  scene.add(grassMesh);

  /* ---------------- 6. Props and lamps ---------------- */

  // Diya factory
  const diyaGeo = makeDiyaGeometry();
  const flameProto = new THREE.SpriteMaterial({
    map: tex.flame,
    color: 0xffe2b0,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowProto = new THREE.SpriteMaterial({
    map: tex.glow,
    color: 0xffa451,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const diyaBowlGeo = diyaGeo.clone();

  const diyas = [];

  function createDiya(scale = 1, glowMul = 1) {
    const group = new THREE.Group();
    const bowl = new THREE.Mesh(diyaBowlGeo, clayMat);
    bowl.scale.setScalar(scale);
    bowl.receiveShadow = true;
    group.add(bowl);
    const flame = new THREE.Sprite(flameProto.clone());
    flame.position.y = 0.17 * scale;
    group.add(flame);
    const glow = new THREE.Sprite(glowProto.clone());
    glow.position.y = 0.2 * scale;
    group.add(glow);
    return {
      group,
      flame,
      glow,
      baseFlameW: 0.13 * scale,
      baseFlameH: 0.2 * scale,
      baseGlow: 0.72 * scale * glowMul,
      phase: rng() * TAU,
      flickerSpeed: rand(rng, 8.5, 13.5),
    };
  }

  function addDiya(x, y, z, scale = 1, glowMul = 1) {
    const d = createDiya(scale, glowMul);
    d.group.position.set(x, y, z);
    scene.add(d.group);
    diyas.push(d);
    return d;
  }

  // Lamps climbing the steps, alternating sides
  for (let i = 0; i < STEP_COUNT; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (STEP_WIDTHS[i] / 2 - 0.22);
    addDiya(x, stepTopY(i) + 0.005, stepFrontZ(i) + 0.13, rand(rng, 0.92, 1.12));
  }
  // Lamps by the toran poles and along the plaza front
  addDiya(-2.95, PLAZA_Y + 0.01, 6.98, 1.1);
  addDiya(2.95, PLAZA_Y + 0.01, 6.98, 1.1);
  // Lamps on the shrine plinth and beside the stall
  addDiya(shrineX - 1.32, PLAZA_Y + 0.225, shrineZ + 1.18, 1.05);
  addDiya(shrineX + 1.32, PLAZA_Y + 0.225, shrineZ + 1.18, 1.05);
  addDiya(stall.x - 1.15, PLAZA_Y + 0.01, stall.z + 1.0, 1.0);
  // Plaza corner lamps
  addDiya(-10.35, PLAZA_Y + 0.01, 7.25, 1.15, 1.1);
  addDiya(10.35, PLAZA_Y + 0.01, 16.85, 1.15, 1.1);
  addDiya(-10.35, PLAZA_Y + 0.01, 16.85, 1.15, 1.1);

  // Floating diyas on the river
  const floatingDiyas = [];
  for (let k = 0; k < 15; k += 1) {
    let x = rand(rng, -7.5, 7.5);
    let z = rand(rng, -11.5, -2.2);
    if (Math.abs(x) < 1.4 && z > -6.5) {
      x = (x < 0 ? -1 : 1) * rand(rng, 1.8, 4.6);
    }
    const d = createDiya(rand(rng, 0.95, 1.3), 1.2);
    d.group.position.set(x, -0.004, z);
    d.baseX = x;
    d.baseZ = z;
    d.baseY = -0.004;
    d.driftAmp = rand(rng, 0.18, 0.5);
    d.driftSpeed = rand(rng, 0.14, 0.3);
    d.rotBase = rand(rng, 0, TAU);
    d.rotSpeed = rand(rng, -0.25, 0.25);
    d.isFloating = true;
    d.group.visible = true;
    scene.add(d.group);
    diyas.push(d);
    floatingDiyas.push(d);
  }
  // Extra lamps that appear when the arghya is accepted
  const finaleDiyas = [];
  for (let k = 0; k < 12; k += 1) {
    const side = k % 2 === 0 ? -1 : 1;
    const x = side * rand(rng, 1.7, 5.6);
    const z = rand(rng, -6.8, -1.7);
    const d = createDiya(rand(rng, 1.0, 1.35), 1.35);
    d.group.position.set(x, -0.004, z);
    d.group.visible = false;
    d.baseX = x;
    d.baseZ = z;
    d.baseY = -0.004;
    d.driftAmp = rand(rng, 0.25, 0.6);
    d.driftSpeed = rand(rng, 0.16, 0.32);
    d.rotBase = rand(rng, 0, TAU);
    d.rotSpeed = rand(rng, -0.3, 0.3);
    d.isFloating = true;
    scene.add(d.group);
    diyas.push(d);
    finaleDiyas.push(d);
  }

  // Marigold garlands: toran over the steps + arch over the shrine door
  const marigoldItems = [];
  {
    // Toran swag
    const n = 62;
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      const x = lerp(-3.55, 3.55, t);
      const y = PLAZA_Y + 3.58 - 0.88 * (1 - Math.pow(x / 3.55, 2)) + rand(rng, -0.035, 0.035);
      const z = 6.98 + Math.sin(i * 1.9) * 0.035 + rand(rng, -0.02, 0.02);
      marigoldItems.push({ x, y, z, s: rand(rng, 0.058, 0.082) });
    }
    // Hanging strands at the poles
    for (const side of [-1, 1]) {
      for (let k = 0; k < 11; k += 1) {
        marigoldItems.push({ x: side * 3.55 + rand(rng, -0.03, 0.03), y: PLAZA_Y + 3.52 - k * 0.062, z: 6.98 + rand(rng, -0.04, 0.04), s: rand(rng, 0.052, 0.07) });
      }
    }
    // Shrine doorway arch + strands
    const archY = shrinePlinthTop + 2.02;
    for (let i = 0; i < 21; i += 1) {
      const t = i / 20;
      const x = lerp(shrineX - 0.86, shrineX + 0.86, t);
      const y = archY - 0.44 * (1 - Math.pow((x - shrineX) / 0.86, 2)) + rand(rng, -0.025, 0.025);
      marigoldItems.push({ x, y, z: shrineZ + 0.98 + rand(rng, -0.025, 0.025), s: rand(rng, 0.048, 0.066) });
    }
    for (const sx of [-0.86, 0.86]) {
      for (let k = 0; k < 9; k += 1) {
        const t = k / 8;
        marigoldItems.push({ x: shrineX + sx + rand(rng, -0.025, 0.025), y: archY + 0.02 - t * 0.63, z: shrineZ + 0.98 + rand(rng, -0.03, 0.03), s: rand(rng, 0.045, 0.062) });
      }
    }
  }
  const marigoldGeo = new THREE.IcosahedronGeometry(1, 1);
  const marigoldMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, metalness: 0.0, envMapIntensity: 0.35 });
  const marigolds = new THREE.InstancedMesh(marigoldGeo, marigoldMat, marigoldItems.length);
  marigoldItems.forEach((m, i) => {
    place(marigolds, i, m.x, m.y, m.z, m.s, m.s * 0.92, m.s, rand(rng, 0, TAU), rand(rng, 0, TAU), 0, pick(rng, MARIGOLD_COLORS), rand(rng, 0.88, 1.08));
  });
  marigolds.instanceMatrix.needsUpdate = true;
  marigolds.instanceColor.needsUpdate = true;
  marigolds.castShadow = true;
  scene.add(marigolds);

  // Lotus flowers and lily pads (floating props)
  const lilyMatA = new THREE.MeshStandardMaterial({ color: 0x315c3d, roughness: 0.55, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.4 });
  const lilyMatB = new THREE.MeshStandardMaterial({ color: 0x4f7a40, roughness: 0.5, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.4 });
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xffd9de, roughness: 0.5, emissive: 0x5c1f2b, emissiveIntensity: 0.25, side: THREE.DoubleSide });
  const petalMatInner = new THREE.MeshStandardMaterial({ color: 0xffe9dc, roughness: 0.5, emissive: 0x4a2620, emissiveIntensity: 0.2, side: THREE.DoubleSide });
  const lotusCenterMat = new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.55, emissive: 0x4a3208, emissiveIntensity: 0.3 });

  const pads = [];
  for (let k = 0; k < 16; k += 1) {
    const a = rand(rng, 0, TAU);
    const r = rand(rng, 1.4, 7.2);
    const x = Math.cos(a) * r;
    const z = -4.4 + Math.sin(a) * r * 0.85;
    if (z > -1.7) continue;
    const pad = new THREE.Mesh(new THREE.CircleGeometry(rand(rng, 0.16, 0.36), 16, 0.3, TAU - 0.55), k % 2 ? lilyMatA : lilyMatB);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = rand(rng, 0, TAU);
    pad.position.set(x, 0.018, z);
    scene.add(pad);
    pads.push(pad);
  }
  // Single petal geometry reused for every lotus
  const lotusPetalGeo = new THREE.SphereGeometry(1, 8, 6);
  lotusPetalGeo.scale(0.085, 0.03, 0.2);
  lotusPetalGeo.translate(0, 0, 0.17);
  function makeLotus(x, z, scale = 1) {
    const g = new THREE.Group();
    for (let layer = 0; layer < 2; layer += 1) {
      const count = layer === 0 ? 9 : 7;
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * TAU + layer * 0.35;
        const petal = new THREE.Mesh(lotusPetalGeo, layer === 0 ? petalMat : petalMatInner);
        petal.rotation.y = a;
        petal.rotation.x = layer === 0 ? -0.42 : -0.82;
        if (layer === 1) petal.scale.setScalar(0.72);
        g.add(petal);
      }
    }
    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), lotusCenterMat);
    heart.scale.y = 0.8;
    heart.position.y = 0.1;
    g.add(heart);
    g.position.set(x, 0.035, z);
    g.scale.setScalar(scale);
    scene.add(g);
    pads.push(g);
    return g;
  }
  makeLotus(-3.1, -4.9, 1.25);
  makeLotus(2.9, -5.6, 1.1);
  makeLotus(-4.9, -7.3, 1.0);
  makeLotus(4.3, -7.9, 1.3);
  makeLotus(0.9, -9.3, 1.05);
  makeLotus(-6.2, -3.1, 0.9);

  // Marigold petals drifting on the water
  const PETAL_COUNT = 130;
  const petalGeo = new THREE.CircleGeometry(0.05, 6);
  const petalInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const petals = new THREE.InstancedMesh(petalGeo, petalInstMat, PETAL_COUNT);
  const petalData = [];
  for (let i = 0; i < PETAL_COUNT; i += 1) {
    const x = rand(rng, -8, 8);
    const z = rand(rng, -12.5, -1.4);
    petalData.push({ x, z, ph: rand(rng, 0, TAU), scale: rand(rng, 0.7, 1.6), speed: rand(rng, 0.12, 0.45), drift: rand(rng, 0.12, 0.4) });
    _color.set(pick(rng, PETAL_COLORS)).multiplyScalar(rand(rng, 0.85, 1.1));
    petals.setColorAt(i, _color);
  }
  petals.instanceColor.needsUpdate = true;
  petals.frustumCulled = false;
  scene.add(petals);

  // Mist layers in depth
  const mists = [];
  for (let i = 0; i < 11; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: tex.soft,
      color: new THREE.Color(i % 3 === 0 ? '#d6c6b4' : '#a6cfcd'),
      transparent: true,
      opacity: rand(rng, 0.045, 0.1),
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const z = lerp(-9, -52, i / 10) + rand(rng, -2.5, 2.5);
    const baseX = rand(rng, -22, 22);
    const baseY = rand(rng, 0.7, 4.2);
    sprite.position.set(baseX, baseY, z);
    sprite.scale.set(rand(rng, 16, 32), rand(rng, 4.5, 8.5), 1);
    sprite.renderOrder = 8;
    scene.add(sprite);
    mists.push({ sprite, baseX, baseY, ph: rand(rng, 0, TAU), speed: rand(rng, 0.03, 0.08), amp: rand(rng, 1.5, 4) });
  }

  // Fireflies and floating pollen
  const FIREFLY_COUNT = 230;
  const fireflyData = [];
  const fireflyPos = new Float32Array(FIREFLY_COUNT * 3);
  const fireflyCol = new Float32Array(FIREFLY_COUNT * 3);
  for (let i = 0; i < FIREFLY_COUNT; i += 1) {
    let x;
    let y;
    let z;
    if (i < 120) {
      // Around the banyan canopy and trunk
      x = -8.5 + rand(rng, -4.5, 5.5);
      z = 12.5 + rand(rng, -4.0, 4.6);
      y = rand(rng, 2.2, 8.2);
    } else {
      // Low over the river
      x = rand(rng, -9, 9);
      z = rand(rng, -11, 2);
      y = rand(rng, 0.3, 3.0);
    }
    fireflyData.push({ x, y, z, ph: rand(rng, 0, TAU), r: rand(rng, 0.2, 0.7), sp: rand(rng, 0.25, 0.7) });
    fireflyPos[i * 3] = x;
    fireflyPos[i * 3 + 1] = y;
    fireflyPos[i * 3 + 2] = z;
    const warm = rng() < 0.7;
    _color.set(warm ? '#ffd083' : '#cdffb2').multiplyScalar(rand(rng, 0.6, 1.0));
    fireflyCol[i * 3] = _color.r;
    fireflyCol[i * 3 + 1] = _color.g;
    fireflyCol[i * 3 + 2] = _color.b;
  }
  const fireflyGeo = new THREE.BufferGeometry();
  fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPos, 3));
  fireflyGeo.setAttribute('color', new THREE.BufferAttribute(fireflyCol, 3));
  const fireflyMat = new THREE.PointsMaterial({
    map: tex.glow,
    size: 0.11,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  /* ---------------- 7. Update loop + public API ---------------- */

  let finaleBlend = 0;
  let finaleTarget = 0;

  function setFinale(on) {
    finaleTarget = on ? 1 : 0;
    finaleDiyas.forEach((d) => {
      d.group.visible = on;
    });
    // Extra diyas start near the steps and drift out.
    if (on) {
      finaleDiyas.forEach((d) => {
        d.baseX = (d.baseX < 0 ? -1 : 1) * rand(rng, 1.2, 2.6);
        d.baseZ = rand(rng, -2.6, -1.5);
        d.driftAmp = rand(rng, 1.0, 2.8);
      });
    }
  }

  function setSunSink(sink) {
    sky.setSink(sink);
  }

  function update(dt, elapsed) {
    uTime.value = elapsed;
    sky.update(dt, elapsed);
    // Scroll water ripples and riverbed caustics at different speeds.
    waterNormal.offset.set((elapsed * 0.013) % 1, (-elapsed * 0.021) % 1);
    tex.caustics.offset.set((elapsed * 0.009) % 1, (elapsed * 0.013) % 1);

    finaleBlend += (finaleTarget - finaleBlend) * (1 - Math.exp(-1.1 * dt));

    // Lamp flicker + floating motion
    for (let i = 0; i < diyas.length; i += 1) {
      const d = diyas[i];
      const t = elapsed;
      const f =
        0.86 +
        0.1 * Math.sin(t * d.flickerSpeed + d.phase * 5.1) +
        0.045 * Math.sin(t * d.flickerSpeed * 2.3 + d.phase * 2.7);
      const isFinaleLamp = d.group.visible && finaleDiyas.includes(d);
      const boost = 1 + finaleBlend * (d.isFloating ? 0.4 : 0.22) + (isFinaleLamp ? finaleBlend * 0.25 : 0);
      d.flame.scale.set(d.baseFlameW * (0.9 + 0.15 * f), d.baseFlameH * (0.82 + 0.3 * f), 1);
      d.flame.material.opacity = 0.85 + 0.14 * f;
      d.flame.position.x = Math.sin(t * 7.3 + d.phase) * 0.006;
      d.glow.scale.setScalar(d.baseGlow * (0.9 + 0.18 * f) * boost);
      d.glow.material.opacity = (0.4 + 0.16 * f) * (0.92 + finaleBlend * 0.35);
      if (d.isFloating && d.group.visible) {
        const x = d.baseX + Math.sin(t * d.driftSpeed + d.phase) * d.driftAmp;
        const z = d.baseZ + Math.sin(t * d.driftSpeed * 0.63 + d.phase * 1.7) * d.driftAmp * 0.55;
        d.group.position.set(x, d.baseY + Math.sin(t * 0.9 + d.phase) * 0.012, z);
        d.group.rotation.y = d.rotBase + t * d.rotSpeed;
        d.group.rotation.z = Math.sin(t * 0.8 + d.phase * 2.0) * 0.035;
      }
    }
    for (const l of flickerLights) {
      l.light.intensity = l.base * (0.9 + 0.1 * Math.sin(elapsed * 9.0 + l.phase) + 0.04 * Math.sin(elapsed * 21 + l.phase * 2));
    }
    if (lanternGlow) {
      lanternGlow.material.opacity = 0.62 + 0.1 * Math.sin(elapsed * 8.5) + 0.04 * Math.sin(elapsed * 19);
      const s = 1.48 + 0.08 * Math.sin(elapsed * 7.7);
      lanternGlow.scale.set(s, s, 1);
    }

    // Floating petals
    for (let i = 0; i < PETAL_COUNT; i += 1) {
      const p = petalData[i];
      const x = p.x + Math.sin(elapsed * 0.16 + p.ph) * p.drift;
      const z = p.z + Math.sin(elapsed * 0.11 + p.ph * 1.6) * p.drift * 0.5;
      dummy.position.set(x, 0.021 + Math.sin(elapsed * 1.1 + p.ph) * 0.004, z);
      dummy.rotation.set(-Math.PI / 2, 0, p.ph + elapsed * p.speed);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      petals.setMatrixAt(i, dummy.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;

    // Lotus pads bob gently
    for (let i = 0; i < pads.length; i += 1) {
      const g = pads[i];
      g.position.y = 0.025 + Math.sin(elapsed * 0.8 + i * 1.7) * 0.012;
    }

    // Mist decks drift in depth
    for (const m of mists) {
      m.sprite.position.x = m.baseX + Math.sin(elapsed * m.speed + m.ph) * m.amp;
      m.sprite.position.y = m.baseY + Math.sin(elapsed * m.speed * 1.7 + m.ph) * 0.22;
    }

    // Fireflies orbit and blink
    const fp = fireflyGeo.attributes.position.array;
    for (let i = 0; i < FIREFLY_COUNT; i += 1) {
      const d = fireflyData[i];
      fp[i * 3] = d.x + Math.sin(elapsed * d.sp + d.ph) * d.r;
      fp[i * 3 + 1] = d.y + Math.sin(elapsed * d.sp * 1.6 + d.ph * 2.0) * d.r * 0.45;
      fp[i * 3 + 2] = d.z + Math.cos(elapsed * d.sp * 0.8 + d.ph) * d.r;
    }
    fireflyGeo.attributes.position.needsUpdate = true;
    fireflyMat.opacity = 0.72 + 0.2 * Math.sin(elapsed * 2.3) + finaleBlend * 0.1;

    // Banyan leaves catch a small breeze
    leafMesh.rotation.z = Math.sin(elapsed * 0.5) * 0.004;
  }

  return {
    scene,
    textures: tex,
    sky,
    sunDir: sky.sunDir,
    sunPos: sky.sunPos,
    keyLight,
    colliders,
    diyas,
    floatingDiyas,
    finaleDiyas,
    water,
    waterMat,
    update,
    setSunSink,
    setFinale,
  };
}
