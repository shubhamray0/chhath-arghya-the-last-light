// Dusk sky, setting Sun, distant ridgelines and the image-based light probe.
// The sky doubles as the reflection/lighting environment for the whole scene.

import * as THREE from 'three';
import { clamp, mulberry32, lerp } from './utils.js';

export const SUN_POS = new THREE.Vector3(-26, 15, -140);
export const SUN_DIR = SUN_POS.clone().normalize();

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFrag = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform float uTime;
  uniform float uSink;
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uHorizon;
  uniform vec3 uMid;
  uniform vec3 uZenith;
  uniform vec3 uTop;
  uniform vec3 uCloudDark;
  uniform vec3 uCloudLit;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      s += a * noise(p);
      p = rot * p * 2.03 + 11.7;
      a *= 0.5;
    }
    return s;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    float az = atan(dir.x, -dir.z);
    float sunAz = atan(uSunDir.x, -uSunDir.z);
    float dsun = abs(az - sunAz);

    // Vertical dusk gradient: amber horizon -> dusty rose -> teal -> deep indigo.
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.13, h));
    col = mix(col, uZenith, smoothstep(0.08, 0.34, h));
    col = mix(col, uTop, smoothstep(0.3, 0.8, h));
    col = mix(col, uHorizon * 0.55, smoothstep(0.015, -0.06, h));

    float sd = max(dot(dir, uSunDir), 0.0);
    float side = exp(-pow(dsun * 0.95, 2.0));
    col += uHorizon * 0.4 * side * exp(-max(h, 0.0) * 6.0);

    // Long stratus clouds. The noise domain follows azimuth so bands wrap the bowl.
    vec2 cuv = vec2(az * 1.7 + uTime * 0.008, h * 7.0);
    float n = fbm(cuv + vec2(fbm(cuv * 0.55 + 3.1) * 0.45, 0.0));
    float band = smoothstep(0.012, 0.07, h) * (1.0 - smoothstep(0.2, 0.46, h));
    float cloud = smoothstep(0.5, 0.7, n) * band;
    float lit = exp(-pow(dsun * 0.8, 2.0));
    vec3 ccol = mix(uCloudDark, uCloudLit, clamp(pow(sd, 3.0) * 0.9 + lit * 0.28, 0.0, 1.0));
    ccol *= 0.85 + 0.25 * smoothstep(0.55, 0.85, n);
    col = mix(col, ccol, cloud * 0.78);

    // Thin high wisps catch the last pink light.
    vec2 cuv2 = vec2(az * 0.9 - uTime * 0.004, h * 3.4 + 2.0);
    float wisp = smoothstep(0.55, 0.8, fbm(cuv2)) * smoothstep(0.16, 0.3, h) * (1.0 - smoothstep(0.5, 0.75, h));
    col = mix(col, mix(uCloudDark, uMid, 0.45) + uCloudLit * 0.1, wisp * 0.35);

    // Sun disc + layered atmospheric glow (HDR values feed the bloom pass).
    float disc = smoothstep(0.9982, 0.99945, sd);
    float halo = pow(sd, 180.0) * 2.4 + pow(sd, 26.0) * 0.8 + pow(sd, 5.0) * 0.22;
    float sunVis = smoothstep(-0.07, 0.01, uSunDir.y);
    vec3 sunGlow = uSunCol * (disc * 24.0 + halo * 1.2);
    col += sunGlow * mix(0.55, 1.0, sunVis);

    // Deepen the bowl as the Sun sinks.
    col = mix(col, col * vec3(0.66, 0.6, 0.84), uSink * 0.5);
    col += uHorizon * 0.22 * uSink * exp(-max(h, 0.0) * 7.0) * side;

    // First stars appear in the zenith during the finale.
    vec2 sp = dir.xz / max(0.25, dir.y + 0.3) * 90.0;
    vec2 cell = floor(sp);
    float st = step(0.9965, hash21(cell)) * smoothstep(0.18, 0.55, h);
    st *= 0.55 + 0.45 * sin(uTime * 1.7 + hash21(cell + 4.7) * 30.0);
    col += vec3(0.8, 0.9, 1.0) * st * (0.35 + uSink * 1.7);

    // Low haze band sitting on the horizon.
    col = mix(col, uHorizon * 0.78 + uSunCol * 0.22, exp(-max(h, 0.0) * 30.0) * 0.4);

    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

// A layered ridge silhouette, drawn as one long triangle strip.
function makeRidge(zPos, baseY, amp, seed, color, dipX, dipWidth) {
  const segments = 110;
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const indices = [];
  for (let i = 0; i <= segments; i += 1) {
    const x = -260 + (520 * i) / segments;
    let h =
      0.26 +
      0.34 * Math.abs(Math.sin(x * 0.043 + seed)) +
      0.22 * Math.abs(Math.sin(x * 0.11 + seed * 2.1)) +
      0.14 * Math.abs(Math.sin(x * 0.27 + seed * 3.7)) +
      0.05 * Math.abs(Math.sin(x * 0.61 + seed));
    // Leave a saddle where the Sun goes down so the disc stays visible.
    h *= 1 - 0.55 * Math.exp(-Math.pow((x - dipX) / dipWidth, 2));
    const y = baseY + amp * h;
    const o = i * 6;
    positions[o] = x;
    positions[o + 1] = -8;
    positions[o + 2] = zPos;
    positions[o + 3] = x;
    positions[o + 4] = y;
    positions[o + 5] = zPos;
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ color, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

export function createSky(renderer, scene) {
  const uniforms = {
    uTime: { value: 0 },
    uSink: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    uSunCol: { value: new THREE.Color('#ffd7a0') },
    uHorizon: { value: new THREE.Color('#ffb168') },
    uMid: { value: new THREE.Color('#b56a63') },
    uZenith: { value: new THREE.Color('#143f52') },
    uTop: { value: new THREE.Color('#071f2d') },
    uCloudDark: { value: new THREE.Color('#283f50') },
    uCloudLit: { value: new THREE.Color('#ffb277') },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 28), material);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  // Bake the sky into a PMREM environment so wet stone and water reflect dusk.
  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 18), material);
  envScene.add(envDome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.035, 0.1, 220);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.75;
  pmrem.dispose();
  envDome.geometry.dispose();

  // Distant Deccan-style ridgelines.
  const rng = mulberry32(505);
  const ridgeFar = makeRidge(-175, 0.5, 18, 1.7, '#2f5a66', -30, 70);
  const ridgeMid = makeRidge(-138, -1.2, 12, 3.4 + rng() * 0.2, '#1c4552', -30, 48);
  const ridgeNear = makeRidge(-108, -1.5, 6.2, 5.9 + rng() * 0.2, '#0f2f3a', -32, 34);
  scene.add(ridgeNear, ridgeMid, ridgeFar);

  // A small shrine silhouette on the right horizon (Nagara-style turret).
  const silhouetteMat = new THREE.MeshBasicMaterial({ color: '#17404c', fog: false });
  const turret = new THREE.Group();
  const tiers = [
    [4.2, 2.2, 0.0],
    [3.2, 2.0, 1.7],
    [2.3, 1.8, 3.2],
    [1.5, 1.6, 4.5],
    [0.8, 1.2, 5.7],
  ];
  tiers.forEach(([r, h, y]) => {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r, h, 6), silhouetteMat);
    cone.position.y = y + h / 2;
    turret.add(cone);
  });
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), silhouetteMat);
  finial.position.y = 7.5;
  turret.add(finial);
  turret.position.set(52, 3.4, -128);
  turret.scale.setScalar(1.15);
  scene.add(turret);

  // Soft optical bloom halo around the Sun. The HDR disc lives in the sky shader.
  const sunGlowMat = new THREE.SpriteMaterial({
    map: null,
    color: new THREE.Color('#ffc27a'),
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  const sunGlow = new THREE.Sprite(sunGlowMat);
  sunGlow.scale.set(52, 52, 1);
  sunGlow.position.copy(SUN_DIR).multiplyScalar(380);
  scene.add(sunGlow);

  const sunDir = SUN_DIR.clone();
  const sunPos = SUN_POS.clone();

  function setMap(map) {
    sunGlowMat.map = map;
    sunGlowMat.needsUpdate = true;
  }

  function setSink(sink) {
    const s = clamp(sink, 0, 1);
    // The Sun descends from 15 m to just below the ridge line.
    const y = lerp(SUN_POS.y, 0.6, Math.pow(s, 1.15));
    sunPos.set(SUN_POS.x, y, SUN_POS.z);
    sunDir.copy(sunPos).normalize();
    uniforms.uSunDir.value.copy(sunDir);
    uniforms.uSink.value = s;
    sunGlow.position.copy(sunDir).multiplyScalar(380);
    sunGlowMat.opacity = lerp(0.5, 0.22, s);
  }

  function update(dt, elapsed) {
    uniforms.uTime.value = elapsed;
  }

  return { uniforms, material, sunDir, sunPos, sunGlow, setMap, setSink, update };
}
