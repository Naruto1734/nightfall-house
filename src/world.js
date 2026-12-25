import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { walls, doors as doorDefs, rooms, cage, gate, FLOOR_Y, WALL_H } from '../shared/map.js';
import { textures, charTexture } from './textures.js';
import { charById } from '../shared/characters.js';

const EYE = 1.58;

function box(w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}
function cyl(rt, rb, h, seg, x, y, z, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}
function plane(w, d, x, y, z, rx = -Math.PI / 2) {
  const g = new THREE.PlaneGeometry(w, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}

export class World {
  constructor(canvas, quality = 'low') {
    this.canvas = canvas;
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'default', alpha: false, stencil: false });
    this.renderer.setPixelRatio(quality === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = false;
    this.renderer.setClearColor(0x05060a, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x05060a, 3, 18);
    this.camera = new THREE.PerspectiveCamera(74, 1, 0.08, 24);
    this.scene.add(this.camera);

    this.hemi = new THREE.HemisphereLight(0x9aa4c0, 0x1a1410, 0.55);
    this.scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xffffff, 0.22);
    this.scene.add(this.amb);

    this.flash = new THREE.SpotLight(0xfff0cc, 4.2, 17, 0.52, 0.55, 1.1);
    this.flash.visible = false;
    this.scene.add(this.flash);
    this.scene.add(this.flash.target);

    this.entities = new Map();
    this.items = [];
    this.doorMeshes = new Map();
    this.flickers = [];
    this.lightsOutUntil = 0;
    this.time = 0;

    this.buildStatic();
    this.buildDoors();
    this.buildProps();
    this.buildCage();
    this.buildGate();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  mat(key, tex, emissive, opts = {}) {
    if (!this.mats) this.mats = {};
    if (this.mats[key]) return this.mats[key];
    const m = new THREE.MeshLambertMaterial({
      map: tex || null,
      color: opts.color ?? 0xffffff,
      emissive: emissive ?? 0x000000,
      emissiveIntensity: opts.ei ?? 1,
      transparent: !!opts.transparent,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide
    });
    this.mats[key] = m;
    return m;
  }

  addMerged(geos, material) {
    if (!geos.length) return null;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, material);
    mesh.frustumCulled = true;
    this.scene.add(mesh);
    return mesh;
  }

  buildStatic() {
    // ---- walls ----
    const wallGeos = { '0': [], '1': [], '-1': [], fence: [] };
    for (const w of walls) {
      const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      const ry = -Math.atan2(dz, dx);
      const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2;
      const y0 = FLOOR_Y[w.f];
      if (w.kind === 'fence') {
        wallGeos.fence.push(box(len, 2.3, 0.14, mx, y0 + 1.15, mz, ry));
      } else {
        const h = WALL_H + 0.25;
        wallGeos[w.f].push(box(len, h, 0.2, mx, y0 + h / 2, mz, ry));
      }
    }
    this.addMerged(wallGeos['0'], this.mat('w0', textures.wall(), 0x2a2620));
    this.addMerged(wallGeos['1'], this.mat('w1', textures.wall2(), 0x24222a));
    this.addMerged(wallGeos['-1'], this.mat('wm', textures.basement(), 0x1e1c19));
    this.addMerged(wallGeos.fence, this.mat('fence', textures.fence(), 0x15100c));

    // ---- floors & ceilings ----
    const floorGeos = { wood: [], tile: [], concrete: [], ceil: [], yard: [] };
    for (const r of rooms) {
      const w = r.x2 - r.x1, d = r.z2 - r.z1;
      const cx = (r.x1 + r.x2) / 2, cz = (r.z1 + r.z2) / 2;
      const y = FLOOR_Y[r.f];
      let key = 'wood';
      if (r.name.includes('Kitchen') || r.name.includes('Washroom')) key = 'tile';
      if (r.f === -1) key = 'concrete';
      floorGeos[key].push(plane(w, d, cx, y + 0.01, cz));
      floorGeos.ceil.push(plane(w, d, cx, y + WALL_H, cz, Math.PI / 2));
    }
    // balcony + porch + yard
    floorGeos.wood.push(plane(5, 2.6, 6.5, FLOOR_Y[1] + 0.01, 8.3));
    floorGeos.concrete.push(plane(8, 2.2, -5, 0.02, 8.1));
    floorGeos.yard.push(plane(28, 13, 0, 0.0, 13.5));
    floorGeos.yard.push(plane(28, 6, 0, 0.0, 23));
    this.addMerged(floorGeos.wood, this.mat('fwood', textures.floorWood(), 0x1c140c));
    this.addMerged(floorGeos.tile, this.mat('ftile', textures.floorTile(), 0x14181a));
    this.addMerged(floorGeos.concrete, this.mat('fconc', textures.floorConcrete(), 0x161513));
    this.addMerged(floorGeos.ceil, this.mat('ceil', null, 0x0c0b0d, { color: 0x2a2622 }));
    this.addMerged(floorGeos.yard, this.mat('yard', textures.floorConcrete(), 0x0c0f0a, { color: 0x4a5a44 }));

    // ---- room bulbs (visual only, unlit emissive) ----
    for (const r of rooms) {
      const y = FLOOR_Y[r.f] + WALL_H - 0.18;
      const m = new THREE.MeshBasicMaterial({ color: r.light.color });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), m);
      bulb.position.set(r.light.x, y, r.light.z);
      this.scene.add(bulb);
      this.flickers.push({ mesh: bulb, mat: m, base: new THREE.Color(r.light.color), flicker: !!r.flicker, seed: Math.random() * 10, room: r.name });
    }
  }

  buildDoors() {
    const doorMat = this.mat('door', textures.door(), 0x1a120a);
    const gateMat = this.mat('iron', textures.fence(), 0x0c0a08);
    for (const d of doorDefs) {
      const y = FLOOR_Y[d.f];
      const g = new THREE.Group();
      if (d.kind === 'gate') {
        for (let i = -5; i <= 5; i++) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.6, 0.06), gateMat);
          bar.position.set(i * 0.22, 1.3, 0);
          g.add(bar);
        }
        for (const yy of [0.4, 1.3, 2.2]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 0.08), gateMat);
          rail.position.set(0, yy, 0);
          g.add(rail);
        }
        g.position.set(d.x, y, d.z);
      } else {
        const w = d.axis === 'x' ? 2 : 0.12;
        const dd = d.axis === 'x' ? 0.12 : 2;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 2.15, dd), doorMat);
        mesh.position.set(d.x, y + 1.08, d.z);
        g.add(mesh);
      }
      g.visible = !d.open;
      this.scene.add(g);
      this.doorMeshes.set(d.id, g);
    }
  }

  buildProps() {
    const wood = [], fabric = [], metal = [], dark = [], white = [], screen = [], red = [], green = [];
    const y0 = 0, y1 = FLOOR_Y[1], yb = FLOOR_Y[-1];

    // --- Living hall (ground) ---
    fabric.push(box(2.4, 0.55, 0.95, -7.2, y0 + 0.3, 3.2));           // sofa seat
    fabric.push(box(2.4, 0.75, 0.25, -7.2, y0 + 0.75, 2.75));         // sofa back
    fabric.push(box(0.25, 0.6, 0.95, -8.3, y0 + 0.55, 3.2));
    fabric.push(box(0.25, 0.6, 0.95, -6.1, y0 + 0.55, 3.2));
    wood.push(box(1.1, 0.08, 0.6, -6.4, y0 + 0.42, 5.0));             // coffee table
    wood.push(box(0.08, 0.4, 0.08, -6.9, y0 + 0.2, 4.75));
    wood.push(box(0.08, 0.4, 0.08, -5.9, y0 + 0.2, 4.75));
    wood.push(box(0.08, 0.4, 0.08, -6.9, y0 + 0.2, 5.25));
    wood.push(box(0.08, 0.4, 0.08, -5.9, y0 + 0.2, 5.25));
    dark.push(box(0.5, 0.5, 1.3, -8.4, y0 + 0.3, 5.6));               // TV stand
    dark.push(box(0.12, 0.8, 1.25, -8.55, y0 + 1.0, 5.6));            // TV body
    screen.push(box(0.04, 0.66, 1.08, -8.47, y0 + 1.0, 5.6));         // TV screen
    // stairs up (visual)
    for (let i = 0; i < 8; i++) wood.push(box(1.9, 0.16, 0.32, 7.95, y0 + 0.12 + i * 0.34, -4.9 - i * 0.28));

    // --- Kitchen & dining ---
    wood.push(box(1.9, 0.08, 1.0, -5.0, y0 + 0.78, -3.0));            // dining table
    for (const [dx, dz] of [[-5.8, -3.4], [-4.2, -3.4], [-5.8, -2.6], [-4.2, -2.6]]) wood.push(box(0.1, 0.76, 0.1, dx, y0 + 0.38, dz));
    for (const [dx, dz] of [[-5.0, -3.85], [-5.0, -2.15], [-6.05, -3.0], [-3.95, -3.0]]) wood.push(box(0.45, 0.9, 0.45, dx, y0 + 0.45, dz));
    wood.push(box(0.7, 0.9, 4.2, -8.5, y0 + 0.45, -3.2));             // counter
    dark.push(box(0.72, 0.06, 4.2, -8.5, y0 + 0.92, -3.2));
    dark.push(box(0.75, 1.9, 0.8, -8.5, y0 + 0.95, 0.1));             // fridge
    // basement stairs down (visual)
    for (let i = 0; i < 6; i++) wood.push(box(1.9, 0.14, 0.3, 3.1, y0 - 0.1 - i * 0.3, -4.2 - i * 0.3));

    // --- Bedroom 1 (ground) ---
    wood.push(box(1.6, 0.35, 2.1, 5.4, y0 + 0.22, 5.4));              // bed frame
    fabric.push(box(1.5, 0.22, 2.0, 5.4, y0 + 0.5, 5.4));
    white.push(box(0.9, 0.14, 0.4, 5.4, y0 + 0.68, 4.55));            // pillow
    wood.push(box(0.5, 0.5, 0.5, 7.2, y0 + 0.25, 6.4));               // side table
    wood.push(box(0.45, 2.0, 0.9, 8.4, y0 + 1.0, 4.2));               // wardrobe (ground)

    // --- Master bedroom (upper) ---
    wood.push(box(1.9, 0.4, 2.2, 4.4, y1 + 0.24, 5.4));               // bed
    fabric.push(box(1.8, 0.24, 2.1, 4.4, y1 + 0.55, 5.4));
    white.push(box(1.0, 0.14, 0.4, 4.4, y1 + 0.72, 4.5));
    wood.push(box(1.4, 2.3, 0.7, 7.6, y1 + 1.15, 6.2));               // wardrobe (hide)
    wood.push(box(1.3, 0.95, 0.5, 8.3, y1 + 0.48, 3.4));              // dresser
    // balcony rails
    metal.push(box(5, 0.08, 0.08, 6.5, y1 + 1.0, 9.55));
    metal.push(box(0.08, 1.0, 2.6, 4.05, y1 + 0.5, 8.3));
    metal.push(box(0.08, 1.0, 2.6, 8.95, y1 + 0.5, 8.3));

    // --- Bedroom 3 (upper) ---
    wood.push(box(1.0, 0.7, 1.4, -5.6, y1 + 0.42, 5.6));              // crib
    wood.push(box(0.9, 0.08, 1.3, -5.6, y1 + 0.8, 5.6));
    fabric.push(box(0.8, 0.12, 1.2, -5.6, y1 + 0.86, 5.6));
    wood.push(box(0.9, 0.5, 0.55, -7.8, y1 + 0.25, 2.4));             // toy chest
    wood.push(box(1.1, 0.35, 2.0, -3.4, y1 + 0.22, 5.8));             // single bed
    fabric.push(box(1.0, 0.2, 1.9, -3.4, y1 + 0.48, 5.8));

    // --- Washroom (upper) ---
    white.push(box(1.7, 0.6, 0.8, 7.2, y1 + 0.3, -5.4));              // bathtub
    white.push(box(1.5, 0.12, 0.62, 7.2, y1 + 0.58, -5.4));
    white.push(box(0.55, 0.85, 0.45, 3.2, y1 + 0.42, -6.3));          // sink
    white.push(box(0.45, 0.45, 0.6, 8.3, y1 + 0.22, -3.2));           // toilet
    white.push(box(0.45, 0.5, 0.2, 8.3, y1 + 0.6, -3.45));

    // --- Boiler room (basement) ---
    metal.push(cyl(0.55, 0.55, 1.9, 8, -8.0, yb + 0.95, 5.6));        // boiler tank
    metal.push(cyl(0.12, 0.12, 1.2, 6, -8.0, yb + 2.2, 5.6));
    for (const zz of [1.2, 2.6, 4.0]) metal.push(cyl(0.09, 0.09, 2.6, 6, -8.6, yb + 2.1, zz, 0, Math.PI / 2));
    metal.push(cyl(0.09, 0.09, 5.5, 6, -8.6, yb + 2.1, 4.6, Math.PI / 2));
    metal.push(cyl(0.09, 0.09, 3.0, 6, -6.5, yb + 2.4, 6.6, 0, Math.PI / 2));
    metal.push(box(0.9, 1.1, 0.2, -8.85, yb + 1.5, 2.0));             // fuse box
    red.push(box(0.1, 0.12, 0.06, -8.72, yb + 1.75, 2.0));

    // --- Storage room (basement) ---
    for (const [cx, cz, s] of [[-6.2, -4.2, 0.9], [-7.3, -5.4, 0.8], [-5.0, -5.8, 0.7], [-3.2, -1.6, 0.85], [-7.6, -1.2, 0.75]]) {
      wood.push(box(s, s, s, cx, yb + s / 2, cz, Math.random() * 0.4));
    }
    metal.push(box(0.5, 2.0, 2.6, -8.6, yb + 1.0, -3.2));             // shelf
    for (const yy of [0.5, 1.1, 1.7]) wood.push(box(0.55, 0.06, 2.5, -8.5, yb + yy, -3.2));

    // --- Cage room ---
    metal.push(cyl(1.6, 1.6, 0.04, 16, 4.8, yb + 0.03, 3.7));         // ritual circle
    red.push(cyl(0.9, 0.9, 0.05, 12, 4.8, yb + 0.05, 3.7));
    for (const [cx, cz] of [[1.2, 1.0], [8.0, 1.2], [1.4, 6.2], [8.2, 6.4]]) {
      dark.push(cyl(0.08, 0.1, 0.5, 6, cx, yb + 0.25, cz));
      red.push(cyl(0.04, 0.04, 0.16, 5, cx, yb + 0.58, cz));
    }

    // --- Yard: dead trees, porch posts, gate pillars ---
    for (const [tx, tz, sc] of [[-10.5, 11.5, 1.1], [11, 13.5, 1.25], [-6.5, 17.5, 0.9], [8.5, 10.5, 1.0], [12, 18.5, 0.85], [-12, 16.5, 1.0]]) {
      dark.push(cyl(0.16 * sc, 0.3 * sc, 3.2 * sc, 6, tx, 1.6 * sc, tz));
      dark.push(cyl(0.06 * sc, 0.12 * sc, 1.8 * sc, 5, tx + 0.7 * sc, 2.9 * sc, tz, 0, -0.7));
      dark.push(cyl(0.05 * sc, 0.1 * sc, 1.5 * sc, 5, tx - 0.6 * sc, 2.7 * sc, tz, 0.3, 0.8));
    }
    wood.push(box(0.22, 2.7, 0.22, -8.6, 1.35, 8.9));
    wood.push(box(0.22, 2.7, 0.22, -1.4, 1.35, 8.9));
    wood.push(box(7.6, 0.2, 2.4, -5, 2.8, 8.1));                       // porch roof
    dark.push(box(0.6, 3.0, 0.6, -1.6, 1.5, 20));
    dark.push(box(0.6, 3.0, 0.6, 1.6, 1.5, 20));

    this.addMerged(wood, this.mat('pwood', textures.door(), 0x241a10));
    this.addMerged(fabric, this.mat('pfab', textures.fabric(), 0x1c1420));
    this.addMerged(metal, this.mat('pmetal', textures.fence(), 0x1a1512));
    this.addMerged(dark, this.mat('pdark', textures.floorConcrete(), 0x0e0d0c));
    this.addMerged(white, this.mat('pwhite', null, 0x2a2f30, { color: 0xb9c2c4 }));
    this.addMerged(red, this.mat('pred', null, 0x661008, { color: 0xff3a22 }));
    this.tvMat = new THREE.MeshBasicMaterial({ color: 0x9fb4c8 });
    this.addMerged(screen, this.tvMat);
  }

  buildCage() {
    const geos = [];
    const { x1, z1, x2, z2 } = cage;
    const yb = FLOOR_Y[-1];
    const h = 2.3;
    const addBar = (x, z) => geos.push(box(0.06, h, 0.06, x, yb + h / 2, z));
    for (let x = x1; x <= x2 + 0.01; x += 0.35) {
      addBar(x, z1);
      if (x < 4.2 || x > 5.4) addBar(x, z2); // door gap on south side
    }
    for (let z = z1; z <= z2 + 0.01; z += 0.35) { addBar(x1, z); addBar(x2, z); }
    for (const yy of [0.25, 1.15, 2.25]) {
      geos.push(box(x2 - x1, 0.07, 0.07, (x1 + x2) / 2, yb + yy, z1));
      geos.push(box(0.07, 0.07, z2 - z1, x1, yb + yy, (z1 + z2) / 2));
      geos.push(box(0.07, 0.07, z2 - z1, x2, yb + yy, (z1 + z2) / 2));
      geos.push(box(1.2, 0.07, 0.07, 4.2, yb + yy, z2));
      geos.push(box(1.2, 0.07, 0.07, 6.0, yb + yy, z2));
    }
    this.addMerged(geos, this.mat('cage', textures.fence(), 0x1c1612));
  }

  buildGate() {
    this.gateBar = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: 0xffc04a });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.08), m);
    bar.position.set(0, 3.15, 20);
    this.gateBar.add(bar);
    this.gateBar.visible = false;
    this.scene.add(this.gateBar);
  }

  // ---------------- dynamic ----------------
  ensureEntity(id, role, charId) {
    const def = charById(charId);
    const old = this.entities.get(id);
    // A player who picks a new character gets a new body.
    if (old && old.charId !== def.id) this.removeEntity(id);
    if (this.entities.has(id)) return this.entities.get(id);
    const isGhost = role[0] === 'g';
    const g = new THREE.Group();
    const glow = isGhost ? 0.5 : 0.3;

    // torso: the outfit texture (top, print, skirt or trousers)
    const bodyMat = new THREE.MeshLambertMaterial({
      map: charTexture(def), color: 0xffffff,
      emissive: isGhost ? 0x2a3040 : 0x1a1618, emissiveIntensity: glow
    });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.72, 3, 10), bodyMat);
    body.position.y = 0.95;
    g.add(body);

    // legs, shoes and skirt
    const legMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(def.bottom), emissive: 0x121014, emissiveIntensity: glow });
    const skinMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(def.skin), emissive: 0x1a1412, emissiveIntensity: glow });
    const shoeMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(def.shoes), emissive: 0x0e0d10, emissiveIntensity: glow });
    for (const sx of [-0.11, 0.11]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.36, 6), legMat);
      leg.position.set(sx, 0.22, 0);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.27), shoeMat);
      shoe.position.set(sx, 0.05, 0.04);
      g.add(leg, shoe);
    }
    if (def.lower === 'skirt') {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.45, 0.34, 10, 1, true), legMat);
      skirt.position.y = 0.56;
      g.add(skirt);
    }

    // head, hair and eyes
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 7), skinMat);
    head.position.y = 1.7;
    g.add(head);
    const hairMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(def.hair), emissive: 0x0c0b10, emissiveIntensity: 1 });
    // A cap over the top, a panel at the back, so the face stays open.
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.212, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.38), hairMat);
    hair.position.y = 1.7;
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.3, 0.13), hairMat);
    hairBack.position.set(0, 1.68, -0.1);
    g.add(hair, hairBack);
    if (def.long) {
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.55, 0.12), hairMat);
      back.position.set(0, 1.4, -0.13);
      g.add(back);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: isGhost ? 0xff2020 : 0x08080c });
    for (const ex of [-0.075, 0.075]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(isGhost ? 0.035 : 0.028, 5, 4), eyeMat);
      e.position.set(ex, 1.7, 0.183);
      g.add(e);
    }

    const heldMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const held = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), heldMat);
    held.position.y = 2.0;
    held.visible = false;
    g.add(held);
    this.scene.add(g);
    const ent = {
      group: g, body, head, held, bodyMat, role, charId: def.id, target: null, cur: null, reveal: false,
      mats: [bodyMat, legMat, skinMat, shoeMat, hairMat, eyeMat, heldMat]
    };
    this.entities.set(id, ent);
    return ent;
  }

  removeEntity(id) {
    const e = this.entities.get(id);
    if (!e) return;
    this.scene.remove(e.group);
    e.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    e.mats.forEach((m) => m.dispose());
    this.entities.delete(id);
  }

  placeEntity(id, x, y, z, yaw, state, reveal, held, sprint, hidden) {
    const e = this.entities.get(id);
    if (!e) return;
    e.group.position.set(x, y, z);
    e.group.rotation.y = yaw;
    // a hidden survivor is not drawn, so a ghost has to search the spot to find them
    e.group.visible = state !== 'gone' && !hidden;
    e.held.visible = held >= 0;
    if (e.reveal !== !!reveal) {
      e.reveal = !!reveal;
      e.bodyMat.emissiveIntensity = reveal ? 1.1 : (e.role[0] === 'g' ? 0.5 : 0.3);
    }
    if (state === 'dead') e.group.rotation.x = -Math.PI / 2;
    else e.group.rotation.x = 0;
  }

  syncItems(items) {
    while (this.items.length < items.length) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 10), new THREE.MeshBasicMaterial({ color: 0xffb020, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
      halo.rotation.x = -Math.PI / 2;
      m.add(halo);
      this.scene.add(m);
      this.items.push(m);
    }
    items.forEach((it, i) => {
      const m = this.items[i];
      if (!m) return;
      const [id, f, x, z, carriedBy, found] = it;
      const visible = !carriedBy && !found;
      m.visible = visible;
      if (visible) m.position.set(x, FLOOR_Y[f] + 0.55 + Math.sin(this.time * 2 + i) * 0.08, z);
    });
  }

  setDoors(openIds) {
    const set = new Set(openIds);
    for (const [id, g] of this.doorMeshes) g.visible = !set.has(id);
  }

  setGate(progress, open) {
    this.gateBar.visible = progress > 0 && !open;
    if (this.gateBar.visible) this.gateBar.scale.x = Math.max(0.05, progress / 8);
  }

  setFlashlight(on, camYaw, camPitch, pos) {
    this.flash.visible = on;
    if (!on) return;
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(camPitch, camYaw, 0, 'YXZ'));
    this.flash.position.copy(pos);
    this.flash.target.position.copy(pos).add(dir.multiplyScalar(6));
  }

  lightsOut(seconds = 4) { this.lightsOutUntil = this.time + seconds; }

  update(dt) {
    this.time += dt;
    const out = this.time < this.lightsOutUntil;
    const dim = out ? 0.12 : 1;
    this.hemi.intensity = 0.55 * dim;
    this.amb.intensity = 0.22 * dim;
    if (out) this.flash.intensity = 0.6; else this.flash.intensity = 4.2;
    for (const f of this.flickers) {
      let k = 1;
      if (out) k = 0.08;
      else if (f.flicker) {
        const n = Math.sin(this.time * 13 + f.seed) * Math.sin(this.time * 7.3 + f.seed * 2);
        k = n > 0.35 ? 0.25 : 1;
      }
      f.mat.color.copy(f.base).multiplyScalar(k);
    }
    if (this.tvMat) {
      const n = 0.5 + 0.5 * Math.sin(this.time * 21) * Math.sin(this.time * 5.7);
      this.tvMat.color.setRGB(0.35 + n * 0.45, 0.45 + n * 0.45, 0.55 + n * 0.4);
    }
    for (let i = 0; i < this.items.length; i++) {
      const m = this.items[i];
      if (m.visible) m.rotation.y += dt * 1.6;
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render() { this.renderer.render(this.scene, this.camera); }
}

export { EYE };
