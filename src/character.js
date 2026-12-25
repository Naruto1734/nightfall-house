import * as THREE from 'three';
import { charTexture } from './textures.js';

// A full human figure built from simple parts: feet, legs, hips, torso with the
// outfit texture, shoulders, arms with hands, neck, head, hair and eyes.
// The figure stands on y = 0 and is about 1.8 m tall.
export function buildCharacter(def, isGhost) {
  const glow = isGhost ? 0.5 : 0.3;
  const group = new THREE.Group();
  const mats = [];

  const M = (color, em = 0x0a0a0c) => {
    const m = new THREE.MeshLambertMaterial({ color: new THREE.Color(color), emissive: em, emissiveIntensity: glow });
    mats.push(m);
    return m;
  };
  // Ghosts get pale, dead skin and keep a cold glow.
  const skin = M(isGhost ? '#c9cec6' : def.skin, 0x14100e);
  const top = M(def.top, 0x101014);
  const bottom = M(def.bottom, 0x0c0c10);
  const shoes = M(def.shoes, 0x060608);
  const hair = M(def.hair, 0x08080c);
  const bodyMat = new THREE.MeshLambertMaterial({
    map: charTexture(def), color: 0xffffff,
    emissive: isGhost ? 0x2a3040 : 0x1a1618, emissiveIntensity: glow
  });
  mats.push(bodyMat);
  const eyeMat = new THREE.MeshBasicMaterial({ color: isGhost ? 0xff2020 : 0x08080c });
  mats.push(eyeMat);

  // ---- legs: hip pivot at 0.92, thigh, shin and shoe ----
  const legMat = isGhost ? skin : (def.lower === 'pants' ? bottom : skin);
  const shinMat = isGhost ? skin : (def.lower === 'pants' ? bottom : skin);
  const mkLeg = (sx) => {
    const hip = new THREE.Group();
    hip.position.set(sx, 0.92, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.062, 0.42, 8), legMat);
    thigh.position.y = -0.21;
    hip.add(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.42, 8), shinMat);
    shin.position.y = -0.63;
    hip.add(shin);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.26), isGhost ? skin : shoes);
    shoe.position.set(0, -0.875, 0.045);
    hip.add(shoe);
    group.add(hip);
    return hip;
  };
  const legL = mkLeg(-0.1);
  const legR = mkLeg(0.1);

  // ---- hips and skirt ----
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.19), bottom);
  hips.position.y = 0.99;
  group.add(hips);
  if (def.lower === 'skirt') {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.27, 0.34, 10, 1, true), bottom);
    skirt.position.y = 0.82;
    group.add(skirt);
  }
  // A ghost wears a torn shroud: ragged strips hang round the hips.
  if (isGhost) {
    const ragMat = M('#3a3440', 0x101018);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const len = 0.2 + Math.abs(Math.sin(i * 2.7)) * 0.34;
      const rag = new THREE.Mesh(new THREE.BoxGeometry(0.09, len, 0.018), ragMat);
      rag.position.set(Math.sin(a) * 0.245, 0.9 - len / 2, Math.cos(a) * 0.2);
      rag.rotation.y = a;
      rag.rotation.z = (Math.sin(i * 1.3) * 0.22);
      group.add(rag);
    }
  }

  // ---- torso with the outfit texture (shirt, print, waistband) ----
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.155, 0.52, 12), bodyMat);
  torso.position.y = 1.25;
  group.add(torso);
  // chest cap so the top of the torso is closed
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.198, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), top);
  chest.scale.y = 0.35;
  chest.position.y = 1.51;
  group.add(chest);
  // shoulders
  const shoulderMat = (!def.girl && def.id !== 'rex') ? top : skin;
  for (const sx of [-0.2, 0.2]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), shoulderMat);
    s.position.set(sx, 1.46, 0);
    group.add(s);
  }

  // ---- arms: shoulder pivot at 1.45, upper arm, forearm and hand ----
  const sleeve = !def.girl && def.id !== 'rex';
  const mkArm = (sx) => {
    const sh = new THREE.Group();
    sh.position.set(sx, 1.45, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.046, 0.28, 8), sleeve ? top : skin);
    upper.position.y = -0.14;
    sh.add(upper);
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.26, 8), skin);
    fore.position.y = -0.41;
    sh.add(fore);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.115, 0.055), skin);
    hand.position.y = -0.6;
    sh.add(hand);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.06, 0.03), skin);
    thumb.position.set(sx > 0 ? -0.045 : 0.045, -0.585, 0.02);
    sh.add(thumb);
    sh.rotation.z = sx > 0 ? -0.09 : 0.09;   // arms hang slightly away from the body
    group.add(sh);
    return sh;
  };
  const armL = mkArm(-0.225);
  const armR = mkArm(0.225);

  // ---- neck, head, hair and eyes ----
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.1, 8), skin);
  neck.position.y = 1.55;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), skin);
  head.scale.set(1, 1.14, 1.04);
  head.position.y = 1.69;
  group.add(head);

  // A ghost eye keeps a red halo so it shines in the dark.
  if (isGhost) {
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xff2a1e, transparent: true, opacity: 0.35, depthWrite: false });
    mats.push(haloMat);
    for (const ex of [-0.042, 0.042]) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), haloMat);
      h.position.set(ex, 1.7, 0.104);
      group.add(h);
    }
  }
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.123, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.42), hair);
  hairCap.scale.set(1, 1.14, 1.04);
  hairCap.position.y = 1.69;
  group.add(hairCap);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.17, 0.075), hair);
  hairBack.position.set(0, 1.66, -0.075);
  group.add(hairBack);
  if (def.long) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.36, 0.075), hair);
    back.position.set(0, 1.44, -0.085);
    group.add(back);
    for (const sx of [-0.098, 0.098]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.1), hair);
      side.position.set(sx, 1.6, -0.01);
      group.add(side);
    }
  }
  const eyeR = isGhost ? 0.028 : 0.016;
  for (const ex of [-0.042, 0.042]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 6, 5), eyeMat);
    e.position.set(ex, 1.7, 0.108);
    group.add(e);
  }

  return {
    group, mats, bodyMat, torso, head,
    parts: { armL, armR, legL, legR, torso, head }
  };
}

// Walk cycle: legs and arms swing in turn, and the body bobs a little.
export function poseCharacter(rig, walk, phase) {
  if (!rig || !rig.parts) return 0;
  const p = rig.parts;
  const sw = Math.sin(phase) * 0.62 * walk;
  p.legL.rotation.x = sw;
  p.legR.rotation.x = -sw;
  p.armL.rotation.x = -sw * 0.75;
  p.armR.rotation.x = sw * 0.75;
  return Math.abs(Math.cos(phase)) * 0.028 * walk;
}
