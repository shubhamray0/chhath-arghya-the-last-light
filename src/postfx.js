// Hand-written HDR post-processing chain:
//   scene (HDR + depth) -> camera motion blur -> soft bloom -> composite
//   (tilt-shift bokeh, depth-aware volumetric fog, teal/amber grade, ACES,
//    vignette, grain) -> edge-aware resolve.
//
// Everything runs on fullscreen quads with raw WebGL render targets, so the
// look does not depend on extra post-processing packages.

import * as THREE from 'three';

const fsVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/* ---------------- Motion blur ---------------- */
const motionFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform vec2 uVel;
  uniform float uZoom;

  void main() {
    vec3 acc = vec3(0.0);
    float wsum = 0.0;
    for (int i = 0; i < 8; i++) {
      float t = float(i) / 7.0 - 0.5;
      vec2 uv = vUv + (vUv - 0.5) * uZoom * t * 2.0 + uVel * t;
      float w = 1.0 - abs(t) * 0.85;
      acc += texture2D(tColor, clamp(uv, vec2(0.001), vec2(0.999))).rgb * w;
      wsum += w;
    }
    gl_FragColor = vec4(acc / wsum, 1.0);
  }
`;

/* ---------------- Bloom: soft-threshold prefilter + blurred mip chain ---------------- */
const downFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform vec2 uTexel;
  uniform float uThreshold;
  uniform float uKnee;
  uniform float uPrefilter;

  void main() {
    vec2 t = uTexel;
    vec3 c = texture2D(tColor, vUv).rgb * 4.0;
    c += (texture2D(tColor, vUv + vec2(t.x, 0.0)).rgb + texture2D(tColor, vUv - vec2(t.x, 0.0)).rgb
        + texture2D(tColor, vUv + vec2(0.0, t.y)).rgb + texture2D(tColor, vUv - vec2(0.0, t.y)).rgb) * 2.0;
    c += texture2D(tColor, vUv + t).rgb + texture2D(tColor, vUv - t).rgb
       + texture2D(tColor, vUv + vec2(t.x, -t.y)).rgb + texture2D(tColor, vUv + vec2(-t.x, t.y)).rgb;
    c /= 16.0;
    if (uPrefilter > 0.5) {
      float br = max(c.r, max(c.g, c.b));
      float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
      soft = soft * soft / (4.0 * uKnee + 0.0001);
      float contribution = max(soft, br - uThreshold) / max(br, 0.0001);
      c *= contribution;
      // Warm the highlights a little so lamps bloom amber instead of grey.
      c *= vec3(1.06, 1.0, 0.92);
    }
    gl_FragColor = vec4(max(c, 0.0), 1.0);
  }
`;

/* ---------------- Main composite ---------------- */
const compositeFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform sampler2D tB0;
  uniform sampler2D tB1;
  uniform sampler2D tB2;
  uniform sampler2D tB3;
  uniform vec2 uRes;
  uniform float uNear;
  uniform float uFar;
  uniform float uTime;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFocusDist;
  uniform float uFocusRange;
  uniform float uFocusCenter;
  uniform float uTiltStart;
  uniform float uTiltEnd;
  uniform float uMaxBlur;
  uniform float uBloom;
  uniform float uExposure;
  uniform float uSaturation;
  uniform float uSplit;
  uniform float uFogDensity;
  uniform float uFogMaxDist;
  uniform float uFogHeight;
  uniform float uVignette;
  uniform float uGrain;

  const float GOLDEN_ANGLE = 2.39996323;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      s += a * noise2(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      a *= 0.5;
    }
    return s;
  }

  // Layered animated density: crossing sheets read as rolling river mist.
  float fogNoise(vec3 p) {
    float a = fbm2(p.xz * 0.085 + vec2(uTime * 0.026, uTime * 0.018) + p.y * 0.11);
    float b = noise2(p.zy * 0.16 + vec2(uTime * 0.034 + 4.2, p.x * 0.07));
    float c = noise2(p.xy * 0.24 + vec2(p.z * 0.05, uTime * 0.028 + 11.0));
    return clamp(a * 0.68 + b * 0.22 + c * 0.1, 0.0, 1.0);
  }

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
  }

  float cocAt(vec2 uv, float lin) {
    float depthCoc = clamp(abs(lin - uFocusDist) / uFocusRange, 0.0, 1.0);
    float tiltCoc = smoothstep(uTiltStart, uTiltEnd, abs(uv.y - uFocusCenter));
    // Foreground objects blur generously; the distant sky keeps large soft bokeh.
    return clamp(max(depthCoc, tiltCoc * 0.95) + depthCoc * tiltCoc * 0.35, 0.0, 1.0);
  }

  vec3 sampleSceneWithBokeh(vec2 uv, float centerLin, float coc) {
    vec3 center = texture2D(tScene, uv).rgb;
    if (coc < 0.015) return center;
    float aspect = uRes.y / uRes.x;
    float radius = uMaxBlur * coc;
    float rot = hash12(gl_FragCoord.xy + fract(uTime) * 19.0) * 6.2831853;
    vec3 acc = center * 1.25;
    float wsum = 1.25;
    for (int i = 0; i < 16; i++) {
      float fi = float(i) + 0.5;
      float r = sqrt(fi / 16.0);
      float a = fi * GOLDEN_ANGLE + rot;
      vec2 suv = clamp(uv + vec2(cos(a) * aspect, sin(a)) * radius * r, vec2(0.001), vec2(0.999));
      float sd = texture2D(tDepth, suv).x;
      float sl = linearizeDepth(sd);
      float scoc = cocAt(suv, sl);
      // Samples that are themselves sharp bleed in less: keeps foreground edges crisp.
      float w = 1.0 + scoc * 0.6;
      acc += texture2D(tScene, suv).rgb * w;
      wsum += w;
    }
    return acc / wsum;
  }

  // Ray-marched single scattering through noise-modulated river mist.
  vec3 volumetricFog(vec3 ro, vec3 rd, float dist, vec3 sceneColor, float cosT, float jitter) {
    const int STEPS = 12;
    float maxDist = min(dist, uFogMaxDist);
    float stepLen = maxDist / float(STEPS);
    float g = 0.58;
    float hg = (1.0 - g * g) / (4.0 * 3.14159265 * pow(max(0.05, 1.0 + g * g - 2.0 * g * cosT), 1.5));
    float phase = clamp(0.24 + hg * 1.0, 0.1, 1.3);
    float sunSide = pow(max(cosT, 0.0), 4.0);

    vec3 scatter = vec3(0.0);
    float trans = 1.0;
    for (int i = 0; i < STEPS; i++) {
      float t = (float(i) + jitter) * stepLen;
      vec3 p = ro + rd * t;
      float n = fogNoise(p);
      float heightFall = exp(-max(p.y + 0.15, 0.0) * uFogHeight);
      float dens = uFogDensity * (0.35 + 1.0 * n) * heightFall;
      dens *= smoothstep(0.35, 3.2, t);
      float a = 1.0 - exp(-dens * stepLen);
      vec3 lightCol = uFogColor * (0.7 + 0.3 * n) + uSunColor * (0.2 + 0.55 * sunSide) * phase;
      scatter += trans * a * lightCol;
      trans *= 1.0 - a;
    }
    return sceneColor * trans + scatter;
  }

  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 toSRGB(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  void main() {
    float depth01 = texture2D(tDepth, vUv).x;
    float centerLin = linearizeDepth(depth01);
    float coc = cocAt(vUv, centerLin);

    // --- Shallow tilt-shift / miniature depth of field ---
    vec3 col = sampleSceneWithBokeh(vUv, centerLin, coc);

    // --- Soft bloom from the four blurred mips ---
    vec3 bloom = texture2D(tB0, vUv).rgb * 0.32
               + texture2D(tB1, vUv).rgb * 0.27
               + texture2D(tB2, vUv).rgb * 0.23
               + texture2D(tB3, vUv).rgb * 0.18;
    col += bloom * uBloom;

    // --- Depth-aware volumetric fog ---
    vec2 ndc = vUv * 2.0 - 1.0;
    vec4 viewPos = uInvProj * vec4(ndc, depth01 * 2.0 - 1.0, 1.0);
    viewPos /= viewPos.w;
    vec3 worldPos = (uCamWorld * vec4(viewPos.xyz, 1.0)).xyz;
    vec3 ro = uCamPos;
    vec3 rd = worldPos - ro;
    float rayLen = length(rd);
    rd /= max(rayLen, 0.0001);
    float cosT = dot(rd, normalize(uSunDir));
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 0.6180339);
    col = volumetricFog(ro, rd, rayLen, col, cosT, jitter);

    // --- Exposure + filmic tone curve ---
    col = max(col, vec3(0.0)) * uExposure;
    col = acesFilm(col);

    // --- Grade: teal shadows, amber highlights, gentle contrast, saturation ---
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shadowW = smoothstep(0.5, 0.035, luma);
    float highW = smoothstep(0.42, 0.95, luma);
    col *= mix(vec3(1.0), vec3(0.76, 1.01, 1.16), shadowW * uSplit * 0.9);
    col *= mix(vec3(1.0), vec3(1.1, 0.97, 0.8), highW * uSplit * 0.85);
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.22);
    luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, uSaturation);

    // --- Vignette + fine film grain ---
    vec2 q = vUv - 0.5;
    float vig = smoothstep(0.86, 0.26, length(q * vec2(1.0, 1.14)));
    col *= mix(1.0 - 0.42 * uVignette, 1.0, vig);
    float grain = hash12(vUv * uRes + fract(uTime) * vec2(37.1, 91.7)) - 0.5;
    col += grain * uGrain * (0.55 + 0.75 * (1.0 - luma));

    col = toSRGB(clamp(col, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ---------------- Edge-aware resolve (lightweight AA) ---------------- */
const aaFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform vec2 uTexel;

  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

  void main() {
    vec3 cM = texture2D(tColor, vUv).rgb;
    vec3 cN = texture2D(tColor, vUv + vec2(0.0, uTexel.y)).rgb;
    vec3 cS = texture2D(tColor, vUv - vec2(0.0, uTexel.y)).rgb;
    vec3 cE = texture2D(tColor, vUv + vec2(uTexel.x, 0.0)).rgb;
    vec3 cW = texture2D(tColor, vUv - vec2(uTexel.x, 0.0)).rgb;
    float lM = lum(cM);
    float lN = lum(cN);
    float lS = lum(cS);
    float lE = lum(cE);
    float lW = lum(cW);
    float contrast = max(max(lN, lS), max(lE, lW)) - min(min(lN, lS), min(lE, lW));
    float blend = smoothstep(0.035, 0.28, contrast) * 0.42;
    vec3 avg = (cN + cS + cE + cW) * 0.25;
    vec3 outc = mix(cM, avg, blend);
    gl_FragColor = vec4(outc, 1.0);
  }
`;

const QUALITY = {
  bloomThreshold: 1.2,
  bloomKnee: 0.4,
  bloomStrength: 0.58,
  exposure: 0.94,
  saturation: 1.16,
  splitTone: 1.0,
  fogDensity: 0.011,
  fogMaxDist: 44,
  fogHeight: 0.24,
  fogColor: new THREE.Color('#3f6d75'),
  sunFogColor: new THREE.Color('#ff9850'),
  focusRange: 5.2,
  maxBlur: 0.0078,
  focusCenterY: 0.5,
  tiltStart: 0.27,
  tiltEnd: 0.68,
  vignette: 0.9,
  grain: 0.022,
};

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    this.width = 1;
    this.height = 1;
    this.pixelRatio = 1;
    this.bloomLevels = 4;
    this.targets = null;

    this.fsScene = new THREE.Scene();
    this.fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);

    this.motionMat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, uVel: { value: new THREE.Vector2() }, uZoom: { value: 0 } },
      vertexShader: fsVert,
      fragmentShader: motionFrag,
      depthTest: false,
      depthWrite: false,
    });

    this.downMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uThreshold: { value: QUALITY.bloomThreshold },
        uKnee: { value: QUALITY.bloomKnee },
        uPrefilter: { value: 0 },
      },
      vertexShader: fsVert,
      fragmentShader: downFrag,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        tB0: { value: null },
        tB1: { value: null },
        tB2: { value: null },
        tB3: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) },
        uNear: { value: 0.1 },
        uFar: { value: 800 },
        uTime: { value: 0 },
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(0, 0.1, -1) },
        uSunColor: { value: QUALITY.sunFogColor.clone() },
        uFogColor: { value: QUALITY.fogColor.clone() },
        uFocusDist: { value: 10 },
        uFocusRange: { value: QUALITY.focusRange },
        uFocusCenter: { value: QUALITY.focusCenterY },
        uTiltStart: { value: QUALITY.tiltStart },
        uTiltEnd: { value: QUALITY.tiltEnd },
        uMaxBlur: { value: QUALITY.maxBlur },
        uBloom: { value: QUALITY.bloomStrength },
        uExposure: { value: QUALITY.exposure },
        uSaturation: { value: QUALITY.saturation },
        uSplit: { value: QUALITY.splitTone },
        uFogDensity: { value: QUALITY.fogDensity },
        uFogMaxDist: { value: QUALITY.fogMaxDist },
        uFogHeight: { value: QUALITY.fogHeight },
        uVignette: { value: QUALITY.vignette },
        uGrain: { value: QUALITY.grain },
      },
      vertexShader: fsVert,
      fragmentShader: compositeFrag,
      depthTest: false,
      depthWrite: false,
    });

    this.aaMat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, uTexel: { value: new THREE.Vector2() } },
      vertexShader: fsVert,
      fragmentShader: aaFrag,
      depthTest: false,
      depthWrite: false,
    });

    // Camera motion state
    this.prevQuat = new THREE.Quaternion();
    this.prevPos = new THREE.Vector3();
    this.hasPrev = false;
    this.velocity = new THREE.Vector2();
    this.zoomPulse = 0;
    this.frozen = false;

    // Helper temporaries
    this._q = new THREE.Quaternion();
    this._qi = new THREE.Quaternion();
    this._axis = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._dpos = new THREE.Vector3();
  }

  setSize(width, height, pixelRatio) {
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    const w = Math.max(2, Math.floor(width * pixelRatio));
    const h = Math.max(2, Math.floor(height * pixelRatio));
    this.renderWidth = w;
    this.renderHeight = h;

    if (this.targets) this.disposeTargets();
    const targets = {};
    targets.scene = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      generateMipmaps: false,
    });
    targets.scene.texture.name = 'SceneHDR';
    targets.scene.depthTexture = new THREE.DepthTexture(w, h);
    targets.scene.depthTexture.minFilter = THREE.NearestFilter;
    targets.scene.depthTexture.magFilter = THREE.NearestFilter;

    targets.motion = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });

    targets.bloom = [];
    let bw = w;
    let bh = h;
    for (let i = 0; i < this.bloomLevels; i += 1) {
      bw = Math.max(2, Math.floor(bw / 2));
      bh = Math.max(2, Math.floor(bh / 2));
      const rt = new THREE.WebGLRenderTarget(bw, bh, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
      rt.texture.name = `Bloom${i}`;
      targets.bloom.push(rt);
    }

    targets.ldr = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
    targets.ldr.texture.colorSpace = THREE.NoColorSpace;

    this.targets = targets;
  }

  disposeTargets() {
    const t = this.targets;
    if (!t) return;
    t.scene.depthTexture?.dispose();
    t.scene.dispose();
    t.motion.dispose();
    t.bloom.forEach((rt) => rt.dispose());
    t.ldr.dispose();
    this.targets = null;
  }

  // Kicks the radial blur used when the arghya leaves the soop.
  pulse(strength = 0.15) {
    this.zoomPulse = Math.max(this.zoomPulse, strength);
  }

  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCamera);
  }

  render(scene, camera, params) {
    if (!this.targets) return;
    const { renderer, targets } = this;
    const dt = Math.max(params.dt || 0.016, 0.0001);
    const time = params.time || 0;

    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

    // ---- Camera motion vector (rotation + lateral drift + dolly) ----
    this._right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this._fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);

    let targetVelX = 0;
    let targetVelY = 0;
    let targetZoom = 0;
    if (this.hasPrev) {
      this._qi.copy(this.prevQuat).invert();
      this._q.copy(camera.quaternion).multiply(this._qi);
      if (this._q.w < 0) this._q.set(-this._q.x, -this._q.y, -this._q.z, -this._q.w);
      const sinHalf = Math.sqrt(Math.max(0, 1 - this._q.w * this._q.w));
      if (sinHalf > 1e-5) {
        const angle = 2 * Math.acos(Math.min(1, Math.abs(this._q.w)));
        this._axis.set(this._q.x, this._q.y, this._q.z).multiplyScalar(angle / sinHalf);
      } else {
        this._axis.set(0, 0, 0);
      }
      const yaw = this._axis.dot(this._up);
      const pitch = this._axis.dot(this._right);
      this._dpos.copy(camera.position).sub(this.prevPos);
      const lateral = this._dpos.dot(this._right);
      const vertical = this._dpos.dot(this._up);
      const dolly = this._dpos.dot(this._fwd);

      targetVelX = THREE.MathUtils.clamp(yaw * 0.04 - lateral * 0.003, -0.02, 0.02);
      targetVelY = THREE.MathUtils.clamp(-pitch * 0.04 - vertical * 0.0025, -0.017, 0.017);
      targetZoom = THREE.MathUtils.clamp(dolly * 0.01, -0.016, 0.016);
    }
    const velEase = this.frozen ? 0 : 1 - Math.exp(-10 * dt);
    this.velocity.x += (targetVelX - this.velocity.x) * velEase;
    this.velocity.y += (targetVelY - this.velocity.y) * velEase;
    if (this.frozen) this.zoomPulse *= Math.exp(-4 * dt);
    this.zoomPulse *= Math.exp(-5.5 * dt);
    if (this.zoomPulse < 0.0005) this.zoomPulse = 0;

    this.prevQuat.copy(camera.quaternion);
    this.prevPos.copy(camera.position);
    this.hasPrev = true;

    // ---- 1. Scene -> HDR target with depth ----
    renderer.setRenderTarget(targets.scene);
    renderer.clear();
    renderer.render(scene, camera);

    // ---- 2. Camera motion blur ----
    this.motionMat.uniforms.tColor.value = targets.scene.texture;
    this.motionMat.uniforms.uVel.value.copy(this.velocity);
    this.motionMat.uniforms.uZoom.value = targetZoom + this.zoomPulse;
    this._pass(this.motionMat, targets.motion);

    // ---- 3. Bloom mip chain ----
    const down = this.downMat.uniforms;
    let src = targets.motion;
    for (let i = 0; i < targets.bloom.length; i += 1) {
      down.tColor.value = src.texture;
      down.uTexel.value.set(1 / src.width, 1 / src.height);
      down.uPrefilter.value = i === 0 ? 1 : 0;
      this._pass(this.downMat, targets.bloom[i]);
      src = targets.bloom[i];
    }

    // ---- 4. Composite ----
    const u = this.compositeMat.uniforms;
    u.tScene.value = targets.motion.texture;
    u.tDepth.value = targets.scene.depthTexture;
    for (let i = 0; i < 4; i += 1) u[`tB${i}`].value = targets.bloom[i].texture;
    u.uRes.value.set(targets.scene.width, targets.scene.height);
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uTime.value = time;
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    if (params.sunDir) u.uSunDir.value.copy(params.sunDir);
    u.uFocusDist.value = params.focusDist ?? 10;
    u.uFocusRange.value = params.focusRange ?? QUALITY.focusRange;
    u.uFocusCenter.value = params.focusCenterY ?? QUALITY.focusCenterY;
    u.uTiltStart.value = params.tiltStart ?? QUALITY.tiltStart;
    u.uTiltEnd.value = params.tiltEnd ?? QUALITY.tiltEnd;
    u.uMaxBlur.value = params.maxBlur ?? QUALITY.maxBlur;
    u.uBloom.value = params.bloom ?? QUALITY.bloomStrength;
    u.uExposure.value = params.exposure ?? QUALITY.exposure;
    u.uSaturation.value = params.saturation ?? QUALITY.saturation;
    u.uSplit.value = params.splitTone ?? QUALITY.splitTone;
    u.uFogDensity.value = params.fogDensity ?? QUALITY.fogDensity;
    u.uFogMaxDist.value = params.fogMaxDist ?? QUALITY.fogMaxDist;
    u.uFogHeight.value = params.fogHeight ?? QUALITY.fogHeight;
    u.uVignette.value = params.vignette ?? QUALITY.vignette;
    u.uGrain.value = params.grain ?? QUALITY.grain;
    if (params.fogColor) u.uFogColor.value.copy(params.fogColor);
    this._pass(this.compositeMat, targets.ldr);

    // ---- 5. Edge-aware resolve to the screen ----
    this.aaMat.uniforms.tColor.value = targets.ldr.texture;
    this.aaMat.uniforms.uTexel.value.set(1 / targets.ldr.width, 1 / targets.ldr.height);
    this._pass(this.aaMat, null);
    renderer.setRenderTarget(null);
  }

  // Set after a camera cut so the next frame does not produce a motion streak.
  resetMotion() {
    this.hasPrev = false;
    this.velocity.set(0, 0);
    this.zoomPulse = 0;
  }
}

export { QUALITY as POST_QUALITY };
