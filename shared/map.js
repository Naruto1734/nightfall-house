// Shared 3D map data: walls, doors, rooms, props, spawns, bot waypoints.
// All numbers are metres. x = east, z = south, floor: -1 basement, 0 ground, 1 upper.

export const FLOOR_Y = { '-1': -3.2, '0': 0, '1': 3.2 };
export const WALL_H = 2.7;

const W = (f, x1, z1, x2, z2, kind = 'wall') => ({ f, x1, z1, x2, z2, kind });

export const walls = [
  // ---------- Ground floor shell ----------
  W(0, -9, 7, -6, 7, 'outer'), W(0, -4, 7, 9, 7, 'outer'),   // front (door gap -6..-4)
  W(0, -9, -7, 9, -7, 'outer'),                              // back
  W(0, -9, -7, -9, 7, 'outer'),                               // west
  W(0, 9, -7, 9, -3, 'outer'), W(0, 9, -1, 9, 7, 'outer'),    // east (side door gap)
  // interior
  W(0, -9, 1, -6, 1), W(0, -4, 1, 1, 1),                      // living / kitchen
  W(0, 1, 1, 1, 7),                                           // living/kitchen | bedroom1
  W(0, 1, -7, 1, -1),                                         // kitchen | corridor
  W(0, 1, 3, 2, 3), W(0, 4, 3, 9, 3),                         // corridor | bedroom1
  W(0, 2.1, -7, 2.1, -3.4), W(0, 4.1, -7, 4.1, -3.4),         // basement stairwell alcove

  // ---------- Upper floor shell ----------
  W(1, -9, 7, 5, 7, 'outer'), W(1, 7, 7, 9, 7, 'outer'),      // balcony door gap 5..7
  W(1, -9, -7, 9, -7, 'outer'),
  W(1, -9, -7, -9, 7, 'outer'),
  W(1, 9, -7, 9, 7, 'outer'),
  W(1, -2, -7, -2, 3), W(1, -2, 5, -2, 7),                    // hallway | bedroom 3 (door 3..5)
  W(1, 2, -7, 2, -2), W(1, 2, 2, 2, 7),                       // east rooms | hallway
  W(1, 2, 2, 3, 2), W(1, 5, 2, 9, 2),                         // hallway | master (door 3..5)
  W(1, 2, -2, 6, -2), W(1, 8, -2, 9, -2),                     // hallway | washroom (door 6..8)

  // ---------- Basement shell ----------
  W(-1, -9, -7, 9, -7, 'outer'), W(-1, -9, 7, 9, 7, 'outer'),
  W(-1, -9, -7, -9, 7, 'outer'), W(-1, 9, -7, 9, 7, 'outer'),
  W(-1, -9, 0, -4, 0), W(-1, -2, 0, -1, 0),                   // boiler | storage (gap)
  W(-1, -1, -7, -1, -5), W(-1, -1, -3, -1, 1), W(-1, -1, 3, -1, 7), // west rooms | cage room
  W(-1, -1, -4, 3, -4), W(-1, 5, -4, 9, -4),                  // landing | cage room

  // ---------- Yard fence ----------
  W(0, -14, 7, -14, 20, 'fence'), W(0, 14, 7, 14, 20, 'fence'),
  W(0, -14, 20, -1, 20, 'fence'), W(0, 1, 20, 14, 20, 'fence')
];

// Doors: segment across the wall gap when closed.
export const doors = [
  { id: 'front', f: 0, x: -5, z: 7, axis: 'x', open: true, kind: 'wood', label: 'Front Door' },
  { id: 'basement', f: 0, x: 3.1, z: -3.4, axis: 'x', open: false, locked: 'basementKey', kind: 'wood', label: 'Basement Door' },
  { id: 'bed1', f: 0, x: 3, z: 3, axis: 'x', open: true, kind: 'wood', label: 'Bedroom Door' },
  { id: 'kitchen', f: 0, x: -5, z: 1, axis: 'x', open: true, kind: 'wood', label: 'Kitchen Door' },
  { id: 'side', f: 0, x: 9, z: -2, axis: 'z', open: false, locked: 'basementKey', kind: 'wood', label: 'Side Door' },
  { id: 'master', f: 1, x: 4, z: 2, axis: 'x', open: true, kind: 'wood', label: 'Master Door' },
  { id: 'bed3', f: 1, x: -2, z: 4, axis: 'z', open: true, kind: 'wood', label: 'Bedroom Door' },
  { id: 'wash', f: 1, x: 7, z: -2, axis: 'x', open: true, kind: 'wood', label: 'Washroom Door' },
  { id: 'balcony', f: 1, x: 6, z: 7, axis: 'x', open: true, kind: 'wood', label: 'Balcony Door' },
  { id: 'gate', f: 0, x: 0, z: 20, axis: 'x', open: false, kind: 'gate', label: 'Iron Gate' }
];

export const rooms = [
  { name: 'Living Hall', f: 0, x1: -9, z1: 1, x2: 1, z2: 7, tone: '#2a2118', light: { color: 0xffcf8a, i: 0.9, x: -4, z: 4 } },
  { name: 'Kitchen & Dining', f: 0, x1: -9, z1: -7, x2: 1, z2: 1, tone: '#232323', light: { color: 0xffe3b0, i: 0.7, x: -5, z: -3 } },
  { name: 'Bedroom 1', f: 0, x1: 1, z1: 3, x2: 9, z2: 7, tone: '#221c26', light: { color: 0x9fb6ff, i: 0.5, x: 5, z: 5 } },
  { name: 'Stair Hall', f: 0, x1: 1, z1: -7, x2: 9, z2: 3, tone: '#1d2024', light: { color: 0xffb570, i: 0.75, x: 5, z: -3 }, flicker: true },
  { name: 'Master Bedroom', f: 1, x1: 2, z1: 2, x2: 9, z2: 7, tone: '#241d24', light: { color: 0xffab7a, i: 0.55, x: 6, z: 5 } },
  { name: 'Bedroom 3', f: 1, x1: -9, z1: 1, x2: -2, z2: 7, tone: '#1e2420', light: { color: 0x8fe0c0, i: 0.45, x: -6, z: 4 } },
  { name: 'Hallway', f: 1, x1: -2, z1: -7, x2: 9, z2: 2, tone: '#1f2026', light: { color: 0xffd7a0, i: 0.6, x: 0, z: -1 }, flicker: true },
  { name: 'Washroom', f: 1, x1: 2, z1: -7, x2: 9, z2: -2, tone: '#1b2529', light: { color: 0xa8e6ff, i: 0.4, x: 6, z: -5 } },
  { name: 'Boiler Room', f: -1, x1: -9, z1: 0, x2: -1, z2: 7, tone: '#241414', light: { color: 0xff2a1a, i: 0.65, x: -5, z: 4 }, flicker: true },
  { name: 'Storage Room', f: -1, x1: -9, z1: -7, x2: -1, z2: 0, tone: '#1d1a14', light: { color: 0xffc070, i: 0.35, x: -6, z: -4 } },
  { name: 'Ritual Cage Room', f: -1, x1: -1, z1: -7, x2: 9, z2: 7, tone: '#1a1414', light: { color: 0xff3b3b, i: 0.5, x: 4, z: 4 }, flicker: true }
];

// Walkable bounds per floor, used to keep bots from wandering out of the world.
export const floorBounds = {
  '-1': { x1: -9, x2: 9, z1: -7, z2: 7 },
  '0': { x1: -9, x2: 9, z1: -7, z2: 23.9 },
  '1': { x1: -9, x2: 9, z1: -7, z2: 7 }
};
export const insideFloor = (f, x, z) => {
  const b = floorBounds[f];
  return !!b && x > b.x1 + 0.1 && x < b.x2 - 0.1 && z > b.z1 + 0.1 && z < b.z2 - 0.1;
};

export const cage = { f: -1, x1: 3.4, z1: 2.2, x2: 6.2, z2: 5.2 };
export const cageSpawn = { f: -1, x: 4.8, z: 3.7 };
export const gate = { f: 0, x: 0, z: 20, half: 1.2 };
export const escapeZone = { f: 0, x1: -3, z1: 20.6, x2: 3, z2: 24 };

// Spawn points sit so the starting look direction (survivors face +z, ghosts -z)
// shows a room instead of a wall right in front of the camera.
export const spawns = {
  survivor: [{ f: 0, x: -5.2, z: 2.4 }, { f: 0, x: -3.4, z: 2.4 }, { f: 0, x: -1.8, z: 2.4 }],
  ghost: [{ f: 0, x: 5, z: -2 }, { f: -1, x: 5, z: 1.5 }]
};

export const itemSpots = [
  { f: 0, x: 5.2, z: 5.6, room: 'Bedroom 1' },
  { f: 0, x: -6.5, z: 4.2, room: 'Living Hall' },
  { f: 0, x: -6.4, z: -4.4, room: 'Kitchen' },
  { f: 0, x: 7.4, z: 2.2, room: 'Stair Hall' },
  { f: 1, x: 7.2, z: 5.8, room: 'Master Bedroom' },
  { f: 1, x: -5.6, z: 5.4, room: 'Bedroom 3' },
  { f: 1, x: 6.2, z: -5.2, room: 'Washroom' },
  { f: 1, x: 0.2, z: 1.2, room: 'Hallway' },
  { f: -1, x: -6.2, z: 4.4, room: 'Boiler Room' },
  { f: -1, x: -6.2, z: -4.2, room: 'Storage Room' },
  { f: -1, x: 7.2, z: 5.4, room: 'Cage Room' }
];

export const hideSpots = [
  { id: 'underBed', f: 0, x: 5.4, z: 5.4, yaw: 0, label: 'Hide under bed' },
  { id: 'wardrobe', f: 1, x: 7.6, z: 6.2, yaw: 0, label: 'Hide in wardrobe' },
  { id: 'underCrib', f: 1, x: -5.6, z: 5.6, yaw: 0, label: 'Hide under crib' },
  { id: 'bathtub', f: 1, x: 7.2, z: -5.4, yaw: 0, label: 'Hide in bathtub' }
];

export const stairs = [
  { id: 'up1', f: 0, x1: 6.9, z1: -7, x2: 9, z2: -4.6, to: { f: 1, x: 1, z: -6 } },
  { id: 'down1', f: 1, x1: 0, z1: -7, x2: 2, z2: -4.6, to: { f: 0, x: 7.6, z: -5.6 } },
  { id: 'bdown', f: 0, x1: 2.1, z1: -5.4, x2: 4.1, z2: -3.7, to: { f: -1, x: 7.4, z: -5.6 } },
  { id: 'bup', f: -1, x1: 6.4, z1: -7, x2: 9, z2: -4.4, to: { f: 0, x: 3.1, z: -4.6 } }
];

// ---------- Collision ----------
const wallCache = {};
export const wallsFor = (f) => wallCache[f] || (wallCache[f] = walls.filter((w) => w.f === f));

export function closedDoorSegments(f, isOpen) {
  const out = [];
  for (const d of doors) {
    if (d.f !== f || d.open) continue;
    if (isOpen && isOpen(d.id)) continue;
    if (d.axis === 'x') out.push({ x1: d.x - 1, z1: d.z, x2: d.x + 1, z2: d.z, door: d });
    else out.push({ x1: d.x, z1: d.z - 1, x2: d.x, z2: d.z + 1, door: d });
  }
  return out;
}

export function segsFor(f, isOpen) {
  return wallsFor(f).concat(closedDoorSegments(f, isOpen));
}

function closestOnSeg(px, pz, s) {
  const dx = s.x2 - s.x1, dz = s.z2 - s.z1;
  const len2 = dx * dx + dz * dz || 1e-6;
  let t = ((px - s.x1) * dx + (pz - s.z1) * dz) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { x: s.x1 + dx * t, z: s.z1 + dz * t };
}

// Push a circle out of walls/doors. Returns new position.
export function resolveCircle(px, pz, r, f, isOpen) {
  const segs = segsFor(f, isOpen);
  let x = px, z = pz;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const c = closestOnSeg(x, z, s);
      let dx = x - c.x, dz = z - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        let d = Math.sqrt(d2);
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        x = c.x + (dx / d) * r;
        z = c.z + (dz / d) * r;
      }
    }
  }
  return { x, z };
}

function segIntersect(a, b) {
  const rx = a.x2 - a.x1, rz = a.z2 - a.z1;
  const sx = b.x2 - b.x1, sz = b.z2 - b.z1;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return false;
  const qx = b.x1 - a.x1, qz = b.z1 - a.z1;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}

export function clearLine(ax, az, bx, bz, f, isOpen) {
  if (Math.abs(ax - bx) < 0.01 && Math.abs(az - bz) < 0.01) return true;
  const seg = { x1: ax, z1: az, x2: bx, z2: bz };
  for (const w of segsFor(f, isOpen)) if (segIntersect(seg, w)) return false;
  return true;
}

// ---------- Bot waypoints ----------
function nodeList(f, pts) { return pts.map(([x, z]) => ({ id: `${f}_${x}_${z}`, f, x, z })); }

// ---------- Bot navigation: wall-aware 1 m grid ----------
const grid = [];
const gridIndex = new Map();

function wallDist(f, x, z) {
  let m = 1e9;
  for (const s of wallsFor(f)) {
    const c = closestOnSeg(x, z, s);
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < m) m = d;
  }
  return m;
}

function addGrid(f, x1, z1, x2, z2) {
  for (let x = x1; x <= x2; x++) {
    for (let z = z1; z <= z2; z++) {
      const key = `${f}_${x}_${z}`;
      if (gridIndex.has(key)) continue;
      if (wallDist(f, x, z) < 0.5) continue;
      const n = { id: key, f, x, z };
      grid.push(n);
      gridIndex.set(key, n);
    }
  }
}

addGrid(0, -8, -6, 8, 6);    // ground floor
addGrid(0, -6, 7, 2, 19);    // porch, yard path and gate
addGrid(0, -3, 19, 3, 23);   // escape run beyond the gate
addGrid(1, -8, -6, 8, 6);    // upper floor
addGrid(-1, -8, -6, 8, 6);   // basement

export const nodes = grid;

const links = [];
const pass = () => true; // planning ignores doors; bots push unlocked doors open on the way

// A straight walk for a body of radius r, not just a centre line.
function clearanceOK(ax, az, bx, bz, f, r) {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(dist / 0.4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (wallDist(f, ax + (bx - ax) * t, az + (bz - az) * t) < r) return false;
  }
  return true;
}

export function buildGraph() {
  if (links.length) return links;
  const closedByFloor = new Map();
  for (const f of [0, 1, -1]) closedByFloor.set(f, closedDoorSegments(f, () => false));
  for (const n of grid) {
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const o = gridIndex.get(`${n.f}_${n.x + dx}_${n.z + dz}`);
      if (!o) continue;
      if (!clearLine(n.x, n.z, o.x, o.z, n.f, pass)) continue;
      if (!clearanceOK(n.x, n.z, o.x, o.z, n.f, 0.5)) continue;
      let block = null;
      const seg = { x1: n.x, z1: n.z, x2: o.x, z2: o.z };
      for (const ds of closedByFloor.get(n.f) || []) {
        if (segIntersect(seg, ds)) { block = ds.door.id; break; }
      }
      links.push([n.id, o.id, 1, block]);
    }
  }
  // stair / teleport links between floors
  for (const st of stairs) {
    const hub = nearestNode(st.to.f, st.to.x, st.to.z);
    if (!hub) continue;
    for (const e of grid) {
      if (e.f !== st.f) continue;
      if (e.x < st.x1 || e.x > st.x2 || e.z < st.z1 || e.z > st.z2) continue;
      links.push([e.id, hub.id, 8]);
    }
  }
  return links;
}

export function nearestNode(f, x, z, filter) {
  let best = null, bd = 1e9;
  for (const n of grid) {
    if (n.f !== f) continue;
    if (filter && !filter(n)) continue;
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}

function visibleStart(f, x, z, canPass) {
  const cx = Math.round(x), cz = Math.round(z);
  let best = null, bd = 1e9;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const n = gridIndex.get(`${f}_${cx + dx}_${cz + dz}`);
      if (!n) continue;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d >= bd) continue;
      if (!clearLine(x, z, n.x, n.z, f, pass)) continue;
      if (!clearanceOK(x, z, n.x, n.z, f, 0.45)) continue;
      if (doorBlocked(x, z, n.x, n.z, f, canPass)) continue;
      bd = d; best = n;
    }
  }
  return best || nearestNode(f, x, z);
}

function doorBlocked(ax, az, bx, bz, f, canPass) {
  const seg = { x1: ax, z1: az, x2: bx, z2: bz };
  for (const ds of closedDoorSegments(f, () => false)) {
    if (!canPass(ds.door.id) && segIntersect(seg, ds)) return true;
  }
  return false;
}

function smooth(path, canPass) {
  if (path.length < 3) return path;
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = i + 1;
    for (let k = i + 2; k < path.length; k++) {
      if (path[k].f !== path[i].f) break;
      if (!clearLine(path[i].x, path[i].z, path[k].x, path[k].z, path[i].f, pass)) break;
      if (!clearanceOK(path[i].x, path[i].z, path[k].x, path[k].z, path[i].f, 0.45)) break;
      if (doorBlocked(path[i].x, path[i].z, path[k].x, path[k].z, path[i].f, canPass)) break;
      j = k;
    }
    out.push(path[j]);
    i = j;
  }
  return out;
}

const byId = new Map(grid.map((n) => [n.id, n]));

export function pathfind(from, to, canPass = () => true) {
  buildGraph();
  const a = visibleStart(from.f, from.x, from.z, canPass);
  const b = visibleStart(to.f, to.x, to.z, canPass);
  if (!a || !b) return [];
  if (a.id === b.id) return [{ f: to.f, x: to.x, z: to.z }];

  const adj = new Map();
  for (const [x, y, w, block] of links) {
    if (block && !canPass(block)) continue;
    if (!adj.has(x)) adj.set(x, []);
    if (!adj.has(y)) adj.set(y, []);
    adj.get(x).push([y, w]);
    adj.get(y).push([x, w]);
  }
  const q = [a.id];
  const prev = new Map([[a.id, null]]);
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    if (cur === b.id) break;
    for (const [nx] of adj.get(cur) || []) {
      if (!prev.has(nx)) { prev.set(nx, cur); q.push(nx); }
    }
  }
  if (!prev.has(b.id)) return [{ f: to.f, x: to.x, z: to.z }];
  const raw = [];
  let cur = b.id;
  while (cur) { raw.push(byId.get(cur)); cur = prev.get(cur); }
  raw.reverse();
  const out = smooth(raw, canPass).map((n) => ({ f: n.f, x: n.x, z: n.z }));
  if (to.f === out[out.length - 1].f && Math.hypot(out[out.length - 1].x - to.x, out[out.length - 1].z - to.z) > 0.05) {
    out.push({ f: to.f, x: to.x, z: to.z });
  }
  return out;
}
