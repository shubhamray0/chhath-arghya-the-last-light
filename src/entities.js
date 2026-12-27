// Interactive entities around the ghat: the five floating offerings,
// expanding water ripples and the arghya's arc of water and light.

import * as THREE from 'three';
import { clamp, lerp, mulberry32, rand, smoothstep, TAU } from './utils.js';

function setShadow(group, cast = true, receive = false) {
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Pickups                                                             */
/* ------------------------------------------------------------------ */

export function createPickups(scene, textures) {
  const rng = mulberry32(8801);
  const brass = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.2 });
  const cookieMat = new THREE.MeshStandardMaterial({ color: 0xb9763a, roughness: 0.74, normalMap: textures.stone.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), envMapIntensity: 0.3 });
  const huskMat = new THREE.MeshStandardMaterial({ color: 0x6d4930, roughness: 0.92, normalMap: textures.stone.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x33201a, roughness: 0.85 });
  const threadMat = new THREE.MeshStandardMaterial({ color: 0xc2352a, roughness: 0.8 });
  const caneGreen = new THREE.MeshStandardMaterial({ color: 0x7d8f42, roughness: 0.68, envMapIntensity: 0.3 });
  const canePurple = new THREE.MeshStandardMaterial({ color: 0x7a4e49, roughness: 0.72, envMapIntensity: 0.3 });
  const juteMat = new THREE.MeshStandardMaterial({ color: 0xb6945f, roughness: 0.96 });
  const bananaMat = new THREE.MeshStandardMaterial({ color: 0xf2c53d, roughness: 0.5, envMapIntensity: 0.35 });
  const bananaTipMat = new THREE.MeshStandardMaterial({ color: 0x5c4a23, roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6a39, roughness: 0.68, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const clayMat = new THREE.MeshStandardMaterial({ color: 0xac5a35, roughness: 0.82, side: THREE.DoubleSide });
  const marigoldMat = new THREE.MeshStandardMaterial({ color: 0xffa326, roughness: 0.65 });

  const pickups = [];

  function makeShell(id, x, surfaceY, z, hover, labelY, labelTex) {
    const root = new THREE.Group();
    root.position.set(x, surfaceY, z);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.3, 0.62),
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.035;
    ring.renderOrder = 3;
    root.add(ring);

    const beaconMat = new THREE.SpriteMaterial({
      map: textures.soft,
      color: 0xffc47c,
      transparent: true,
      opacity: 0.13,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beacon = new THREE.Sprite(beaconMat);
    beacon.scale.set(0.72, 2.3, 1);
    beacon.position.y = 1.2;
    root.add(beacon);

    const floatGroup = new THREE.Group();
    floatGroup.position.y = hover;
    root.add(floatGroup);

    const haloMat = new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffb55e,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(1.45, 1.45, 1);
    floatGroup.add(halo);

    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false, opacity: 0.97 })
    );
    label.scale.set(1.62, 0.405, 1);
    label.position.y = labelY;
    floatGroup.add(label);

    scene.add(root);
    return { root, floatGroup, ring, halo, beacon, label, hover };
  }

  /* ----- Thekua on a brass plate, waiting on the stall table ----- */
  {
    const x = -6.72;
    const z = 9.02;
    const surfaceY = 1.5 + 0.725;
    const shell = makeShell('thekua', x, surfaceY, z, 0.56, 0.92, textures.labelThekua);
    const model = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.028, 26), brass);
    plate.position.y = -0.14;
    model.add(plate);
    for (let k = 0; k < 3; k += 1) {
      const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.172, 0.04, 26), cookieMat);
      cookie.position.set(rand(rng, -0.012, 0.012), -0.102 + k * 0.042, rand(rng, -0.012, 0.012));
      cookie.rotation.y = k * 0.7 + rng();
      cookie.castShadow = true;
      model.add(cookie);
      const stamp = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 6, 24), cookieMat);
      stamp.rotation.x = Math.PI / 2;
      stamp.position.copy(cookie.position);
      stamp.position.y += 0.023;
      model.add(stamp);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), cookieMat);
      dot.position.copy(cookie.position);
      dot.position.y += 0.026;
      dot.scale.y = 0.45;
      model.add(dot);
    }
    // A few jaggery crumbs
    for (let k = 0; k < 5; k += 1) {
      const crumb = new THREE.Mesh(new THREE.DodecahedronGeometry(0.028, 0), cookieMat);
      crumb.position.set(rand(rng, -0.2, 0.2), -0.12, rand(rng, -0.2, 0.2));
      crumb.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      model.add(crumb);
    }
    shell.floatGroup.add(model);
    pickups.push({ ...shell, id: 'thekua', name: 'Thekua', phase: 0.3, collected: false, model });
  }

  /* ----- Coconut with red thread, in front of the shrine ----- */
  {
    const x = 6.15;
    const z = 10.95;
    const shell = makeShell('coconut', x, 1.5, z, 0.62, 0.82, textures.labelCoconut);
    const model = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.03, 26), brass);
    plate.position.y = -0.3;
    model.add(plate);
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.22, 22, 16), huskMat);
    nut.scale.set(1.02, 1.08, 1.0);
    nut.position.y = -0.06;
    nut.castShadow = true;
    model.add(nut);
    const thread = new THREE.Mesh(new THREE.TorusGeometry(0.222, 0.016, 6, 28), threadMat);
    thread.rotation.x = Math.PI / 2;
    thread.position.y = -0.05;
    model.add(thread);
    for (let k = 0; k < 3; k += 1) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), darkMat);
      const a = -0.55 + k * 0.55;
      eye.position.set(Math.sin(a) * 0.2, 0.03, -Math.cos(a) * 0.08 - 0.135);
      eye.scale.set(1, 1.15, 0.45);
      model.add(eye);
    }
    // A little extra brass bell tied to the pot
    shell.floatGroup.add(model);
    pickups.push({ ...shell, id: 'coconut', name: 'Coconut', phase: 1.7, collected: false, model });
  }

  /* ----- Sugarcane bundle tied with jute ----- */
  {
    const x = 6.2;
    const z = 13.2;
    const shell = makeShell('sugarcane', x, 1.5, z, 0.86, 0.98, textures.labelSugarcane);
    const model = new THREE.Group();
    const stalks = [
      [-0.085, 0.02, 0.05, caneGreen],
      [0.0, 0.05, -0.04, canePurple],
      [0.085, -0.01, 0.04, caneGreen],
      [0.03, -0.07, -0.06, canePurple],
    ];
    for (const [ox, oz, tilt, mat] of stalks) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 1.18, 10), mat);
      stalk.position.set(ox * 1.3, 0.0, oz * 1.3);
      stalk.rotation.z = tilt;
      stalk.rotation.x = oz * 1.4;
      stalk.castShadow = true;
      model.add(stalk);
      for (let k = -1; k <= 1; k += 1) {
        const node = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.013, 5, 12), mat);
        node.rotation.x = Math.PI / 2;
        node.position.set(ox * 1.3 - Math.sin(tilt) * k * 0.33, k * 0.33, oz * 1.3 + tilt * k * 0.3);
        model.add(node);
      }
    }
    for (const ty of [-0.24, 0.16]) {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.03, 7, 22), juteMat);
      tie.rotation.x = Math.PI / 2;
      tie.position.set(0.01, ty, 0.0);
      model.add(tie);
    }
    shell.floatGroup.add(model);
    pickups.push({ ...shell, id: 'sugarcane', name: 'Sugarcane', phase: 2.9, collected: false, model });
  }

  /* ----- Banana bunch on a leaf ----- */
  {
    const x = -5.05;
    const z = 12.15;
    const shell = makeShell('banana', x, 1.5, z, 0.58, 0.82, textures.labelBanana);
    const model = new THREE.Group();
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), leafMat);
    leaf.rotation.x = -Math.PI / 2;
    leaf.scale.set(1.0, 1.45, 1.0);
    leaf.position.y = -0.22;
    leaf.receiveShadow = true;
    model.add(leaf);
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.86, 6), new THREE.MeshStandardMaterial({ color: 0x8ba55a, roughness: 0.7 }));
    rib.rotation.x = Math.PI / 2;
    rib.position.y = -0.215;
    model.add(rib);
    for (let k = 0; k < 5; k += 1) {
      const banana = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.048, 8, 16, Math.PI * 0.84), bananaMat);
      banana.rotation.set(Math.PI / 2 + 0.08 * (k - 2), 0.55 + (k - 2) * 0.34, 0.15);
      banana.position.set(-0.03 + (k - 2) * 0.012, -0.04 + k * 0.022, (k - 2) * 0.012);
      banana.castShadow = true;
      model.add(banana);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.055, 0.16, 8), bananaTipMat);
    stem.position.set(-0.03, 0.12, 0.0);
    stem.rotation.z = 0.2;
    model.add(stem);
    shell.floatGroup.add(model);
    pickups.push({ ...shell, id: 'banana', name: 'Banana', phase: 4.1, collected: false, model });
  }

  /* ----- Lit diya on a brass plate ----- */
  {
    const x = 3.15;
    const z = 11.3;
    const shell = makeShell('diya', x, 1.5, z, 0.52, 0.84, textures.labelDiya);
    const model = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.026, 24), brass);
    plate.position.y = -0.23;
    model.add(plate);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), clayMat);
    bowl.scale.set(1.35, 0.48, 1.05);
    bowl.position.y = -0.11;
    bowl.castShadow = true;
    model.add(bowl);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.022, 7, 26), clayMat);
    rim.rotation.x = Math.PI / 2;
    rim.scale.x = 1.25;
    rim.position.set(0, -0.035, 0.03);
    model.add(rim);
    const flame = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: textures.flame, color: 0xffe3ad, transparent: true, opacity: 0.97, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    flame.scale.set(0.22, 0.34, 1);
    flame.position.set(0, 0.14, 0);
    model.add(flame);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: textures.glow, color: 0xffa550, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glow.scale.set(1.05, 1.05, 1);
    glow.position.set(0, 0.13, 0);
    model.add(glow);
    // Marigold petals scattered on the plate
    for (let k = 0; k < 7; k += 1) {
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 5), marigoldMat);
      const a = (k / 7) * TAU;
      petal.position.set(Math.cos(a) * 0.17, -0.2, Math.sin(a) * 0.14);
      petal.scale.set(1.2, 0.4, 0.8);
      model.add(petal);
    }
    shell.floatGroup.add(model);
    pickups.push({ ...shell, id: 'diya', name: 'Diya', phase: 5.3, collected: false, model, flame, glow });
  }

  for (const p of pickups) setShadow(p.model, true, false);

  return {
    list: pickups,
    reset() {
      for (const p of pickups) {
        p.collected = false;
        p.root.visible = true;
      }
    },
    collect(p) {
      p.collected = true;
      p.root.visible = false;
    },
    update(elapsed) {
      for (const p of pickups) {
        if (p.collected) continue;
        p.floatGroup.position.y = p.hover + Math.sin(elapsed * 1.7 + p.phase) * 0.07;
        p.floatGroup.rotation.y = Math.sin(elapsed * 0.55 + p.phase) * 0.3;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.2 + p.phase);
        p.ring.scale.setScalar(0.94 + 0.08 * pulse);
        p.ring.material.opacity = 0.45 + 0.25 * pulse;
        p.halo.material.opacity = 0.28 + 0.12 * pulse;
        p.halo.scale.setScalar(1.38 + 0.1 * pulse);
        p.beacon.material.opacity = 0.09 + 0.05 * pulse;
        if (p.flame) {
          const f = 0.85 + 0.13 * Math.sin(elapsed * 11.3) + 0.06 * Math.sin(elapsed * 23.7);
          p.flame.scale.set(0.22, 0.34 * (0.82 + 0.3 * f), 1);
          p.glow.scale.setScalar(1.05 * (0.88 + 0.2 * f));
        }
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Ripples                                                             */
/* ------------------------------------------------------------------ */

export class RippleSystem {
  constructor(scene) {
    const geo = new THREE.RingGeometry(0.9, 1.0, 64);
    geo.rotateX(-Math.PI / 2);
    this.pool = [];
    this.cursor = 0;
    for (let i = 0; i < 28; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcfeae4,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 4;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.pool.push({ mesh, active: false, age: 0, delay: 0, life: 1, r0: 0.2, r1: 2, opacity: 0.5 });
    }
  }

  spawn(x, z, { r0 = 0.25, r1 = 2.2, life = 1.5, opacity = 0.55, color = 0xcfeae4, delay = 0, y = 0.035 } = {}) {
    const item = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    item.active = true;
    item.age = 0;
    item.delay = delay;
    item.life = life;
    item.r0 = r0;
    item.r1 = r1;
    item.opacity = opacity;
    item.mesh.position.set(x, y, z);
    item.mesh.scale.set(r0, 1, r0);
    item.mesh.visible = delay <= 0;
    item.mesh.material.opacity = 0;
    item.mesh.material.color.set(color);
    return item;
  }

  update(dt) {
    for (const r of this.pool) {
      if (!r.active) continue;
      if (r.delay > 0) {
        r.delay -= dt;
        if (r.delay > 0) continue;
        r.mesh.visible = true;
      }
      r.age += dt;
      const k = clamp(r.age / r.life, 0, 1);
      const radius = lerp(r.r0, r.r1, 1 - Math.pow(1 - k, 2.3));
      r.mesh.scale.set(radius, 1, radius);
      r.mesh.material.opacity = r.opacity * Math.pow(1 - k, 1.5);
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Arghya arc: a curved stream of water and light                      */
/* ------------------------------------------------------------------ */

function bezier(p0, p1, p2, t, out) {
  const u = 1 - t;
  out.set(
    u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z
  );
  return out;
}

export class ArcParticles {
  constructor(scene, softTexture) {
    this.count = 260;
    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    this.data = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.material = new THREE.PointsMaterial({
      map: softTexture,
      size: 0.12,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.active = false;
    this.age = 0;
    this.totalLife = 1.6;
    this._p0 = new THREE.Vector3();
    this._p1 = new THREE.Vector3();
    this._p2 = new THREE.Vector3();
    this._out = new THREE.Vector3();
  }

  launch(from, to, quality = 1, rng = Math.random) {
    this.active = true;
    this.age = 0;
    this.points.visible = true;
    this.material.opacity = 1;
    const count = this.count;
    for (let i = 0; i < count; i += 1) {
      const delay = rand(rng, 0, 0.18);
      const dur = rand(rng, 0.6, 0.96);
      const start = new THREE.Vector3(
        from.x + rand(rng, -0.2, 0.2),
        from.y + rand(rng, -0.08, 0.12),
        from.z + rand(rng, -0.16, 0.16)
      );
      const end = new THREE.Vector3(
        to.x + rand(rng, -0.5, 0.5) * (0.6 + 0.4 * quality),
        to.y + rand(rng, 0.0, 0.05),
        to.z + rand(rng, -0.7, 0.5) * (0.6 + 0.4 * quality)
      );
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const control = new THREE.Vector3(
        mid.x + rand(rng, -0.7, 0.5),
        Math.max(start.y, 1.1) + rand(rng, 3.4, 4.7),
        mid.z + rand(rng, -0.5, 0.6)
      );
      const swirl = rand(rng, 0.08, 0.34);
      const swirlPhase = rand(rng, 0, TAU);
      const swirlFreq = rand(rng, 1.2, 2.4);
      const kind = rng();
      // Warm milk-white, pale gold and saffron sparks (HDR so they bloom).
      let c;
      if (kind < 0.58) c = [2.1, 1.82, 1.38];
      else if (kind < 0.85) c = [2.3, 1.5, 0.72];
      else c = [1.55, 1.72, 1.85];
      const dim = rand(rng, 0.65, 1.0);
      this.colors[i * 3] = c[0] * dim;
      this.colors[i * 3 + 1] = c[1] * dim;
      this.colors[i * 3 + 2] = c[2] * dim;
      this.data.push({ start, control, end, delay, dur, swirl, swirlPhase, swirlFreq });
      this.positions[i * 3] = start.x;
      this.positions[i * 3 + 1] = start.y;
      this.positions[i * 3 + 2] = start.z;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  reset() {
    this.active = false;
    this.points.visible = false;
    this.material.opacity = 0;
  }

  update(dt) {
    if (!this.active) return;
    this.age += dt;
    const p0 = this._p0;
    const p1 = this._p1;
    const p2 = this._p2;
    const out = this._out;
    for (let i = 0; i < this.count; i += 1) {
      const d = this.data[i];
      const local = (this.age - d.delay) / d.dur;
      if (local < 0) {
        out.copy(d.start);
      } else if (local <= 1) {
        bezier(d.start, d.control, d.end, local, out);
        const env = Math.sin(Math.PI * local) * d.swirl;
        out.x += Math.sin(d.swirlPhase + local * d.swirlFreq * TAU) * env;
        out.z += Math.cos(d.swirlPhase + local * d.swirlFreq * TAU) * env * 0.6;
        out.y += Math.sin(local * Math.PI) * 0.25 * env;
      } else {
        // Splash spread
        const spread = Math.min(1, local - 1);
        out.copy(d.end);
        out.x += Math.sin(d.swirlPhase) * spread * 0.9;
        out.z += Math.cos(d.swirlPhase) * spread * 0.9;
        out.y -= spread * 0.4;
      }
      this.positions[i * 3] = out.x;
      this.positions[i * 3 + 1] = out.y;
      this.positions[i * 3 + 2] = out.z;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    const fade = clamp(1 - (this.age - 1.1) / 0.45, 0, 1);
    this.material.opacity = smoothstep(0, 0.18, this.age) * fade;
    if (this.age > this.totalLife) this.reset();
  }
}
