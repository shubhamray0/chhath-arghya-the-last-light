// The devotee: a small stylised figurine carrying a woven soop with five
// offering miniatures. All parts are procedural primitives.

import * as THREE from 'three';
import { clamp, damp } from './utils.js';

function limb(length, radius, material) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 5, 10), material);
  mesh.position.y = -length / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

export class Player {
  constructor(scene, textures) {
    this.scene = scene;
    this.tex = textures;
    this.root = new THREE.Group();
    this.root.name = 'devotee';
    scene.add(this.root);

    /* ---------------- Materials ---------------- */
    const skin = new THREE.MeshStandardMaterial({ color: 0xb97a52, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.35 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x24150f, roughness: 0.52, metalness: 0.0, envMapIntensity: 0.4 });
    const saffron = new THREE.MeshStandardMaterial({ color: 0xdd5723, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.25 });
    const saffronDeep = new THREE.MeshStandardMaterial({ color: 0xa8341d, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.25 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xf0dbb8, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.22, side: THREE.DoubleSide });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0ad4d, roughness: 0.3, metalness: 0.8, envMapIntensity: 1.1 });
    const weave = new THREE.MeshStandardMaterial({
      map: textures.weave.map,
      normalMap: textures.weave.normalMap,
      bumpMap: textures.weave.bumpMap,
      bumpScale: 0.035,
      roughnessMap: textures.weave.roughnessMap,
      roughness: 0.85,
      metalness: 0.0,
      color: 0xe6bf86,
      side: THREE.DoubleSide,
      envMapIntensity: 0.35,
    });
    const clay = new THREE.MeshStandardMaterial({ color: 0xa95632, roughness: 0.82, envMapIntensity: 0.3 });

    this.parts = {};

    /* ---------------- Legs ---------------- */
    this.legL = limb(0.58, 0.076, cream);
    this.legR = limb(0.58, 0.076, cream);
    this.legL.position.set(-0.105, 0.58, 0);
    this.legR.position.set(0.105, 0.58, 0);
    this.root.add(this.legL, this.legR);
    // Tiny jutti shoes with gold trim
    for (const [leg, sx] of [
      [this.legL, -1],
      [this.legR, 1],
    ]) {
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.1, 4, 8), saffronDeep);
      foot.rotation.x = Math.PI / 2;
      foot.position.set(0, -0.56, -0.055);
      foot.castShadow = true;
      leg.add(foot);
      void sx;
    }

    // Skirt / dhoti wrap that hides the hips
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.265, 0.38, 16, 1, false), cream);
    skirt.position.y = 0.7;
    skirt.scale.z = 0.86;
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    this.root.add(skirt);
    // Saffron drape over the skirt with a gold border
    const drape = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.285, 0.35, 16, 1, true, -0.4, Math.PI * 1.25),
      saffron
    );
    drape.position.set(0, 0.72, -0.005);
    drape.scale.z = 0.88;
    drape.castShadow = true;
    drape.material.side = THREE.DoubleSide;
    this.root.add(drape);
    const border = new THREE.Mesh(new THREE.TorusGeometry(0.278, 0.014, 6, 28), gold);
    border.rotation.x = Math.PI / 2;
    border.position.y = 0.565;
    border.scale.y = 0.86;
    this.root.add(border);

    /* ---------------- Torso ---------------- */
    this.torso = new THREE.Group();
    this.torso.position.y = 0;
    this.root.add(this.torso);

    const torsoMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.195, 0.25, 6, 16), saffron);
    torsoMesh.position.y = 0.9;
    torsoMesh.scale.z = 0.8;
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.torso.add(torsoMesh);

    // Cream pallu crossing from the left shoulder to the right waist
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.045, 7, 24, Math.PI * 1.25), cream);
    sash.position.set(0.0, 0.95, 0.005);
    sash.rotation.set(Math.PI / 2 - 0.42, 0.25, 1.35);
    sash.scale.z = 0.8;
    sash.castShadow = true;
    this.torso.add(sash);
    // Gold shoulder bangle (necklace hint)
    const necklace = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.014, 6, 20), gold);
    necklace.position.set(0, 1.14, -0.055);
    necklace.rotation.x = 1.05;
    this.torso.add(necklace);

    /* ---------------- Head ---------------- */
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.28;
    this.torso.add(headGroup);
    this.head = headGroup;

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10), skin);
    neck.position.y = -0.13;
    headGroup.add(neck);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 22, 18), skin);
    headMesh.scale.set(0.96, 1.04, 0.96);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headGroup.add(headMesh);
    // Hair: cap + bun + side locks
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.146, 20, 16), hair);
    hairCap.position.set(0, 0.035, 0.035);
    hairCap.scale.set(1.0, 0.98, 0.98);
    hairCap.castShadow = true;
    headGroup.add(hairCap);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 12), hair);
    bun.position.set(0, 0.035, 0.145);
    bun.castShadow = true;
    headGroup.add(bun);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skin);
    nose.position.set(0, -0.01, -0.136);
    headGroup.add(nose);
    // Gold earrings and a tiny maang tikka
    for (const sx of [-1, 1]) {
      const earring = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), gold);
      earring.position.set(sx * 0.132, -0.055, 0.0);
      earring.scale.y = 1.35;
      headGroup.add(earring);
    }
    const tikka = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), gold);
    tikka.position.set(0, 0.085, -0.128);
    headGroup.add(tikka);
    // A small red bindi
    const bindi = new THREE.Mesh(new THREE.CircleGeometry(0.014, 12), new THREE.MeshBasicMaterial({ color: 0xb3261e }));
    bindi.position.set(0, 0.045, -0.134);
    bindi.rotation.y = Math.PI;
    headGroup.add(bindi);

    // Flowing cream dupatta down the back
    const dupattaGeo = new THREE.PlaneGeometry(0.2, 0.62, 4, 10);
    const dp = dupattaGeo.attributes.position;
    for (let i = 0; i < dp.count; i += 1) {
      const y = dp.getY(i);
      const x = dp.getX(i);
      dp.setZ(i, Math.sin((y + 0.31) * 5.0) * 0.035 * (0.35 - y) + Math.cos(x * 9.0) * 0.012);
      dp.setX(i, x * (1 + (0.31 - y) * 0.45));
    }
    dupattaGeo.computeVertexNormals();
    this.dupatta = new THREE.Mesh(dupattaGeo, cream);
    this.dupatta.position.set(0.0, 0.89, 0.19);
    this.dupatta.rotation.x = 0.2;
    this.dupatta.castShadow = true;
    this.torso.add(this.dupatta);

    /* ---------------- Arms ---------------- */
    this.armL = limb(0.44, 0.056, saffron);
    this.armR = limb(0.44, 0.056, saffron);
    this.armL.position.set(-0.225, 1.06, 0.0);
    this.armR.position.set(0.225, 1.06, 0.0);
    this.torso.add(this.armL, this.armR);
    for (const arm of [this.armL, this.armR]) {
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), skin);
      hand.position.y = -0.455;
      hand.castShadow = true;
      arm.add(hand);
      // Gold bangle at the wrist
      const bangle = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.014, 6, 14), gold);
      bangle.rotation.x = Math.PI / 2;
      bangle.position.y = -0.39;
      arm.add(bangle);
    }

    /* ---------------- Soop (offering basket) ---------------- */
    this.soop = new THREE.Group();
    this.soop.position.set(0, 0.9, -0.43);
    this.torso.add(this.soop);

    const basketProfile = [
      [0.001, 0.0],
      [0.2, 0.008],
      [0.3, 0.07],
      [0.345, 0.16],
      [0.35, 0.19],
      [0.325, 0.183],
      [0.285, 0.095],
      [0.19, 0.052],
      [0.001, 0.036],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const basketGeo = new THREE.LatheGeometry(basketProfile, 32);
    const basket = new THREE.Mesh(basketGeo, weave);
    basket.castShadow = true;
    basket.receiveShadow = true;
    this.soop.add(basket);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.338, 0.023, 8, 40), weave);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.185;
    rim.castShadow = true;
    this.soop.add(rim);
    // A small brass lamp plate inside the basket
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.018, 24), gold);
    plate.position.y = 0.065;
    this.soop.add(plate);

    // Offerings in the soop (built in soop-local coordinates)
    this.soopItems = {};
    const mkGroup = () => {
      const g = new THREE.Group();
      g.visible = true;
      g.scale.setScalar(0.001);
      g.userData.grow = 0;
      return g;
    };

    // 1. Thekua on a leaf
    {
      const g = mkGroup();
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.125, 14), new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.7, side: THREE.DoubleSide }));
      leaf.rotation.x = -Math.PI / 2;
      leaf.position.y = 0.004;
      g.add(leaf);
      const cookieMat = new THREE.MeshStandardMaterial({ color: 0xb9763a, roughness: 0.74, envMapIntensity: 0.3 });
      for (let k = 0; k < 2; k += 1) {
        const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.028, 22), cookieMat);
        cookie.position.set(0, 0.03 + k * 0.032, 0);
        cookie.rotation.y = k * 0.5;
        g.add(cookie);
        const stamp = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 5, 18), cookieMat);
        stamp.rotation.x = Math.PI / 2;
        stamp.position.y = 0.048 + k * 0.032;
        g.add(stamp);
      }
      g.position.set(-0.15, 0.128, 0.03);
      g.rotation.y = 0.4;
      this.soop.add(g);
      this.soopItems.thekua = g;
    }
    // 2. Coconut with three eyes
    {
      const g = mkGroup();
      const husk = new THREE.MeshStandardMaterial({ color: 0x6d4930, roughness: 0.92, normalMap: textures.stone.normalMap, normalScale: new THREE.Vector2(0.8, 0.8) });
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), husk);
      nut.scale.set(1.05, 0.92, 1.0);
      nut.position.y = 0.095;
      g.add(nut);
      for (let k = 0; k < 3; k += 1) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshStandardMaterial({ color: 0x352015, roughness: 0.8 }));
        const a = k * 2.1;
        eye.position.set(Math.cos(a) * 0.045, 0.175, Math.sin(a) * 0.045 - 0.025);
        g.add(eye);
      }
      g.position.set(0.16, 0.118, 0.04);
      g.rotation.y = 0.8;
      this.soop.add(g);
      this.soopItems.coconut = g;
    }
    // 3. Sugarcane stalks
    {
      const g = mkGroup();
      const caneMat = new THREE.MeshStandardMaterial({ color: 0x7d8c3f, roughness: 0.7, envMapIntensity: 0.3 });
      const caneMat2 = new THREE.MeshStandardMaterial({ color: 0x8a5d3b, roughness: 0.75, envMapIntensity: 0.3 });
      for (let k = 0; k < 3; k += 1) {
        const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.027, 0.36 - k * 0.03, 8), k === 0 ? caneMat2 : caneMat);
        cane.position.set((k - 1) * 0.048, 0.1, (k - 1) * 0.014);
        cane.rotation.z = (k - 1) * 0.2;
        cane.rotation.x = 0.5;
        g.add(cane);
      }
      g.position.set(-0.03, 0.14, -0.12);
      g.rotation.y = 0.15;
      this.soop.add(g);
      this.soopItems.sugarcane = g;
    }
    // 4. Banana bunch
    {
      const g = mkGroup();
      const bananaMat = new THREE.MeshStandardMaterial({ color: 0xf0c43c, roughness: 0.55, envMapIntensity: 0.35 });
      for (let k = 0; k < 3; k += 1) {
        const banana = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.027, 7, 12, Math.PI * 0.78), bananaMat);
        banana.rotation.set(Math.PI / 2 + 0.2, 0.6 + k * 0.55, 0);
        banana.position.set(0, 0.07 + k * 0.012, 0);
        g.add(banana);
      }
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.08, 6), new THREE.MeshStandardMaterial({ color: 0x6c6a2f, roughness: 0.8 }));
      stem.position.y = 0.09;
      g.add(stem);
      g.position.set(0.03, 0.125, 0.17);
      g.rotation.y = -0.3;
      this.soop.add(g);
      this.soopItems.banana = g;
    }
    // 5. Lit diya
    {
      const g = mkGroup();
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), clay);
      bowl.scale.set(1.25, 0.48, 1.05);
      bowl.position.y = 0.05;
      g.add(bowl);
      const flame = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: textures.flame, color: 0xffe0a8, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      flame.scale.set(0.09, 0.14, 1);
      flame.position.set(0, 0.14, 0);
      g.add(flame);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: textures.glow, color: 0xffa450, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      glow.scale.set(0.42, 0.42, 1);
      glow.position.set(0, 0.14, 0);
      g.add(glow);
      g.userData.flame = flame;
      g.userData.glow = glow;
      g.position.set(0.02, 0.14, -0.02);
      this.soop.add(g);
      this.soopItems.diya = g;
    }

    /* ---------------- Animation state ---------------- */
    this.walkPhase = 0;
    this.walkAmount = 0;
    this.raise = 0;
    this.raiseTarget = 0;
    this.pour = 0;
    this.pourTarget = 0;
    this.baseArmX = -1.02;

    this.root.rotation.y = 0;
    this.root.position.set(0, 1.5, 0);
    this.root.userData.player = this;
  }

  addItem(id) {
    const item = this.soopItems[id];
    if (!item) return;
    item.scale.setScalar(0.001);
    item.userData.grow = 0.0001;
  }

  resetItems() {
    for (const item of Object.values(this.soopItems)) {
      item.scale.setScalar(0.001);
      item.userData.grow = 0;
    }
  }

  setRaise(target) {
    this.raiseTarget = target;
  }

  setPour(target) {
    this.pourTarget = target;
  }

  // walkSpeed in m/s. Returns nothing; root x/z/yaw are driven by game logic.
  update(dt, elapsed, walkSpeed = 0) {
    const moving = clamp(walkSpeed / 3.2, 0, 1);
    this.walkAmount = damp(this.walkAmount, moving, 9, dt);
    this.walkPhase += dt * (3.2 + walkSpeed * 2.4) * (moving > 0.02 ? 1 : 0);
    this.raise = damp(this.raise, this.raiseTarget, 5.5, dt);
    this.pour = damp(this.pour, this.pourTarget, 7.0, dt);

    const amp = this.walkAmount;
    const swing = Math.sin(this.walkPhase) * 0.62 * amp;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;

    const bob = Math.abs(Math.sin(this.walkPhase)) * 0.028 * amp + Math.sin(elapsed * 1.7) * 0.006;
    this.root.position.y += 0; // y is set externally
    this.torso.position.y = bob;
    this.torso.rotation.z = Math.sin(this.walkPhase) * 0.035 * amp + Math.sin(elapsed * 0.9) * 0.01;
    this.torso.rotation.x = -0.045 * amp + this.raise * 0.05;
    this.torso.rotation.y = Math.sin(this.walkPhase) * 0.05 * amp;

    this.head.rotation.z = -Math.sin(this.walkPhase) * 0.025 * amp + Math.sin(elapsed * 1.1) * 0.012;
    this.head.rotation.x = Math.sin(elapsed * 1.3) * 0.015 + this.raise * 0.12;

    // Both arms cradle the basket; raising lifts it towards the Sun.
    const armX = this.baseArmX - this.raise * 0.62 + this.pour * 0.16 + Math.sin(elapsed * 1.4) * 0.012;
    this.armL.rotation.set(armX, 0.12, -0.38 - this.raise * 0.06);
    this.armR.rotation.set(armX, -0.12, 0.38 + this.raise * 0.06);

    this.soop.position.set(0, 0.9 + this.raise * 0.14 + Math.sin(this.walkPhase * 2) * 0.012 * amp, -0.43 - this.raise * 0.02);
    this.soop.rotation.x = -0.04 - this.raise * 0.22 - this.pour * 0.62;
    this.soop.rotation.z = Math.sin(this.walkPhase) * 0.035 * amp;
    this.soop.rotation.y = Math.sin(elapsed * 0.8) * 0.02;

    this.dupatta.rotation.x = 0.2 + 0.16 * amp + Math.sin(elapsed * 2.1) * 0.06 + this.raise * 0.1;
    this.dupatta.rotation.z = Math.sin(elapsed * 1.6 + this.walkPhase) * 0.1 + Math.sin(this.walkPhase) * 0.07 * amp;

    // Mini offerings pop into the soop one by one.
    for (const item of Object.values(this.soopItems)) {
      if (item.userData.grow > 0 && item.userData.grow < 1) {
        item.userData.grow = Math.min(1, item.userData.grow + dt * 2.8);
        const t = item.userData.grow;
        const ease = 1 + 1.70158 * Math.pow(t - 1, 3) + 0.70158 * Math.pow(t - 1, 2);
        item.scale.setScalar(Math.max(0.001, ease));
        item.rotation.y += dt * 1.5 * (1 - t);
      }
      if (item.userData.flame) {
        const f = 0.84 + 0.14 * Math.sin(elapsed * 12.3) + 0.06 * Math.sin(elapsed * 24.1);
        item.userData.flame.scale.set(0.09, 0.14 * (0.82 + 0.3 * f), 1);
        item.userData.glow.scale.setScalar(0.42 * (0.88 + 0.2 * f));
      }
    }
  }
}
