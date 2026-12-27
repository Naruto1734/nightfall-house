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

// In a packaged app the player picks Single Player (bots, offline) or Online (real players).
const APP = typeof __NF_APP__ !== 'undefined' && __NF_APP__;
const MODE_KEY = 'nf_mode';
function loadMode() {
  try { return localStorage.getItem(MODE_KEY) === 'online' ? 'online' : 'solo'; } catch { return 'solo'; }
}
function saveMode(m) {
  try { localStorage.setItem(MODE_KEY, m); } catch { }
}

// The room we were in, so a reload or a lost socket can bring us back.
const ROOM_KEY = 'nf_room';
function readRoom() {
  try { return JSON.parse(localStorage.getItem(ROOM_KEY) || 'null'); } catch { return null; }
}
function saveRoom() {
  if (solo) return; // a solo game cannot be rejoined after a reload
  try { localStorage.setItem(ROOM_KEY, JSON.stringify({ code: S.code, id: S.meId, token: S.token, at: Date.now() })); } catch { }
}
function clearRoom() {
  try { localStorage.removeItem(ROOM_KEY); } catch { }
}
const lastRoom = readRoom();

const S = {
  screen: 'menu', phase: 'lobby', quality: 'low', name: '', role: 's1',
  meId: lastRoom?.id || uid(), token: lastRoom?.token || uid(), attached: false,
  code: null, host: false, lobby: [],
  world: null, controls: null,
  local: { f: 0, x: -3, z: 8.6, yaw: 0, pitch: 0 },
  spawned: false, meState: 'lobby', held: -1,
  items: [], doorsOpen: new Set(), gateP: 0, gateOpen: false, timeLeft: 480,
  ents: new Map(), mins: 0,
  flash: true, hide: null, holdAction: false, phaseUntil: 0,
  cage: null, rescueP: 0, shake: 0,
  stepAcc: 0, hbAt: 0, vibAt: 0, whisperAt: 0, lastInput: 0, lastT: performance.now(),
  action: null, abilityCd: [0, 0], muted: loadMuted(), volume: loadVolume(),
  spectId: null, spectName: '', char: loadChar(), autoStart: false
};

audio.setMuted(S.muted);
audio.setVolume(S.volume);

// ---------------------------------------------------------------- networking
const SERVER = typeof __NF_SERVER__ !== 'undefined' ? __NF_SERVER__ : '';
// Online play needs an address: the baked server in an app, or the page's own host.
const canOnline = !APP || !!SERVER;
// The app starts in Single Player. The web page starts online, but keeps a chosen mode.
let solo = APP ? loadMode() !== 'online' : loadMode() === 'solo';
if (solo && !canOnline) solo = false;
let retryMs = 1000;

const netHandlers = {
  onOpen() { retryMs = 1000; tryRejoin(); },
  onClose() {
    S.attached = false;
    if (solo) return;
    if (S.screen === 'game') showToast('Connection lost. Reconnecting...');
    setTimeout(() => net.connect(), retryMs);
    retryMs = Math.min(retryMs * 2, 8000);
  },
  onMessage: handleMessage
};
function makeNet() {
  const n = solo ? new LocalNet(netHandlers) : new Net(netHandlers);
  n.connect();
  return n;
}
let net = makeNet();

// Switch between Single Player and Online. The old game room is dropped first.
function setMode(m) {
  if (!canOnline) return;
  if ((m === 'solo') === solo) return;
  try { net.send({ type: 'leave' }); } catch { }
  clearRoom();
  solo = m === 'solo';
  saveMode(solo ? 'solo' : 'online');
  S.attached = false; S.code = null; S.lobby = []; S.phase = 'lobby'; S.host = false;
  retryMs = 1000;
  net = makeNet();
  showMenu();
}

// Go back to our old seat after a reload or a lost socket.
function tryRejoin() {
  if (solo || S.attached) return;
  const rec = readRoom();
  if (!rec || !rec.code || !rec.id || !rec.token) return;
  S.meId = rec.id;
  S.token = rec.token;
  net.send({ type: 'join', code: rec.code, id: rec.id, token: rec.token, rejoin: true });
}

function handleMessage(msg) {
  switch (msg.type) {
    case 'joined':
      S.meId = msg.id; S.code = msg.code; S.host = !!msg.host;
      S.lobby = msg.players || [];
      S.attached = true;
      saveRoom();
      // Single player starts at once, so one tap from the menu gives a match.
      if (solo && S.autoStart) { S.autoStart = false; net.send({ type: 'start' }); break; }
      audio.init();
      if (msg.rejoin && msg.phase === 'playing') {
        // Keep the screen as it is and snap to the seat on the next state message.
        S.spawned = false;
        S.hide = null;
        dom.app.classList.add('hidden');
        showToast('Back in the match.');
        break;
      }
      renderLobby();
      break;
    case 'lobby':
      S.host = msg.host === S.meId;
      S.lobby = msg.players || [];
      S.phase = msg.phase;
      if (msg.phase === 'lobby' && S.screen === 'game') leaveToLobbyUI();
      if (msg.phase === 'lobby' && (S.screen === 'lobby' || S.screen === 'end')) renderLobby();
      break;
    case 'state':
      applyState(msg);
      break;
    case 'event':
      handleEvent(msg);
      break;
    case 'gameOver':
      showEnd(msg.winner, msg.text);
      break;
    case 'error':
      // A failed auto-rejoin is quiet: drop the saved room and show the menu.
      if (msg.rejoin) { clearRoom(); break; }
      showToast(msg.text);
      break;
  }
}

// ---------------------------------------------------------------- menus
function menuRoot() { return dom.app; }

function showMenu() {
  S.screen = 'menu';
  dom.app.classList.remove('hidden');
  dom.hud.classList.remove('on');
  menuRoot().innerHTML = `
    <div class="menu">
      <h1>NIGHTFALL</h1>
      <div class="sub">HOUSE OF FIVE</div>
      ${canOnline ? `<div class="card">
        <h2>Mode</h2>
        <div class="seg" id="modeSeg">
          <button data-m="solo" class="${solo ? 'on' : ''}">Single Player</button>
          <button data-m="online" class="${solo ? '' : 'on'}">Online · with Friends</button>
        </div>
        <div class="muted" style="margin-top:8px">${solo ? 'Single player. Bots fill the other 4 seats. Plays offline in the app.' : 'Play with friends. Make a room code, or join one. Needs internet.'}</div>
      </div>` : ''}
      <div class="card">
        <h2>Player</h2>
        <input type="text" id="pname" maxlength="14" placeholder="Your name" value="${S.name || ''}" />
        <div class="row">
          <button class="act primary" id="createBtn">${solo ? 'Start Game' : 'Create Room'}</button>
          ${solo ? '' : '<button class="act" id="joinOpen">Join Room</button>'}
        </div>
      </div>
      ${solo ? '' : `<div id="joinBox" class="card" style="display:none">
        <h2>4-Letter Room Code</h2>
        <input type="text" id="code" class="code" maxlength="4" placeholder="ABCD" autocomplete="off" />
        <div class="row"><button class="act primary" id="joinBtn">Enter House</button></div>
      </div>`}
      <div class="card">
        <h2>Your Character</h2>
        <div class="chars" id="charGrid"></div>
        <div class="muted" id="charName" style="margin-top:8px"></div>
      </div>
      <div class="card">
        <h2>Role</h2>
        <div class="roles" id="menuRoles"></div>
      </div>
      <div class="card">
        <h2>Graphics</h2>
        <div class="seg" id="qualitySeg">
          <button data-q="low" class="${S.quality === 'low' ? 'on' : ''}">Ultra Low · iPhone 6</button>
          <button data-q="med" class="${S.quality === 'med' ? 'on' : ''}">Medium</button>
        </div>
        <div class="muted" style="margin-top:8px">3 Survivors vs 2 Ghosts. Empty slots become bots.<br>8 minutes. 5 items. One gate.</div>
      </div>
      <div class="card">
        <h2>Sound</h2>
        <input type="range" id="vol" min="0" max="100" step="5" value="${Math.round(S.volume * 100)}" aria-label="Volume" />
        <div class="muted" style="margin-top:6px">Volume. The speaker button in a match mutes all sound.</div>
      </div>
    </div>`;

  paintChars(menuRoot());
  const modeSeg = menuRoot().querySelector('#modeSeg');
  if (modeSeg) modeSeg.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => {
    audio.init();
    setMode(b.dataset.m);
  });
  const roleNames = { s1: 'Survivor 1', s2: 'Survivor 2', s3: 'Survivor 3', g1: 'Ghost · Banshee', g2: 'Ghost · Butcher' };
  menuRoot().querySelector('#menuRoles').innerHTML = Object.entries(roleNames).map(([k, l]) =>
    `<button data-role="${k}" class="${k[0] === 'g' ? 'g' : ''} ${S.role === k ? 'sel' : ''}">${l}</button>`).join('');
  menuRoot().querySelectorAll('[data-role]').forEach((b) => b.onclick = () => {
    audio.init();
    S.role = b.dataset.role;
    menuRoot().querySelectorAll('[data-role]').forEach((x) => x.classList.toggle('sel', x.dataset.role === S.role));
  });
  menuRoot().querySelectorAll('#qualitySeg button').forEach((b) => b.onclick = () => {
    S.quality = b.dataset.q;
    menuRoot().querySelectorAll('#qualitySeg button').forEach((x) => x.classList.toggle('on', x === b));
  });
  const volEl = menuRoot().querySelector('#vol');
  if (volEl) volEl.oninput = () => {
    S.volume = (+volEl.value) / 100;
    audio.init();
    audio.setVolume(S.volume);
    saveVolume(S.volume);
  };
  const readName = () => {
    const v = menuRoot().querySelector('#pname').value.trim();
    S.name = (v || 'Player').slice(0, 14);
    return S.name;
  };
  menuRoot().querySelector('#createBtn').onclick = () => {
    audio.init();
    S.autoStart = solo;
    net.send({ type: 'create', id: S.meId, name: readName(), role: S.role, token: S.token, char: S.char });
  };
  const joinOpen = menuRoot().querySelector('#joinOpen');
  if (joinOpen) joinOpen.onclick = () => {
    audio.init();
    menuRoot().querySelector('#joinBox').style.display = 'block';
    menuRoot().querySelector('#code').focus();
  };
  const joinBtn = menuRoot().querySelector('#joinBtn');
  if (joinBtn) joinBtn.onclick = () => {
    const code = menuRoot().querySelector('#code').value.trim().toUpperCase();
    if (code.length !== 4) return showToast('Enter a 4-letter code.');
    net.send({ type: 'join', code, id: S.meId, name: readName(), role: S.role, token: S.token, char: S.char });
  };
}

function renderLobby() {
  S.screen = 'lobby';
  dom.app.classList.remove('hidden');
  dom.hud.classList.remove('on');
  const mine = S.lobby.find((p) => p.id === S.meId);
  if (mine) S.role = mine.role;
  const roleTaken = (k) => S.lobby.some((p) => p.role === k && p.id !== S.meId);
  const roleNames = { s1: 'Survivor 1', s2: 'Survivor 2', s3: 'Survivor 3', g1: 'Ghost · Banshee', g2: 'Ghost · Butcher' };
  const isGhost = S.role[0] === 'g';
  menuRoot().innerHTML = `
    <div class="menu">
      <h1>NIGHTFALL</h1>
      <div class="sub">LOBBY</div>
      ${solo ? '' : `<div class="card">
        <h2>Room Code</h2>
        <div class="code-big">${S.code || '----'}</div>
        <div class="muted" style="text-align:center">Tell your friends this code.</div>
      </div>`}
      <div class="card">
        <h2>Players ${S.lobby.length}/5</h2>
        <div class="plist">${S.lobby.map((p) => `<div><span>${p.bot ? 'AI ' : ''}${escapeHtml(p.name)}</span><span class="tag">${ROLE_LABEL[p.role] || p.role}</span></div>`).join('') || '<div><span>Waiting…</span></div>'}</div>
      </div>
      <div class="card">
        <h2>Your Character</h2>
        <div class="chars" id="charGrid"></div>
        <div class="muted" id="charName" style="margin-top:8px"></div>
      </div>
      <div class="card">
        <h2>Your Role</h2>
        <div class="roles" id="lobbyRoles">${Object.entries(roleNames).map(([k, l]) =>
          `<button data-role="${k}" class="${k[0] === 'g' ? 'g' : ''} ${S.role === k ? 'sel' : ''} ${k !== S.role && roleTaken(k) ? 'taken' : ''}">${l}</button>`).join('')}</div>
      </div>
      <div class="card">
        <h2>Graphics</h2>
        <div class="seg" id="qualitySeg">
          <button data-q="low" class="${S.quality === 'low' ? 'on' : ''}">Ultra Low</button>
          <button data-q="med" class="${S.quality === 'med' ? 'on' : ''}">Medium</button>
        </div>
      </div>
      <div class="row">
        ${S.host ? `<button class="act primary" id="startBtn">Start Match</button>` : `<button class="act" disabled>Waiting for host…</button>`}
      </div>
      <span class="linkish" id="leaveBtn">Leave</span>
      <div class="muted" style="margin-top:10px;text-align:center">${isGhost ? 'Ghost: hunt all 3 survivors.' : 'Survivor: find 5 items, open the gate, run.'}${solo ? '<br>Single player game. Bots fill the other seats.' : ''}</div>
    </div>`;

  paintChars(menuRoot());
  menuRoot().querySelectorAll('#lobbyRoles [data-role]').forEach((b) => b.onclick = () => {
    audio.init();
    net.send({ type: 'role', role: b.dataset.role });
  });
  menuRoot().querySelectorAll('#qualitySeg button').forEach((b) => b.onclick = () => {
    S.quality = b.dataset.q;
    menuRoot().querySelectorAll('#qualitySeg button').forEach((x) => x.classList.toggle('on', x === b));
  });
  const startBtn = menuRoot().querySelector('#startBtn');
  if (startBtn) startBtn.onclick = () => { audio.init(); net.send({ type: 'start' }); };
  menuRoot().querySelector('#leaveBtn').onclick = () => leaveRoom();
}

// Ten characters, 5 girls and 5 boys, each with its own drawn look.
function paintChars(root) {
  const grid = root.querySelector('#charGrid');
  if (!grid) return;
  grid.innerHTML = CHARACTERS.map((c) =>
    `<button data-char="${c.id}" class="${c.girl ? 'girl' : 'boy'} ${S.char === c.id ? 'sel' : ''}" title="${c.name}"><img alt="${c.name}" src="${charPortrait(c.id)}" /><span>${c.name}</span></button>`).join('');
  const label = root.querySelector('#charName');
  const me = charById(S.char);
  if (label) label.textContent = `${me.name} · ${me.girl ? 'girl' : 'boy'}`;
  grid.querySelectorAll('[data-char]').forEach((b) => b.onclick = () => {
    audio.init();
    S.char = b.dataset.char;
    saveChar(S.char);
    paintChars(root);
    if (S.screen === 'lobby') net.send({ type: 'char', char: S.char });
  });
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function showEnd(winner, text) {
  S.screen = 'end';
  dom.hud.classList.remove('on');
  dom.app.classList.remove('hidden');
  const win = winner === 'survivors';
  menuRoot().innerHTML = `
    <div class="menu">
      <div class="endTitle" style="color:${win ? '#9fe0a0' : '#ff6b5f'}">${win ? 'ESCAPED' : 'THE HOUSE WINS'}</div>
      <div class="card"><div class="muted" style="text-align:center">${escapeHtml(text || '')}</div></div>
      <div class="row">
        ${S.host || S.phase === 'over' ? '<button class="act primary" id="againBtn">Back to Lobby</button>' : ''}
        <button class="act" id="quitBtn">Leave</button>
      </div>
    </div>`;
  const again = menuRoot().querySelector('#againBtn');
  if (again) again.onclick = () => net.send({ type: 'reset' });
  menuRoot().querySelector('#quitBtn').onclick = () => leaveRoom();
}

// Leave gives up the seat. Without a clear, a reload would rejoin the old room.
function leaveRoom() {
  try { net.send({ type: 'leave' }); } catch { }
  clearRoom();
  setTimeout(() => location.reload(), 80);
}

function leaveToLobbyUI() {
  S.screen = 'lobby';
  dom.hud.classList.remove('on');
  dom.app.classList.remove('hidden');
  S.ents.clear();
  S.hide = null;
  S.spawned = false;
  S.held = -1;
  S.gateP = 0;
  S.gateOpen = false;
  S.cage = null;
  S.meState = 'lobby';
  S.spectId = null;
  S.spectName = '';
  S.holdAction = false;
  audio.setGhostPresence(0);
  if (S.world) {
    for (const id of [...S.world.entities.keys()]) S.world.removeEntity(id);
  }
  renderLobby();
}

function showToast(text) {
  const t = $('toast');
  if (!t) return;
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove('on'), 2600);
}

// ---------------------------------------------------------------- game bootstrap
function enterGame() {
  if (S.screen === 'game') return;
  S.screen = 'game';
  dom.app.classList.add('hidden');
  dom.hud.classList.add('on');
  if (!S.world) {
    S.world = new World(dom.canvas, S.quality);
    buildHud();
    S.controls = new Controls({ stick: $('stick'), stickBase: $('stickBase'), stickKnob: $('stickKnob'), canvas: dom.canvas });
  }
  if (S.controls && S.keys) S.controls.buttons = S.keys;
  S.spawned = false;
  S.hide = null;
  S.phaseUntil = 0;
  S.meState = 'alive';
  if (!S.ghostFace) dom.ghostFace.style.backgroundImage = `url(${ghostFaceDataURL()})`;
  S.ghostFace = true;
  requestAnimationFrame(loop);
}

function isGhostRole() { return S.role && S.role[0] === 'g'; }

function buildHud() {
  const survivor = !isGhostRole();
  $('hud').innerHTML = `
    <div class="top">
      <div class="chip timer" id="timer">8:00</div>
      <div class="items" id="pips"></div>
      <div class="chip" id="roleChip">${ROLE_LABEL[S.role] || 'Player'}</div>
      <button class="chip mute" id="btnMute" aria-label="Sound"></button>
    </div>
    <div class="obj" id="objText"></div>
    <div id="gateBar"><i id="gateFill"></i></div>
    <div id="stick"><div id="stickBase"><div id="stickKnob"></div></div></div>
    <div class="actions">
      ${survivor ? `
      <button class="btn" id="btnDrop"><span class="ico">&#128465;</span><span class="lbl">DROP</span></button>
      <button class="btn flashon" id="btnFlash"><span class="ico">&#128294;</span><span class="lbl">LIGHT</span></button>
      <div></div>
      <button class="btn big disabled" id="btnInteract"><span class="ico">&#9995;</span><span class="lbl" id="interactLbl">MOVE</span></button>
      ` : `
      <button class="btn" id="btnDrop" style="visibility:hidden"></button>
      <button class="btn off" id="btnA2"><span class="ico">&#128065;</span><span class="lbl">SCARE</span></button>
      <div></div>
      <button class="btn big off" id="btnA1"><span class="ico">&#128165;</span><span class="lbl">PHASE</span></button>
      `}
    </div>`;

  const pips = $('pips');
  pips.innerHTML = ITEMS.map((it) => `<div class="pip" title="${it.label}"><span class="t">${it.icon}</span></div>`).join('');
  $('objText').textContent = survivor
    ? 'Find 5 items · unlock the gate · escape'
    : (S.role === 'g1' ? 'Banshee: fast & silent · 1 Phase · 2 Scare' : 'Butcher: smash doors · 1 Smash · 2 Radar');

  const flashBtn = $('btnFlash');
  if (flashBtn) flashBtn.onclick = () => {
    audio.init();
    S.flash = !S.flash;
    flashBtn.classList.toggle('flashon', S.flash);
    flashBtn.classList.toggle('off', !S.flash);
    audio.blip(S.flash ? 700 : 320, 0.06);
  };
  const dropBtn = $('btnDrop');
  if (dropBtn) dropBtn.onclick = () => net.send({ type: 'drop' });

  const muteBtn = $('btnMute');
  if (muteBtn) {
    const rePaintMute = () => {
      muteBtn.textContent = S.muted ? '\u{1F507}' : '\u{1F50A}';
      muteBtn.classList.toggle('off', S.muted);
      muteBtn.setAttribute('aria-pressed', S.muted ? 'true' : 'false');
    };
    rePaintMute();
    muteBtn.onclick = () => {
      audio.init();
      S.muted = !S.muted;
      audio.setMuted(S.muted);
      saveMuted(S.muted);
      rePaintMute();
      if (!S.muted) audio.blip(760, 0.06);
    };
  }

  const a1 = $('btnA1'), a2 = $('btnA2');
  if (a1) a1.onclick = () => {
    audio.init();
    if (performance.now() < S.abilityCd[0]) return;
    S.abilityCd[0] = performance.now() + 9000;
    if (S.role === 'g1') {
      S.phaseUntil = performance.now() + 2500;
      audio.blip(180, 0.4, 'sawtooth');
    } else {
      const d = nearestClosedDoor(3.2);
      if (d) net.send({ type: 'door', id: d.id });
      else showToast('No closed door nearby.');
    }
    a1.classList.add('off');
    net.send({ type: 'ability', which: 1 });
  };
  if (a2) a2.onclick = () => {
    audio.init();
    if (performance.now() < S.abilityCd[1]) return;
    S.abilityCd[1] = performance.now() + 12000;
    a2.classList.add('off');
    net.send({ type: 'ability', which: 2 });
  };

  // Ghosts have no interact button, so this block must not assume it exists.
  const ib = $('btnInteract');
  if (ib) {
    const press = (e) => {
      e.preventDefault();
      audio.init();
      const act = S.action;
      if (!act) return;
      if (act.type === 'gate' || act.type === 'rescue' || act.type === 'search') {
        S.holdAction = true;
        ib.classList.add('hold', 'on');
        return;
      }
      doAction(act);
    };
    const release = () => {
      S.holdAction = false;
      ib.classList.remove('hold');
    };
    ib.addEventListener('touchstart', press, { passive: false });
    ib.addEventListener('touchend', release);
    ib.addEventListener('touchcancel', release);
    ib.addEventListener('mousedown', press);
    ib.addEventListener('mouseup', release);
    ib.addEventListener('mouseleave', release);
  }

  // Desktop keys F / E / Q / 1 / 2 drive the same buttons.
  S.keys = {
    flashlight: () => flashBtn && flashBtn.click(),
    drop: () => net.send({ type: 'drop' }),
    a1: () => a1 && a1.click(),
    a2: () => a2 && a2.click(),
    interact: (on) => {
      const act = S.action;
      if (on === false) { S.holdAction = false; if (ib) ib.classList.remove('hold', 'on'); return; }
      if (!act) return;
      if (act.type === 'gate' || act.type === 'rescue' || act.type === 'search') {
        S.holdAction = true;
        if (ib) ib.classList.add('hold', 'on');
        return;
      }
      doAction(act);
    }
  };
  if (S.controls) S.controls.buttons = S.keys;
}

function nearestClosedDoor(range) {
  let best = null, bd = range;
  for (const d of doorDefs) {
    if (d.f !== S.local.f || S.doorsOpen.has(d.id)) continue;
    const dist = Math.hypot(d.x - S.local.x, d.z - S.local.z);
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}

// ---------------------------------------------------------------- state sync
function applyState(msg) {
  // A lobby snapshot must not place the camera: it holds the old spawn yaw.
  // A new match starts everything over, so the start snapshot places the camera.
  const prevPhase = S.phase;
  S.phase = msg.phase;
  if (msg.phase === 'playing' && prevPhase !== 'playing') { S.spawned = false; S.hide = null; }
  S.timeLeft = msg.timeLeft;
  S.gateP = msg.gate[0];
  S.gateOpen = !!msg.gate[1];
  S.doorsOpen = new Set(msg.doors);
  S.items = msg.items;
  // my own cage timer, even when several survivors are locked up at once
  const myCage = (msg.cages || []).find(([id]) => id === S.meId);
  S.cage = myCage || msg.cage;
  S.rescueP = msg.rescue;
  if (msg.phase === 'playing' && S.screen !== 'game') enterGame();
  if (!S.world) return;

  S.world.setDoors(msg.doors);
  S.world.setGate(S.gateP, S.gateOpen);
  S.world.syncItems(msg.items);

  const seen = new Set();
  for (const e of msg.ents) {
    const [id, role, name, bot, f, x, z, yaw, state, sprint, captures, reveal, held, ability, hide, char] = e;
    seen.add(id);
    let ent = S.ents.get(id);
    if (!ent) {
      ent = { id, role, name, bot, f, x, z, yaw, state, rx: x, rz: z, ryaw: yaw, init: false };
      S.ents.set(id, ent);
    }
    ent.tx = x; ent.tz = z; ent.tyaw = yaw; ent.tf = f; ent.state = state;
    ent.held = held; ent.reveal = reveal; ent.ability = ability; ent.sprint = !!sprint; ent.hide = !!hide;
    if (id === S.meId) {
      const prev = S.meState;
      S.meState = state;
      S.held = held;
      const snapped = (state === 'caged' && prev !== 'caged') || (state === 'alive' && prev === 'caged');
      if (snapped) {
        Object.assign(S.local, { f, x, z });
        S.hide = null;
        S.spawned = true;
      }
      if (!S.spawned && msg.phase === 'playing') {
        Object.assign(S.local, { f, x, z });
        S.local.yaw = yaw;
        if (S.controls) S.controls.resetLook(yaw);
        S.spawned = true;
      }
    }
    if (id !== S.meId && S.world) {
      S.world.ensureEntity(id, role, char);
      if (!ent.init) S.world.placeEntity(id, x, FLOOR_Y[f], z, yaw, state, reveal, held, sprint, hide);
      ent.init = true;
    }
  }
  for (const [id, ent] of S.ents) {
    if (seen.has(id)) continue;
    S.ents.delete(id);
    if (id !== S.meId && S.world) S.world.removeEntity(id);
  }
}

function handleEvent(e) {
  switch (e.kind) {
    case 'toast': showToast(e.text); break;
    case 'matchStart':
      showToast(e.text || 'The match started.');
      if (S.screen === 'game') enterGame();
      break;
    case 'capture':
      if (e.who === S.meId) {
        jumpscare();
        showToast(e.dead ? 'You were destroyed.' : 'Caught! You are in the basement cage.');
      } else if (e.by === S.meId) {
        audio.scream();
        S.shake = 0.9;
        showToast(e.dead ? `${e.name} is gone for good.` : `${e.name} is caged.`);
      } else if (Math.hypot((S.ents.get(e.who)?.tx ?? 0) - S.local.x, (S.ents.get(e.who)?.tz ?? 0) - S.local.z) < 16) {
        audio.scream();
        S.shake = 0.5;
      }
      break;
    case 'scare': {
      const near = e.f === S.local.f;
      if (near) {
        S.world && S.world.lightsOut(4);
        S.shake = 0.75;
        audio.slam();
        setTimeout(() => audio.shatter(), 500);
        vibrate(120);
        showToast('Something moved in the dark.');
      }
      break;
    }
    case 'sfx':
      playSfx(e.sfx, e.f, e.x, e.z);
      break;
    case 'escaped':
      showToast(`${e.name || 'A survivor'} escaped through the gate.`);
      audio.blip(900, 0.5, 'triangle');
      break;
    case 'rescued':
      if (e.who === S.meId) showToast('A teammate pulled you out of the cage.');
      break;
    case 'found':
      if (e.who === S.meId) {
        S.hide = null;
        S.shake = 1.1;
        vibrate(140);
        audio.scream();
        showToast('You were found! Run.');
      } else if (e.by === S.meId) {
        S.shake = 0.4;
        showToast('You found someone hiding.');
      }
      break;
    case 'ability':
      if (e.who === S.meId && e.which === 1 && S.role === 'g1') S.shake = 0.25;
      break;
  }
}

function playSfx(name, f, x, z) {
  if (!audio.ctx) return;
  if (f !== undefined && S.world) {
    const d = Math.hypot((x ?? 0) - S.local.x, (z ?? 0) - S.local.z) + (f !== S.local.f ? 8 : 0);
    if (d > 22) return;
  }
  switch (name) {
    case 'pickup': audio.pickup(); break;
    case 'door': audio.door(true); break;
    case 'slam': audio.slam(); break;
    case 'phase': audio.blip(120, 0.5, 'sawtooth'); break;
    case 'radar': audio.blip(1500, 0.3, 'sine'); break;
    case 'shatter': audio.shatter(); break;
    case 'gateOpen': audio.door(false); setTimeout(() => audio.door(true), 700); break;
    case 'rescue': audio.pickup(); break;
  }
}

// ---------------------------------------------------------------- loop
function loop(now) {
  if (S.screen !== 'game' || !S.world) { S.lastT = now; return; }
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (now - S.lastT) / 1000));
  S.lastT = now;

  S.controls.update();
  updateLocal(dt);
  updateInteract();
  updateEnts(dt);
  updateHud(now);
  updateFear(dt, now);
  S.world.update(dt);
  updateCamera(dt);
  S.world.render();

  // Until the match snapshot has placed us, a move message would carry the
  // old menu position and pull the player away from the spawn.
  if (S.spawned && now - S.lastInput > 50) {
    S.lastInput = now;
    net.send({
      type: 'input', f: S.local.f, x: +S.local.x.toFixed(2), z: +S.local.z.toFixed(2),
      yaw: +S.local.yaw.toFixed(3), sprint: S.controls.move.sprint,
      hold: S.holdAction, moving: S.controls.move.active
    });
  }
}

function frozen() {
  if (S.phase !== 'playing') return true;
  return S.meState === 'caged' || S.meState === 'dead' || S.meState === 'escaped';
}

function updateLocal(dt) {
  const c = S.controls;
  S.local.yaw = c.look.yaw;
  S.local.pitch = c.look.pitch;
  if (frozen() || S.hide) return;

  let mx = c.move.x, my = c.move.y;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const sin = Math.sin(S.local.yaw), cos = Math.cos(S.local.yaw);
  let dx = cos * mx - sin * my;
  let dz = -sin * mx - cos * my;
  const moving = Math.hypot(dx, dz) > 0.05;
  let speed = 0;
  if (isGhostRole()) {
    speed = S.role === 'g1' ? BANSHEE_SPEED : BUTCHER_SPEED;
    if (performance.now() < S.phaseUntil) speed *= 1.7;
  } else {
    speed = c.move.sprint ? SURV_SPRINT : SURV_SPEED;
  }
  if (!moving) speed = 0;

  if (speed > 0) {
    const nx = S.local.x + dx * speed * dt;
    const nz = S.local.z + dz * speed * dt;
    const phasing = isGhostRole() && performance.now() < S.phaseUntil;
    if (phasing) { S.local.x = nx; S.local.z = nz; }
    else {
      const r = resolveCircle(nx, nz, 0.34, S.local.f, (id) => S.doorsOpen.has(id));
      S.local.x = r.x; S.local.z = r.z;
    }
    S.stepAcc += speed * dt;
    if (S.stepAcc > (c.move.sprint ? 1.7 : 2.1)) {
      S.stepAcc = 0;
      if (isGhostRole()) { if (S.role === 'g2') audio.footstep(false); }
      else audio.footstep(c.move.sprint);
    }
  }
}

function updateEnts(dt) {
  const k = Math.min(1, dt * 11);
  for (const ent of S.ents.values()) {
    if (ent.id === S.meId) continue;
    if (ent.tx === undefined) continue;
    if (!ent.init) {
      ent.rx = ent.tx; ent.rz = ent.tz; ent.ryaw = ent.tyaw;
    }
    const dd = Math.hypot(ent.tx - ent.rx, ent.tz - ent.rz);
    if (dd > 6 || ent.f !== ent.tf) { ent.rx = ent.tx; ent.rz = ent.tz; ent.f = ent.tf; }
    else {
      ent.rx += (ent.tx - ent.rx) * k;
      ent.rz += (ent.tz - ent.rz) * k;
    }
    let dy = ent.tyaw - ent.ryaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    ent.ryaw += dy * k;
    S.world.placeEntity(ent.id, ent.rx, FLOOR_Y[ent.tf ?? ent.f] ?? 0, ent.rz, ent.ryaw, ent.state, ent.reveal, ent.held ?? -1, ent.sprint, ent.hide);
  }
}

// A player who is out follows a living teammate.
function spectateTarget() {
  const alive = [...S.ents.values()].filter((e) => e.id !== S.meId && e.role[0] === 's' && e.state === 'alive');
  if (!alive.length) return null;
  let e = S.ents.get(S.spectId);
  if (!e || !alive.includes(e)) {
    e = alive[0];
    S.spectId = e.id;
    S.spectName = e.name;
    showToast(`You are out. Watching ${e.name}.`);
  }
  return { x: e.rx ?? e.tx ?? 0, z: e.rz ?? e.tz ?? 0, f: e.f ?? e.tf ?? 0 };
}

function updateCamera(dt) {
  const eye = isGhostRole() ? 1.72 : EYE;
  const out = S.meState === 'dead' || S.meState === 'escaped';
  let bob = 0;
  if (!frozen() && !S.hide && S.controls.move.active) {
    bob = Math.sin(S.stepAcc * 3.4) * 0.025;
  }
  let x = S.local.x, z = S.local.z, f = S.local.f;
  if (out) {
    const t = spectateTarget();
    if (t) { x = t.x; z = t.z; f = t.f; }
  }
  let y = FLOOR_Y[f] + eye + bob;
  if (S.hide) {
    y = FLOOR_Y[S.hide.f] + 0.65;
    x = S.hide.x; z = S.hide.z;
  }
  S.shake = Math.max(0, S.shake - dt * 1.6);
  const sh = S.shake * 0.09;
  S.world.camera.position.set(x + (Math.random() - 0.5) * sh, y + (Math.random() - 0.5) * sh, z + (Math.random() - 0.5) * sh);
  S.world.camera.rotation.set(S.local.pitch, S.local.yaw, S.shake * 0.12, 'YXZ');
  const showFlash = !isGhostRole() && S.flash && S.meState === 'alive';
  S.world.setFlashlight(showFlash, S.local.yaw, S.local.pitch, S.world.camera.position);
}

// ---------------------------------------------------------------- interaction
function updateInteract() {
  const p = S.local;
  let act = null;
  const ally = [...S.ents.values()].find((e) => e.id !== S.meId && e.role[0] === 's' && e.state === 'caged');

  if (S.hide) {
    act = { type: 'unhide', label: 'LEAVE' };
  } else if (isGhostRole()) {
    const spot = hideSpots.find((hs) => hs.f === p.f && Math.hypot(hs.x - p.x, hs.z - p.z) < 2.2);
    if (spot) act = { type: 'search', spot, label: 'SEARCH' };
    if (!act) {
      const d = nearestClosedDoor(3);
      if (d) act = { type: 'smash', door: d, label: 'SMASH' };
    }
  } else if (S.meState === 'alive') {
    if (ally && p.f === -1 && Math.hypot(p.x - cageSpawn.x, p.z - cageSpawn.z) < 3) {
      act = { type: 'rescue', label: 'RESCUE' };
    }
    if (!act) {
      for (const st of stairs) {
        if (st.f === p.f && p.x > st.x1 && p.x < st.x2 && p.z > st.z1 && p.z < st.z2) {
          act = { type: 'stairs', st, label: st.to.f > p.f ? 'UPSTAIRS' : 'DOWN' };
          break;
        }
      }
    }
    if (!act && p.f === 0 && Math.hypot(p.x - gate.x, p.z - (gate.z - 1.8)) < 3.2) {
      const found = S.items.filter((i) => i[5]).length;
      if (S.gateOpen) act = { type: 'escape', label: 'ESCAPE' };
      else if (found >= 5) act = { type: 'gate', label: 'OPEN GATE' };
      else act = { type: 'locked', label: `NEED ${5 - found} ITEMS` };
    }
    if (!act && S.held < 0) {
      let best = null, bd = 2.7;
      S.items.forEach((it, i) => {
        const [id, f, x, z, carriedBy, found] = it;
        if (carriedBy || found || f !== p.f) return;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < bd) { bd = d; best = i; }
      });
      if (best != null) act = { type: 'pick', i: best, label: 'PICK UP' };
    }
    if (!act) {
      for (const hs of hideSpots) {
        if (hs.f === p.f && Math.hypot(hs.x - p.x, hs.z - p.z) < 1.7) {
          act = { type: 'hide', spot: hs, label: 'HIDE' };
          break;
        }
      }
    }
    if (!act) {
      const d = nearestClosedDoor(2.8);
      if (d) {
        if (d.locked) {
          const hasKey = S.held >= 0 && S.items[S.held] && S.items[S.held][0] === 'basementKey';
          act = { type: hasKey ? 'unlock' : 'lockedDoor', door: d, label: hasKey ? 'UNLOCK' : 'LOCKED' };
        } else act = { type: 'door', door: d, label: 'OPEN' };
      }
    }
  }

  S.action = act;
  const btn = $('btnInteract');
  if (!btn) return;
  const lbl = $('interactLbl');
  const usable = act && act.type !== 'locked' && act.type !== 'lockedDoor';
  btn.classList.toggle('disabled', !usable);
  if (lbl) lbl.textContent = act ? act.label : 'MOVE';
  if (act && act.type !== 'gate' && act.type !== 'rescue' && act.type !== 'search') S.holdAction = false;
}

function doAction(act) {
  const p = S.local;
  switch (act.type) {
    case 'pick': net.send({ type: 'pick', i: act.i }); break;
    case 'unlock': net.send({ type: 'door', id: act.door.id }); audio.door(true); break;
    case 'door': net.send({ type: 'door', id: act.door.id }); audio.door(true); break;
    case 'smash': net.send({ type: 'door', id: act.door.id }); audio.slam(); S.shake = 0.4; break;
    case 'stairs':
      S.local.f = act.st.to.f;
      S.local.x = act.st.to.x;
      S.local.z = act.st.to.z;
      audio.footstep(false);
      showToast(act.st.to.f === 1 ? 'Upper floor' : act.st.to.f === -1 ? 'Basement' : 'Ground floor');
      break;
    case 'hide':
      S.hide = act.spot;
      S.local.x = act.spot.x; S.local.z = act.spot.z;
      net.send({ type: 'hide', on: true });
      showToast('Hidden. A ghost must search this spot to find you.');
      audio.blip(200, 0.12, 'sine');
      break;
    case 'unhide':
      S.hide = null;
      net.send({ type: 'hide', on: false });
      showToast('You climb out.');
      break;
    case 'escape': showToast('The gate is open — step through!'); break;
    case 'locked': showToast('The gate needs all 5 items.'); break;
    case 'lockedDoor': showToast('Locked. Find the Basement Key.'); break;
  }
}

// ---------------------------------------------------------------- HUD / fear
function updateHud(now) {
  const t = Math.max(0, S.timeLeft);
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  const timer = $('timer');
  if (timer) {
    timer.textContent = `${m}:${String(s).padStart(2, '0')}`;
    timer.classList.toggle('warn', t < 60);
  }
  const pips = document.querySelectorAll('#pips .pip');
  if (pips.length) {
    pips.forEach((el, i) => {
      const found = S.items[i] && S.items[i][5];
      el.classList.toggle('got', !!found);
    });
  }
  const obj = $('objText');
  if (obj && !isGhostRole()) {
    const found = S.items.filter((i) => i[5]).length;
    if (S.gateOpen) obj.textContent = 'GATE OPEN · ESCAPE';
    else if (S.meState === 'caged') obj.textContent = `Caged! Teammates can rescue you (${S.cage ? Math.ceil(S.cage[1]) + 's' : ''})`;
    else if (S.meState === 'dead') obj.textContent = S.spectName ? `You are out · watching ${S.spectName}` : 'You are out.';
    else obj.textContent = `Items ${found}/5 · ${gateInfo()}`;
  }
  const gb = $('gateBar');
  if (gb) {
    gb.classList.toggle('on', S.gateP > 0 && !S.gateOpen && S.meState === 'alive');
    const fill = $('gateFill');
    if (fill) fill.style.width = `${Math.min(100, (S.gateP / 8) * 100)}%`;
  }
  if (isGhostRole()) {
    const a1 = $('btnA1'), a2 = $('btnA2');
    if (a1) a1.classList.toggle('off', now < S.abilityCd[0]);
    if (a2) a2.classList.toggle('off', now < S.abilityCd[1]);
  }
}

function gateInfo() {
  if (S.gateOpen) return 'gate open';
  if (S.items.every((i) => i[5])) return 'hold INTERACT at the gate';
  return 'search the 3 floors';
}

function updateFear(dt, now) {
  let nearest = 1e9, ghostNear = false, nearGhost = null;
  let floorDist = 1e9, nearFloorGhost = null;
  for (const e of S.ents.values()) {
    if (e.role[0] !== 'g') continue;
    if (e.state === 'dead') continue;
    const dxz = Math.hypot((e.rx ?? e.tx ?? 0) - S.local.x, (e.rz ?? e.tz ?? 0) - S.local.z);
    const sameFloor = (e.tf ?? e.f) === S.local.f;
    const d = dxz + (sameFloor ? 0 : 6);
    if (d < nearest) { nearest = d; ghostNear = true; nearGhost = e; }
    if (sameFloor && dxz < floorDist) { floorDist = dxz; nearFloorGhost = e; }
  }
  const prox = ghostNear ? clamp((10 - nearest) / 10, 0, 1) : 0;
  // A ghost does not fear the other ghost: the red screen is for survivors only.
  const isAlive = !isGhostRole() && (S.meState === 'alive' || S.meState === 'hunting');
  const fear = isAlive ? prox : 0;
  dom.fear.style.opacity = (0.18 + fear * 0.75 * (0.65 + 0.35 * Math.sin(now / 140))).toFixed(3) * (fear > 0.03 ? 1 : 0);
  dom.fearText.style.opacity = fear > 0.35 ? String((fear - 0.3) * 1.4) : '0';
  dom.fearText.style.color = nearest < 3 ? '#ff2b1f' : '#ff6b5f';
  audio.setTension(fear);
  // Scary sound when a ghost comes close to a survivor: a rumble that grows,
  // and a whisper from the side the ghost stands on.
  // The rumble and the whisper only play for a ghost on the same floor.
  // A ghost on another floor only shakes the fear screen.
  const ghostFear = isGhostRole() || !nearFloorGhost ? 0 : clamp((9 - floorDist) / 9, 0, 1);
  audio.setGhostPresence(ghostFear);
  if (ghostFear > 0.3 && now > S.whisperAt) {
    S.whisperAt = now + Math.max(2300, 4300 - ghostFear * 1900);
    const e = nearFloorGhost;
    const dx = (e.rx ?? e.tx ?? 0) - S.local.x;
    const dz = (e.rz ?? e.tz ?? 0) - S.local.z;
    const len = Math.hypot(dx, dz) || 1;
    const right = (dx * Math.cos(S.local.yaw) - dz * Math.sin(S.local.yaw)) / len;
    audio.ghostWhisper(ghostFear, Math.max(-1, Math.min(1, right)));
  }
  if (fear > 0.05 && now > S.hbAt) {
    const interval = 900 - fear * 610;
    S.hbAt = now + interval;
    audio.heartbeat(fear);
  }
  if (fear > 0.45 && now > S.vibAt) {
    S.vibAt = now + 2200;
    vibrate(35);
  }
  if (fear > 0.75) S.shake = Math.max(S.shake, 0.12);
}

function vibrate(ms) {
  if (navigator.vibrate) { try { navigator.vibrate(ms); } catch { } }
}

function jumpscare() {
  dom.jumpscare.classList.add('on');
  S.shake = 1.6;
  vibrate([80, 40, 120, 40, 200]);
  audio.scream();
  setTimeout(() => dom.jumpscare.classList.remove('on'), 1400);
}

// ---------------------------------------------------------------- boot
showMenu();
setInterval(() => net.ping(), 8000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { audio.setTension(0); audio.setGhostPresence(0); }
});
window.addEventListener('touchstart', () => audio.init(), { passive: true, once: true });
window.addEventListener('mousedown', () => audio.init(), { once: true });
