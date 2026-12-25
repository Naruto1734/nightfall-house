// Shared gameplay constants (client + server).
export const MAX_PLAYERS = 5;
export const SURVIVORS = 3;
export const GHOSTS = 2;
export const MATCH_SECONDS = 8 * 60;
export const CAGE_SECONDS = 45;
export const TICK_HZ = 20;          // input / simulation
export const SNAPSHOT_HZ = 15;      // network state sync
export const SURV_SPEED = 2.9;
export const SURV_SPRINT = 4.5;
export const BANSHEE_SPEED = 3.5;
export const BUTCHER_SPEED = 3.15;
export const CAPTURE_RANGE = 1.45;
export const INTERACT_RANGE = 2.4;
export const GATE_UNLOCK_SECONDS = 8;
export const DOOR_UNLOCK_SECONDS = 1.6;
export const ITEMS = [
  { id: 'basementKey', label: 'Basement Key', icon: '\u{1F5DD}' },
  { id: 'mainFuse', label: 'Main Fuse', icon: '\u26A1' },
  { id: 'crowbar', label: 'Crowbar', icon: '\u{1F527}' },
  { id: 'boltCutters', label: 'Bolt Cutters', icon: '\u2702' },
  { id: 'gateKey', label: 'Front Gate Key', icon: '\u{1F511}' }
];
export const ROLES = ['s1', 's2', 's3', 'g1', 'g2'];
export const ROLE_LABEL = {
  s1: 'Survivor 1', s2: 'Survivor 2', s3: 'Survivor 3',
  g1: 'The Banshee', g2: 'The Butcher'
};
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
export const roomCode = () => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (let i = 0; i < 4; i++) s += A[(Math.random() * A.length) | 0];
  return s;
};
