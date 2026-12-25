import {
  MATCH_SECONDS, CAGE_SECONDS, SURV_SPEED, SURV_SPRINT, BANSHEE_SPEED, BUTCHER_SPEED,
  CAPTURE_RANGE, ITEMS, ROLE_LABEL, clamp
} from '../shared/rules.js';
import {
  spawns, itemSpots, doors as doorDefs, clearLine, pathfind, nodes, cage, cageSpawn,
  escapeZone, stairs, resolveCircle, gate, insideFloor, hideSpots
} from '../shared/map.js';
import { safeChar } from '../shared/characters.js';

const ITEM_POOLS = {
  basementKey: [0, 4, 5, 7, 1],
  mainFuse: [8, 3, 2, 7],
  crowbar: [9],
  boltCutters: [2, 6, 10, 4],
  gateKey: [4, 5, 0, 7]
};

const botNames = ['Mara', 'Iris', 'Cole', 'Vesper', 'Nyx'];

// A dropped player keeps their seat this long, then the room is swept away.
const REJOIN_WINDOW = 10 * 60 * 1000;

// How far a point is from a line segment (used to keep escape routes clear of a ghost).
function segPointDist(ax, az, bx, bz, px, pz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1e-6;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export class GameRoom {
  constructor(code, broadcast) {
    this.code = code;
    this.broadcast = broadcast;
    this.players = new Map();
    this.phase = 'lobby';
    this.timeLeft = MATCH_SECONDS;
    this.gateProgress = 0;
    this.gateOpen = false;
    this.items = [];
    this.doorState = new Map(doorDefs.map((d) => [d.id, { open: !!d.open }]));
    this.cageTimer = 0;
    this.cageId = null;
    this.rescueProgress = 0;
    this.revealUntil = 0;
    this.lastSnapshot = 0;
    this.rngSeed = Math.random();
    this.flags = [];
    this.tick = 0;
    this.lastStep = Date.now();
    this.timer = setInterval(() => this.step(), 20);
    this.closed = false;
  }

  get survivors() { return [...this.players.values()].filter((p) => p.role[0] === 's'); }
  get ghosts() { return [...this.players.values()].filter((p) => p.role[0] === 'g'); }
  get humans() { return [...this.players.values()].filter((p) => !p.bot); }
  get online() { return this.humans.filter((p) => !p.dropped); }

  addPlayer({ id, name, role, bot = false, token = null, char = null }) {
    if (this.players.size >= 5 && !this.players.has(id)) return null;
    const used = new Set([...this.players.values()].map((p) => p.role));
    if (!role || used.has(role)) role = ['s1', 's2', 's3', 'g1', 'g2'].find((r) => !used.has(r));
    if (!role) return null;
    const isGhost = role[0] === 'g';
    const sp = isGhost ? spawns.ghost[role === 'g1' ? 0 : 1] : spawns.survivor[(+role[1] - 1) % 3];
    const p = {
      id, name, role, bot, token, char: safeChar(char, role),
      f: sp.f, x: sp.x, z: sp.z, yaw: 0,
      state: 'lobby', captures: 0, held: null, sprint: false,
      dropped: 0,
      lastMoveAt: 0, captureCd: 0, abilityUntil: 0, abilityCd: 0,
      reveal: false, hurt: 0
    };
    this.players.set(id, p);
    return p;
  }

  // A seat that comes back: same id and token gets the old role, items and score.
  rejoinPlayer({ id, token }) {
    const p = this.players.get(id);
    if (!p || p.bot || !token || p.token !== token) return null;
    p.dropped = 0;
    return p;
  }

  // A player who clicks Leave gives up the seat at once, also mid-match.
  leavePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.held != null && this.items[p.held] && this.items[p.held].carriedBy === id) {
      this.items[p.held].carriedBy = null;
      this.items[p.held].found = false;
    }
    this.players.delete(id);
    if (this.hostId === id) {
      const next = this.online[0];
      this.hostId = next ? next.id : null;
    }
    if (this.phase === 'playing') this.checkWin();
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    // Mid-match: keep the seat, role, held item and captures so the player can return.
    if (this.phase === 'playing' && !p.bot) {
      p.dropped = Date.now();
      p.sprint = false;
      p.inHide = false;
      p.hideSpot = null;
      return;
    }
    if (p.held != null && this.items[p.held] && this.items[p.held].carriedBy === id) {
      this.items[p.held].carriedBy = null;
    }
    this.players.delete(id);
    if (this.phase === 'playing') this.checkWin();
  }

  fillBots() {
    let i = 0;
    while (this.players.size < 5) {
      const id = 'bot' + Math.random().toString(36).slice(2, 7);
      const used = new Set([...this.players.values()].map((p) => p.role));
      const role = ['s1', 's2', 's3', 'g1', 'g2'].find((r) => !used.has(r));
      const p = this.addPlayer({ id, name: botNames[i++ % botNames.length], role, bot: true });
      if (!p) break;
      p.botTarget = null;
      p.botPath = null;
      p.botRepath = 0;
      p.botHold = 0;
    }
  }

  randomizeItems() {
    const used = new Set();
    this.items = ITEMS.map((def) => {
      const pool = ITEM_POOLS[def.id] || [0];
      let idx = pool[(Math.random() * pool.length) | 0];
      let guard = 0;
      while (used.has(idx) && guard++ < 20) idx = (idx + 1) % itemSpots.length;
      used.add(idx);
      const sp = itemSpots[idx];
      return { id: def.id, f: sp.f, x: sp.x, z: sp.z, carriedBy: null, found: false };
    });
  }

  start() {
    if (this.phase === 'playing') return;
    this.fillBots();
    this.randomizeItems();
    this.phase = 'playing';
    this.graceUntil = 0;
    this.timeLeft = MATCH_SECONDS;
    this.gateProgress = 0;
    this.gateOpen = false;
    this.cageTimer = 0;
    this.cageId = null;
    this.caged = new Map();
    this.rescues = 0;
    this.doorState = new Map(doorDefs.map((d) => [d.id, { open: !!d.open }]));
    for (const p of this.players.values()) {
      const isGhost = p.role[0] === 'g';
      const sp = isGhost ? spawns.ghost[p.role === 'g1' ? 0 : 1] : spawns.survivor[(+p.role[1] - 1) % 3];
      Object.assign(p, {
        f: sp.f, x: sp.x, z: sp.z, yaw: isGhost ? 0 : Math.PI,
        state: isGhost ? 'hunting' : 'alive', captures: 0, held: null,
        captureCd: 0, abilityCd: 0, abilityUntil: 0, reveal: false, botPath: null, botHold: 0,
        inHide: false, hideSpot: null,
        patrolUntil: isGhost && p.bot ? Date.now() + 20000 : 0
      });
    }
    this.pushEvent({ kind: 'matchStart', text: 'The house is sealed. Find the 5 items and open the gate.' });
    this.broadcastLobby();
  }

  isOpen = (id) => this.doorState.get(id)?.open;

  step() {
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.005, (now - this.lastStep) / 1000));
    this.lastStep = now;
    this.tick++;
    if (this.phase === 'playing') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      this.graceUntil = this.graceUntil || (now + 15000);
      for (const p of this.players.values()) {
        if (p.captureCd > 0) p.captureCd -= dt;
        if (p.abilityCd > 0) p.abilityCd -= dt;
        p.reveal = p.role[0] === 's' && now < this.revealUntil && p.sprint && !p.inHide;
      }
      this.updateBots(dt);
      this.updateSearches(dt);
      this.updateCage(dt);
      this.updateGate(dt);
      this.updateCaptures();
      this.checkEscape();
      if (this.timeLeft <= 0) this.finish(this.survivors.some((s) => s.state === 'escaped') ? 'survivors' : 'ghosts');
    }
    if (now - this.lastSnapshot > 1000 / 15) {
      this.lastSnapshot = now;
      this.sendState();
    }
  }

  sendState() {
    const ents = [];
    for (const p of this.players.values()) {
      if (p.state === 'gone') continue;
      ents.push([p.id, p.role, p.name, p.bot ? 1 : 0, p.f, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2),
        p.state, p.sprint ? 1 : 0, p.captures, p.reveal ? 1 : 0, p.held ?? -1, +(p.abilityUntil > Date.now() ? 1 : 0),
        p.inHide ? 1 : 0, p.char || safeChar(null, p.role)]);
    }
    this.net({
      type: 'state',
      t: Date.now(),
      phase: this.phase,
      timeLeft: +this.timeLeft.toFixed(1),
      gate: [+this.gateProgress.toFixed(2), this.gateOpen ? 1 : 0],
      doors: [...this.doorState.entries()].filter(([, v]) => v.open).map(([k]) => k),
      items: this.items.map((it) => [it.id, it.f, it.x, it.z, it.carriedBy || '', it.found ? 1 : 0]),
      ents,
      cage: this.cageId ? [this.cageId, +this.cageTimer.toFixed(1)] : null,
      cages: this.caged ? [...this.caged].map(([id, t]) => [id, +Math.max(0, t).toFixed(1)]) : [],
      rescue: +this.rescueProgress.toFixed(2),
      reveal: Date.now() < this.revealUntil
    });
  }

  net(msg) { this.broadcast(this.code, msg); }
  pushEvent(e) { this.net({ type: 'event', ...e }); }

  broadcastLobby() {
    this.net({
      type: 'lobby',
      code: this.code,
      phase: this.phase,
      host: this.hostId,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, role: p.role, bot: p.bot, char: p.char, ready: p.state === 'lobby'
      }))
    });
  }

  // ---------------- player input ----------------
  setInput(id, d) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'playing' && p.state !== 'alive' && p.state !== 'hunting') return;
    const now = Date.now();
    const isGhost = p.role[0] === 'g';
    p.yaw = d.yaw ?? p.yaw;
    p.holding = !!d.hold;

    // A floor change is only valid through a stairway, and the body lands at its exit.
    if (d.f !== undefined && d.f !== p.f) {
      const st = stairs.find((s) => s.f === p.f && s.to.f === d.f &&
        p.x > Math.min(s.x1, s.x2) - 1.2 && p.x < Math.max(s.x1, s.x2) + 1.2 &&
        p.z > Math.min(s.z1, s.z2) - 1.2 && p.z < Math.max(s.z1, s.z2) + 1.2);
      if (st) {
        p.f = d.f; p.x = st.to.x; p.z = st.to.z;
        p.moving = false; p.sprint = false;
        p.lastSeen = now;
        return;
      }
    }

    const maxSpeed = isGhost ? 7.6 : SURV_SPRINT;
    const dt = 0.12;
    const step = maxSpeed * dt * 2.2;
    const dx = clamp(d.x - p.x, -step, step);
    const dz = clamp(d.z - p.z, -step, step);
    let nx = p.x + dx, nz = p.z + dz;
    // Ghosts pass through walls only during the phase ability.
    const phased = isGhost && p.abilityUntil > now;
    if (!phased) {
      const r = resolveCircle(nx, nz, 0.34, p.f, this.isOpen);
      nx = r.x; nz = r.z;
    }
    // a hidden survivor stays put; only the look direction is still free
    if (p.inHide) { p.moving = false; p.sprint = false; return; }
    p.x = nx; p.z = nz;
    p.sprint = !!d.sprint;
    p.moving = !!d.moving;
    p.lastSeen = now;
  }

  pickup(id, itemIdx) {
    if (this.phase !== 'playing') return;
    const p = this.players.get(id);
    const it = this.items[itemIdx];
    if (!p || !it || p.state !== 'alive' || p.held != null) return;
    if (it.carriedBy || it.f !== p.f) return;
    if (Math.hypot(it.x - p.x, it.z - p.z) > 2.6) return;
    it.carriedBy = id; it.found = true; p.held = itemIdx;
    this.pushEvent({ kind: 'sfx', sfx: 'pickup', f: p.f });
    this.pushEvent({ kind: 'toast', text: `${p.name} found the ${ITEMS[itemIdx].label} (${this.items.filter((i) => i.found).length}/5)` });
  }

  drop(id) {
    const p = this.players.get(id);
    if (!p || p.held == null) return;
    const it = this.items[p.held];
    it.carriedBy = null; it.f = p.f; it.x = p.x; it.z = p.z;
    // A dropped item is loose again: it shows on the floor and the team can take it.
    it.found = false;
    p.held = null;
  }

  // A survivor hides only in a real spot, and the server owns the position.
  setHide(id, on) {
    const p = this.players.get(id);
    if (!p || p.role[0] !== 's') return;
    if (!on) {
      p.inHide = false;
      p.hideSpot = null;
      p.holding = false;
      return;
    }
    if (p.state !== 'alive' || this.phase !== 'playing') return;
    const spot = hideSpots.find((s) => s.f === p.f && Math.hypot(s.x - p.x, s.z - p.z) < 2);
    if (!spot) return;
    p.inHide = true;
    p.hideSpot = spot.id;
    p.f = spot.f; p.x = spot.x; p.z = spot.z;
    p.sprint = false;
    p.holding = false;
  }

  // A ghost presses and holds at a hiding place to search it.
  updateSearches(dt) {
    for (const g of this.ghosts) {
      if (g.state !== 'hunting' || !g.holding) { g.searchProgress = 0; continue; }
      const spot = hideSpots.find((s) => s.f === g.f && Math.hypot(s.x - g.x, s.z - g.z) < 2.2);
      if (!spot) { g.searchProgress = 0; continue; }
      g.searchProgress = (g.searchProgress || 0) + dt;
      if (g.searchProgress >= 1.2) {
        g.searchProgress = 0;
        this.flushHideSpot(spot, g);
      }
    }
  }

  flushHideSpot(spot, ghost) {
    const victim = this.survivors.find((s) => s.state === 'alive' && s.inHide && s.hideSpot === spot.id);
    if (!victim) {
      this.pushEvent({ kind: 'sfx', sfx: 'door', f: spot.f, x: spot.x, z: spot.z });
      return false;
    }
    victim.inHide = false;
    victim.hideSpot = null;
    victim.f = spot.f; victim.x = spot.x; victim.z = spot.z;
    victim.safeUntil = 0;
    this.pushEvent({ kind: 'found', who: victim.id, by: ghost.id, name: victim.name });
    this.pushEvent({ kind: 'sfx', sfx: 'shatter', f: spot.f, x: spot.x, z: spot.z });
    return true;
  }

  useDoor(id, doorId) {
    const p = this.players.get(id);
    const def = doorDefs.find((d) => d.id === doorId);
    const st = this.doorState.get(doorId);
    if (!p || !def || !st || st.open) return;
    if (def.f !== p.f) return;
    if (Math.hypot(def.x - p.x, def.z - p.z) > 3) return;
    if (def.locked === 'basementKey') {
      if (p.role[0] !== 's' || p.held == null || this.items[p.held].id !== 'basementKey') return;
      st.open = true;
      this.pushEvent({ kind: 'toast', text: 'The basement is unlocked.' });
      this.pushEvent({ kind: 'sfx', sfx: 'door' });
    } else if (p.role[0] === 'g' && p.role === 'g2' && def.kind !== 'gate') {
      // The iron gate opens only for the survivors' escape, never for a ghost.
      st.open = true;
      this.pushEvent({ kind: 'sfx', sfx: 'slam', f: p.f });
    }
  }

  ghostAbility(id, which) {
    const p = this.players.get(id);
    if (!p || p.role[0] !== 'g' || p.abilityCd > 0 || this.phase !== 'playing') return;
    const now = Date.now();
    if (which === 1) {
      p.abilityCd = 9;
      // Only the Banshee walks through walls. The Butcher smashes doors with the door message.
      if (p.role === 'g1') {
        p.abilityUntil = now + 2500;
        this.pushEvent({ kind: 'sfx', sfx: 'phase' });
        this.pushEvent({ kind: 'toast', text: `${p.name} phased.` });
      }
    } else {
      p.abilityCd = 12;
      if (p.role === 'g2') {
        this.revealUntil = now + 3000;
        this.pushEvent({ kind: 'sfx', sfx: 'radar' });
        this.pushEvent({ kind: 'toast', text: 'Radar pulse: running survivors exposed.' });
      } else {
        this.stopScareAt(p);
        this.pushEvent({ kind: 'scare', f: p.f, x: p.x, z: p.z, room: this.roomAt(p.f, p.x, p.z) });
      }
    }
    this.pushEvent({ kind: 'ability', who: id, which });
  }

  stopScareAt(p) {
    this.pushEvent({ kind: 'sfx', sfx: 'shatter', f: p.f, x: p.x, z: p.z });
  }

  roomAt(f, x, z) {
    return this.roomsByName(f, x, z);
  }

  roomsByName(f, x, z) {
    return `${f}@${Math.round(x / 4)},${Math.round(z / 4)}`;
  }

  holdAction(id, kind, on) {
    const p = this.players.get(id);
    if (!p) return;
    p.holdKind = on ? kind : null;
  }

  // ---------------- simulation ----------------
  updateCage(dt) {
    if (!this.caged) this.caged = new Map();
    // drop anyone who is no longer caged
    for (const [id, v] of this.caged) {
      const p = this.players.get(id);
      if (!p || p.state !== 'caged') this.caged.delete(id); else this.caged.set(id, v - dt);
    }
    if (!this.caged.size) {
      this.cageId = null; this.cageTimer = 0; this.rescueProgress = 0;
      return;
    }
    const [firstId, firstT] = [...this.caged.entries()][0];
    this.cageId = firstId;
    this.cageTimer = Math.max(0, firstT);
    const rescuer = this.survivors.find((s) => s.state === 'alive' && s.f === -1 && Math.hypot(s.x - cageSpawn.x, s.z - cageSpawn.z) < 3.2);
    if (rescuer && rescuer.holding) this.rescueProgress += dt;
    else this.rescueProgress = Math.max(0, this.rescueProgress - dt * 0.6);
    if (this.rescueProgress >= 2.5) {
      for (const id of [...this.caged.keys()]) {
        const victim = this.players.get(id);
        if (!victim) continue;
        victim.state = 'alive';
        victim.captures = 1;
        victim.f = -1; victim.x = cageSpawn.x; victim.z = cageSpawn.z + 1.6;
        // brief safety window so a ghost at the cage cannot instantly re-take them
        victim.safeUntil = Date.now() + 8000;
        this.rescues = (this.rescues || 0) + 1;
        this.pushEvent({ kind: 'rescued', who: victim.id });
      }
      this.pushEvent({ kind: 'toast', text: 'The cage is open. Go.' });
      this.pushEvent({ kind: 'sfx', sfx: 'rescue' });
      this.caged.clear();
      this.cageId = null; this.cageTimer = 0; this.rescueProgress = 0;
      return;
    }
    let lost = false;
    for (const [id, t] of [...this.caged]) {
      if (t > 0) continue;
      const victim = this.players.get(id);
      this.caged.delete(id);
      if (!victim || victim.state !== 'caged') continue;
      victim.state = 'dead';
      lost = true;
      this.pushEvent({ kind: 'toast', text: `${victim.name} was never rescued.` });
    }
    if (lost) this.checkWin();
    if (!this.caged.size) { this.cageId = null; this.cageTimer = 0; this.rescueProgress = 0; }
  }

  updateGate(dt) {
    if (this.gateOpen) return;
    const allFound = this.items.every((i) => i.found);
    if (!allFound) return;
    const holder = this.survivors.find((s) => s.state === 'alive' && s.f === 0 && s.holding &&
      Math.hypot(s.x - gate.x, s.z - (gate.z - 1.8)) < 3.2);
    if (holder) {
      this.gateProgress = Math.min(8, this.gateProgress + dt);
      if (this.gateProgress >= 8) {
        this.gateOpen = true;
        this.doorState.get('gate').open = true;
        this.pushEvent({ kind: 'toast', text: 'THE GATE IS OPEN. RUN.' });
        this.pushEvent({ kind: 'sfx', sfx: 'gateOpen' });
      }
    }
  }

  updateCaptures() {
    const now = Date.now();
    if (now < (this.graceUntil || 0)) return;
    for (const g of this.ghosts) {
      if (g.state === 'dead' || g.captureCd > 0) continue;
      for (const s of this.survivors) {
        if (s.state !== 'alive' || s.f !== g.f) continue;
        // a hidden survivor cannot be grabbed; a ghost must search the spot first
        if (s.inHide) continue;
        if (now < (s.safeUntil || 0)) continue;
        if (Math.hypot(s.x - g.x, s.z - g.z) > CAPTURE_RANGE) continue;
        this.capture(g, s, now);
        break;
      }
    }
  }

  capture(ghost, sv, now) {
    ghost.captureCd = 6;
    // the house feeds on a capture: both ghosts back off, so the team gets a rescue window
    for (const g of this.ghosts) {
      g.captureCd = Math.max(g.captureCd || 0, 6);
      g.patrolUntil = Math.max(g.patrolUntil || 0, now + 22000);
      g.botPath = null;
    }
    sv.captures = (sv.captures || 0) + 1;
    if (sv.held != null) {
      const it = this.items[sv.held];
      it.carriedBy = null; it.f = sv.f; it.x = sv.x; it.z = sv.z;
      sv.held = null;
    }
    if (sv.captures >= 2) {
      sv.state = 'dead';
      this.pushEvent({ kind: 'capture', who: sv.id, by: ghost.id, dead: 1, name: sv.name });
    } else {
      sv.state = 'caged';
      sv.inHide = false;
      sv.f = cage.f; sv.x = cageSpawn.x + (Math.random() - 0.5) * 2; sv.z = cageSpawn.z + (Math.random() - 0.5) * 1.6;
      if (!this.caged) this.caged = new Map();
      this.caged.set(sv.id, CAGE_SECONDS);
      this.cageId = this.cageId || sv.id;
      this.cageTimer = CAGE_SECONDS;
      this.rescueProgress = 0;
      this.pushEvent({ kind: 'capture', who: sv.id, by: ghost.id, dead: 0, name: sv.name, t: CAGE_SECONDS });
    }
    this.checkWin();
  }

  checkEscape() {
    for (const s of this.survivors) {
      if (s.state !== 'alive' || !this.gateOpen || s.f !== 0) continue;
      if (s.x > escapeZone.x1 && s.x < escapeZone.x2 && s.z > escapeZone.z1) {
        s.state = 'escaped';
        s.f = 0; s.z = escapeZone.z1 + 1;
        this.pushEvent({ kind: 'toast', text: `${s.name} escaped the house.` });
        this.pushEvent({ kind: 'escaped', who: s.id, name: s.name });
        if (this.cageId === s.id) this.cageId = null;
      }
    }
    this.checkWin();
  }

  checkWin() {
    if (this.phase !== 'playing') return;
    const alive = this.survivors.filter((s) => s.state === 'alive' || s.state === 'escaped');
    if (this.survivors.every((s) => s.state === 'dead' || s.state === 'escaped')) {
      if (this.survivors.some((s) => s.state === 'escaped')) this.finish('survivors');
      else this.finish('ghosts');
    } else if (this.survivors.every((s) => s.state === 'escaped')) {
      this.finish('survivors');
    }
  }

  finish(winner) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.winner = winner;
    for (const p of this.players.values()) if (p.state === 'lobby') p.state = 'lobby';
    this.net({ type: 'gameOver', winner, text: winner === 'survivors' ? 'The survivors escaped into the night.' : 'The house keeps them forever.' });
    this.broadcastLobby();
  }

  resetToLobby() {
    this.phase = 'lobby';
    this.timeLeft = MATCH_SECONDS;
    this.gateProgress = 0; this.gateOpen = false; this.cageId = null; this.cageTimer = 0;
    this.caged = new Map(); this.rescues = 0;
    this.items = []; this.revealUntil = 0;
    for (const p of this.players.values()) {
      if (p.bot || p.dropped) { this.players.delete(p.id); continue; }
      Object.assign(p, { state: 'lobby', held: null, captures: 0, reveal: false, inHide: false, hideSpot: null });
    }
    this.broadcastLobby();
  }

  // ---------------- bots ----------------
  updateBots(dt) {
    const now = Date.now();
    for (const p of this.players.values()) {
      if (!p.bot) continue;
      if (p.role[0] === 's') this.updateSurvivorBot(p, dt, now);
      else this.updateGhostBot(p, dt, now);
    }
  }

  moveBot(p, tx, tz, speed, dt) {
    // bots open nearby unlocked doors (and the basement door if they hold the key)
    for (const def of doorDefs) {
      if (def.f !== p.f) continue;
      const st = this.doorState.get(def.id);
      if (!st || st.open) continue;
      if (Math.hypot(def.x - p.x, def.z - p.z) > 1.9) continue;
      const keyOk = !def.locked || (p.held != null && this.items[p.held] && this.items[p.held].id === def.locked);
      if (keyOk) st.open = true;
    }
    const dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const step = speed * dt;
    const nx = p.x + (dx / d) * Math.min(step, d);
    const nz = p.z + (dz / d) * Math.min(step, d);
    const sx = p.x, sz = p.z;
    const r = resolveCircle(nx, nz, 0.34, p.f, this.isOpen);
    p.x = r.x; p.z = r.z;
    // never let a step leave the floor: a bot outside the walls is lost forever
    if (!insideFloor(p.f, p.x, p.z)) { p.x = sx; p.z = sz; }
    // wall sliding: if the push blocks us, step sideways along the wall
    if (Math.hypot(p.x - sx, p.z - sz) < step * 0.35) {
      const ux = -dz / d, uz = dx / d;
      for (const sgn of [1, -1]) {
        const r2 = resolveCircle(sx + ux * step * sgn, sz + uz * step * sgn, 0.34, p.f, this.isOpen);
        if (Math.hypot(r2.x - sx, r2.z - sz) > step * 0.5) { p.x = r2.x; p.z = r2.z; break; }
      }
    }
    p.yaw = Math.atan2(dx, dz);
    p.sprint = speed > 3.6;
    return d < 0.35;
  }

  followPath(p, dt, speed) {
    // stuck watchdog: if a bot barely moves, throw the path away and re-plan
    p._acc = (p._acc || 0) + dt;
    if (p._acc > 1.3) {
      const moved = Math.hypot(p.x - (p._lx ?? p.x), p.z - (p._lz ?? p.z));
      if (moved < 0.35) {
        if (typeof process !== 'undefined' && process.env && process.env.NF_DEBUG) console.log('STUCK', p.name, p.f, p.x.toFixed(1), p.z.toFixed(1), JSON.stringify(p.botPath));
        p.botPath = null; p.botRepath = 0;
      }
      p._lx = p.x; p._lz = p.z; p._acc = 0;
    }
    if (!p.botPath || !p.botPath.length) return true;
    // a path starts with the node we are standing on; drop it so we never target ourselves
    while (p.botPath.length && p.botPath[0].f === p.f &&
      Math.hypot(p.botPath[0].x - p.x, p.botPath[0].z - p.z) < 0.5) p.botPath.shift();
    if (!p.botPath.length) return true;
    // ghosts open any door by walking at it
    if (p.role[0] === 'g') {
      for (const def of doorDefs) {
        if (def.f !== p.f) continue;
        const st = this.doorState.get(def.id);
        if (st && !st.open && Math.hypot(def.x - p.x, def.z - p.z) < 1.9) st.open = true;
      }
    }
    // walk to the stairwell, then change floor
    if (p.botPath[0].f !== p.f) {
      const nextFloor = p.botPath[0].f;
      const st = stairs.find((s) => s.f === p.f && s.to.f === nextFloor);
      if (!st) { p.botPath = null; return false; }
      const cx = (st.x1 + st.x2) / 2, cz = (st.z1 + st.z2) / 2;
      const atStairs = Math.abs(p.x - cx) < 1.7 && Math.abs(p.z - cz) < 1.5;
      if (!atStairs) {
        this.moveBot(p, cx, cz, speed, dt);
        return false;
      }
      if (Date.now() < (p._stairCd || 0)) return false;
      p.f = st.to.f; p.x = st.to.x; p.z = st.to.z;
      p._stairCd = Date.now() + 500;
      while (p.botPath.length && p.botPath[0].f !== p.f) p.botPath.shift();
      if (!p.botPath.length) return true;
    }
    const node = p.botPath[0];
    const done = this.moveBot(p, node.x, node.z, speed, dt);
    if (done) p.botPath.shift();
    return !p.botPath.length;
  }

  pathTo(p, target) {
    const canPass = (doorId) => {
      if (this.doorState.get(doorId)?.open) return true;
      if (p.role[0] === 'g') return true; // ghosts drift through doors
      const def = doorDefs.find((d) => d.id === doorId);
      if (!def || !def.locked) return true;
      return p.held != null && this.items[p.held] && this.items[p.held].id === def.locked;
    };
    return pathfind({ f: p.f, x: p.x, z: p.z }, target, canPass);
  }

  repath(p, target, now) {
    if (p.botRepath > now && p.botPath) return;
    p.botPath = this.pathTo(p, target);
    p.botRepath = now + 900 + Math.random() * 400;
  }

  updateSurvivorBot(p, dt, now) {
    if (p.state !== 'alive') { p.holding = false; return; }
    // AI survivors bank the item for the team; only the basement key is carried until it is used
    if (p.held != null) {
      const carried = this.items[p.held];
      if (carried && (carried.id !== 'basementKey' || this.doorState.get('basement').open)) {
        carried.carriedBy = null;
        carried.found = true;
        p.held = null;
      }
    }
    // run from a ghost you can see
    const threat = this.ghosts.find((g) => {
      if (g.state === 'dead' || g.f !== p.f) return false;
      const d = Math.hypot(g.x - p.x, g.z - p.z);
      // a survivor already caged once plays it safer and runs earlier
      const range = p.captures > 0 ? 10 : 8.5;
      if (d > range) return false;
      return d < 5 || clearLine(p.x, p.z, g.x, g.z, p.f, this.isOpen);
    });
    const threatDist = threat ? Math.hypot(threat.x - p.x, threat.z - p.z) : 1e9;
    // work at the cage is short; do not abandon it for a ghost that is still far
    const caged = this.cageId && this.cageId !== p.id ? this.players.get(this.cageId) : null;
    const nearCage = caged && p.f === -1 && Math.hypot(p.x - cageSpawn.x, p.z - cageSpawn.z) < 2.9;
    const holdRescue = nearCage && threatDist > 4.5;
    // once the gate is nearly open, one survivor stays and finishes it
    const nearGate = p.f === 0 && this.gateProgress > 4 && !this.gateOpen &&
      Math.hypot(p.x - gate.x, p.z - (gate.z - 1.8)) < 3.2;
    if (threat && !nearGate && !holdRescue) {
      p._why = 'flee';
      let far = null, fd = -1;
      for (const n of nodes) {
        if (n.f !== p.f) continue;
        const dg = Math.hypot(n.x - threat.x, n.z - threat.z);
        if (dg < 5) continue;
        const dp = Math.hypot(n.x - p.x, n.z - p.z);
        if (dp > 12) continue;
        if (!clearLine(p.x, p.z, n.x, n.z, p.f, this.isOpen)) continue;
        // never run past the ghost: the escape line must keep clear of it
        if (segPointDist(p.x, p.z, n.x, n.z, threat.x, threat.z) < 3) continue;
        // do not pile onto a spot another survivor is already running to
        const taken = this.survivors.some((o) => o !== p && o.state === 'alive' && o.bot &&
          o.fleeTo && Math.hypot(o.fleeTo.x - n.x, o.fleeTo.z - n.z) < 2.5);
        if (taken) continue;
        const score = dg - dp * 0.5 + Math.random() * 2;
        if (score > fd) { fd = score; far = n; }
      }
      if (far) {
        p.fleeTo = { x: far.x, z: far.z };
        this.repath(p, { f: far.f, x: far.x, z: far.z }, now);
        this.followPath(p, dt, SURV_SPRINT);
      } else if (threat.f === p.f) {
        // no safe spot in sight: back away from the ghost instead of standing still
        const ux = p.x - threat.x, uz = p.z - threat.z;
        const len = Math.hypot(ux, uz) || 1;
        this.moveBot(p, p.x + (ux / len) * 2.5, p.z + (uz / len) * 2.5, SURV_SPRINT, dt);
      }
      return;
    }
    // rescue a caged teammate: the closest free survivor goes, the rest keep searching
    if (caged && this.cageTimer > 6 && this.closestRescuer(caged.id) === p.id) {
      // if the basement is still locked and we have no key, fall through and go find it
      if (p.rescueFor !== caged.id || !p.botPath || !p.botPath.length) {
        const route = this.pathTo(p, { f: -1, x: cageSpawn.x, z: cageSpawn.z + 2 });
        p.botPath = route && route.length ? route : null;
        p.rescueFor = p.botPath ? caged.id : null;
        p.botRepath = now + 1200;
      }
      if (p.botPath) {
        p._why = 'rescue';
        this.followPath(p, dt, this.cageTimer < 20 ? SURV_SPRINT : SURV_SPEED);
        const near = p.f === -1 && Math.hypot(p.x - cageSpawn.x, p.z - cageSpawn.z) < 3.1;
        p.holding = near;
        return;
      }
    }
    p.holding = false;
    // stand on an item and pick it up
    if (p.held == null) {
      const idx = this.items.findIndex((it) => !it.carriedBy && !it.found && it.f === p.f &&
        Math.hypot(it.x - p.x, it.z - p.z) < 2.2);
      if (idx >= 0) { this.pickup(p.id, idx); return; }
    }
    // search the house room by room; an item is only noticed from close up, like a player would
    const basementOpen = this.doorState.get('basement').open;
    const hasKey = p.held != null && this.items[p.held] && this.items[p.held].id === 'basementKey';
    const looseAll = this.items.map((it, i) => ({ it, i })).filter(({ it }) => !it.carriedBy && !it.found);
    const claimed = new Set();
    for (const o of this.survivors) {
      if (o === p || o.state !== 'alive' || !o.bot || o.botGoal == null) continue;
      const g = this.items[o.botGoal];
      if (g && !g.found && !g.carriedBy) claimed.add(o.botGoal);
    }
    let pick = null, pd = 1e9;
    for (const { it, i } of looseAll) {
      if (it.f !== p.f || claimed.has(i)) continue;
      const d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d < 5.5 && d < pd) { pd = d; pick = { it, i }; }
    }
    if (pick) {
      p._why = 'item';
      p.botGoal = pick.i;
      p.explore = null;
      this.repath(p, { f: pick.it.f, x: pick.it.x, z: pick.it.z }, now);
      this.followPath(p, dt, SURV_SPEED);
      return;
    }
    p.botGoal = null;
    const canGo = (f) => f !== -1 || basementOpen || hasKey;
    const floors = [...new Set(looseAll.map(({ it }) => it.f))].filter(canGo);
    if (floors.length && p.searchUntil && now < p.searchUntil) {
      // a short beat to look around the room, like a player opening drawers
      p._why = 'look';
      p.botGoal = null;
      return;
    }
    if (floors.length) {
      if (!p.explore || now > (p.exploreUntil || 0)) {
        const count = new Map(floors.map((f) => [f, looseAll.filter(({ it }) => it.f === f).length]));
        floors.sort((a, b) => count.get(b) - count.get(a));
        const f = floors[0];
        for (let tries = 0; tries < 30; tries++) {
          const n = this.randomNodeOn(f);
          if (!n) break;
          if (f === p.f && Math.hypot(n.x - p.x, n.z - p.z) < 4) continue;
          p.explore = n;
          p.exploreUntil = now + 12000;
          p.botRepath = 0;
          break;
        }
      }
      if (p.explore) {
        p._why = 'search';
        this.repath(p, p.explore, now);
        if (p.botPath) this.followPath(p, dt, SURV_SPEED);
        else { p.explore = null; p.botRepath = 0; }
        if (p.f === p.explore.f && Math.hypot(p.x - p.explore.x, p.z - p.explore.z) < 1.6) {
          p.explore = null;
          p.botRepath = 0;
          p.searchUntil = now + 1200;
        }
        return;
      }
    }
    const allFound = this.items.every((i) => i.found);
    if (allFound && !this.gateOpen) {
      p._why = 'gate';
      this.repath(p, { f: 0, x: gate.x, z: gate.z - 1.9 }, now);
      this.followPath(p, dt, SURV_SPEED);
      p.holding = p.f === 0 && Math.hypot(p.x - gate.x, p.z - (gate.z - 1.8)) < 3;
      return;
    }
    if (this.gateOpen) {
      p._why = 'escape';
      this.repath(p, { f: 0, x: 0, z: 22 }, now);
      this.followPath(p, dt, SURV_SPRINT);
    }
  }

  updateGhostBot(p, dt, now) {
    // a ghost bot checks hiding places it walks past, so hiding is not a free win
    if (p.searchSpot) {
      if (now >= (p.searchUntil || 0)) {
        const sp = hideSpots.find((s) => s.id === p.searchSpot);
        p.searchSpot = null;
        if (sp) this.flushHideSpot(sp, p);
      } else {
        p.botPath = null;
        return;
      }
    }
    if (now < (p.patrolUntil || 0)) {
      // cooling down after a capture: only wander
      if (!p.botPath || !p.botPath.length) {
        const rnd = this.randomNode();
        this.repath(p, rnd, now);
      }
      this.followPath(p, dt, 2.2);
      return;
    }
    if (p.role === 'g2' && now > (p.botRepath || 0) + 5000 && this.survivors.some((s) => s.state === 'alive')) {
      // radar burst
      if (p.abilityCd <= 0) { p.abilityCd = 12; this.revealUntil = now + 3000; }
    }
    let target = null, bd = 1e9;
    for (const s of this.survivors) {
      if (s.state !== 'alive' || s.inHide) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      const seen = clearLine(p.x, p.z, s.x, s.z, p.f, this.isOpen);
      if (s.f === p.f && seen && (d < 7 || (s.sprint && this.revealUntil > now && d < 20))) {
        if (d < bd) { bd = d; target = s; }
      }
    }
    if (target) {
      p.botPath = null;
      p.lastKnown = { f: target.f, x: target.x, z: target.z };
      p.lastSeenAt = now;
      this.moveBot(p, target.x, target.z, bd < 6 ? 3.4 : 2.7, dt);
      // brief lunge, only from close range, so it is a scare and not a free kill
      if (bd < 3.5 && p.role === 'g1' && p.abilityCd <= 0) { p.abilityUntil = now + 900; p.abilityCd = 16; }
      return;
    }
    // lost sight: walk to the last known spot for a moment, then patrol blindly
    if (p.lastKnown && now - (p.lastSeenAt || 0) < 2500) {
      const lk = p.lastKnown;
      const d = Math.hypot(lk.x - p.x, lk.z - p.z) + Math.abs(lk.f - p.f) * 10;
      if (d < 1.6) { p.lastKnown = null; }
      else {
        this.repath(p, lk, now);
        this.followPath(p, dt, this.speedFor(p));
        return;
      }
    }
    if (!p.searchCd || now > p.searchCd) {
      const nearSpot = hideSpots.find((s) => s.f === p.f && Math.hypot(s.x - p.x, s.z - p.z) < 1.8);
      if (nearSpot) {
        p.searchSpot = nearSpot.id;
        p.searchUntil = now + 1200;
        p.searchCd = now + 18000;
        p.botPath = null;
        return;
      }
    }
    if (!p.botPath || !p.botPath.length) {
      // the moment the team has every item, the yard and the gate become the place to be
      const objectFound = this.items.every((i) => i.found);
      this.repath(p, objectFound ? this.gateDefenseNode() : this.randomNode(), now);
    }
    this.followPath(p, dt, 3.0);
  }

  gateDefenseNode() {
    const pool = nodes.filter((n) => n.f === 0 && n.z >= 10 && n.z <= 19 && Math.abs(n.x) <= 6);
    if (!pool.length) return this.randomNode();
    const n = pool[(Math.random() * pool.length) | 0];
    return { f: 0, x: n.x, z: n.z };
  }

  closestRescuer(victimId) {
    // if the basement is still locked, only a survivor holding the basement key can go down
    const locked = !this.doorState.get('basement').open;
    let best = null, bd = 1e9;
    for (const s of this.survivors) {
      if (s.state !== 'alive' || s.id === victimId) continue;
      if (locked) {
        const key = s.held != null && this.items[s.held] && this.items[s.held].id === 'basementKey';
        if (!key) continue;
      }
      const d = Math.hypot(s.x - cageSpawn.x, s.z - cageSpawn.z) + Math.abs(s.f + 1) * 12;
      if (d < bd) { bd = d; best = s.id; }
    }
    return best;
  }

  randomNode() {
    const n = nodes[(Math.random() * nodes.length) | 0];
    return { f: n.f, x: n.x, z: n.z };
  }

  randomNodeOn(f) {
    const pool = nodes.filter((n) => n.f === f);
    if (!pool.length) return null;
    const n = pool[(Math.random() * pool.length) | 0];
    return { f: n.f, x: n.x, z: n.z };
  }

  speedFor(p) {
    if (Date.now() < p.abilityUntil) return 6;
    return p.role === 'g1' ? BANSHEE_SPEED : BUTCHER_SPEED;
  }
}

// ---------------- Room manager ----------------
export class RoomManager {
  constructor() {
    this.rooms = new Map();
  }
  create(broadcast) {
    let code;
    do { code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[(Math.random() * 24) | 0]).join(''); }
    while (this.rooms.has(code));
    const room = new GameRoom(code, broadcast);
    this.rooms.set(code, room);
    return room;
  }
  get(code) { return this.rooms.get((code || '').toUpperCase()); }
  sweep() {
    for (const [code, room] of this.rooms) {
      const wait = room.phase === 'playing' ? REJOIN_WINDOW : 30000;
      if (room.online.length === 0 && Date.now() - (room.emptySince || Date.now()) > wait) {
        clearInterval(room.timer);
        this.rooms.delete(code);
      } else if (room.online.length === 0) {
        room.emptySince = room.emptySince || Date.now();
      } else {
        room.emptySince = null;
      }
    }
  }
}
