import './style.css';
import { Net, uid } from './net.js';
import { LocalNet } from './local.js';
import { World, EYE } from './world.js';
import { Controls } from './controls.js';
import { audio } from './audio.js';
import { ghostFaceDataURL, charPortrait } from './textures.js';
import { CHARACTERS, charById, safeChar } from '../shared/characters.js';
import {
  FLOOR_Y, cageSpawn, gate, hideSpots, itemSpots, stairs, resolveCircle, doors as doorDefs
} from '../shared/map.js';
import {
  ITEMS, ROLE_LABEL, SURV_SPEED, SURV_SPRINT, BANSHEE_SPEED, BUTCHER_SPEED, clamp
} from '../shared/rules.js';

const $ = (id) => document.getElementById(id);
const dom = {
  canvas: $('c3d'), app: $('app'), hud: $('hud'), fear: $('fear'), fearText: $('fearText'),
  jumpscare: $('jumpscare'), ghostFace: $('ghostFace')
};

// Sound setting survives a reload.
const MUTE_KEY = 'nf_muted';
function loadMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}
function saveMuted(on) {
  try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch { }
}

// The chosen character also survives a reload.
const CHAR_KEY = 'nf_char';
function loadChar() {
  try { const id = localStorage.getItem(CHAR_KEY); return id ? safeChar(id, 's1') : 'nyx'; } catch { return 'nyx'; }
}
function saveChar(id) {
  try { localStorage.setItem(CHAR_KEY, id); } catch { }
}

// Sound level also survives a reload.
const VOLUME_KEY = 'nf_volume';
function loadVolume() {
  try {
    const v = parseFloat(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.85;
  } catch { return 0.85; }
}
function saveVolume(v) {
  try { localStorage.setItem(VOLUME_KEY, String(v)); } catch { }
}

// In a packaged app the player picks Solo (bots, no internet) or Online (real players).
const APP = typeof __NF_APP__ !== 'undefined' && __NF_APP__;
const MODE_KEY = 'nf_mode';
function loadMode() {
  try { return localStorage.getItem(MODE_KEY) === 'online' ? 'online' : 'solo'; } catch { return 'solo'; }
}
function saveMode(m) {
  try { localStorage.setItem(MODE_KEY, m); } catch { }
}
