import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { RoomManager } from './game.js';
import { spawns } from '../shared/map.js';
import { safeChar } from '../shared/characters.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, '../dist')));
app.use('/shared', express.static(path.join(__dirname, '../shared')));
app.get('/health', (req, res) => res.json({ ok: true, rooms: manager.rooms.size }));

const wss = new WebSocketServer({ server });
const manager = new RoomManager();

const clients = new Map(); // ws -> { room, id }

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(code, msg) {
  for (const [ws, c] of clients) if (c.room === code) send(ws, msg);
}

// Seat list. The token stays on the server.
function lobbyList(r) {
  return [...r.players.values()].map((pl) => ({ id: pl.id, name: pl.name, role: pl.role, bot: pl.bot, char: pl.char }));
}

setInterval(() => manager.sweep(), 10000);

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  send(ws, { type: 'hello', server: 'nightfall', rooms: manager.rooms.size });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const c = clients.get(ws);
    const room = c?.room ? manager.get(c.room) : null;

    switch (msg.type) {
      case 'create': {
        const r = manager.create(broadcast);
        const p = r.addPlayer({ id: msg.id, name: msg.name || 'Host', role: msg.role, token: msg.token, char: msg.char });
        if (!p) return send(ws, { type: 'error', text: 'Room is full.' });
        r.hostId = msg.id;
        clients.set(ws, { room: r.code, id: msg.id });
        send(ws, { type: 'joined', code: r.code, id: msg.id, host: true, phase: r.phase, players: lobbyList(r) });
        r.broadcastLobby();
        break;
      }
      case 'join': {
        const r = manager.get(msg.code);
        if (!r) return send(ws, { type: 'error', text: 'No room with that code.', rejoin: !!msg.rejoin });
        // Same seat, same secret: give the player back their role, items and score.
        const back = r.rejoinPlayer({ id: msg.id, token: msg.token });
        if (back) {
          clients.set(ws, { room: r.code, id: msg.id });
          r.broadcastLobby();
          return send(ws, { type: 'joined', code: r.code, id: msg.id, host: r.hostId === msg.id, rejoin: true, phase: r.phase, players: lobbyList(r) });
        }
        if (r.players.has(msg.id)) return send(ws, { type: 'error', text: 'That seat is already in use.', rejoin: true });
        if (r.phase !== 'lobby') return send(ws, { type: 'error', text: 'That match already started.', rejoin: !!msg.rejoin });
        const p = r.addPlayer({ id: msg.id, name: msg.name || 'Friend', role: msg.role, token: msg.token, char: msg.char });
        if (!p) return send(ws, { type: 'error', text: 'Room is full.' });
        clients.set(ws, { room: r.code, id: msg.id });
        send(ws, { type: 'joined', code: r.code, id: msg.id, host: r.hostId === msg.id, phase: r.phase, players: lobbyList(r) });
        r.broadcastLobby();
        break;
      }
      case 'role': {
        if (!room) return;
        const p = room.players.get(c.id);
        if (!p || room.phase !== 'lobby') return;
        if (msg.role && ![...room.players.values()].some((o) => o.role === msg.role && o.id !== p.id)) {
          p.role = msg.role;
          const isGhost = msg.role[0] === 'g';
          const sp = isGhost ? spawns.ghost[msg.role === 'g1' ? 0 : 1] : spawns.survivor[(+msg.role[1] - 1) % 3];
          Object.assign(p, sp, { yaw: isGhost ? 0 : Math.PI });
          room.broadcastLobby();
        }
        break;
      }
      case 'name': {
        if (!room) return;
        const p = room.players.get(c.id);
        if (p && room.phase === 'lobby') { p.name = (msg.name || 'Player').slice(0, 14); room.broadcastLobby(); }
        break;
      }
      case 'char': {
        if (!room) return;
        const p = room.players.get(c.id);
        if (p && room.phase === 'lobby') { p.char = safeChar(msg.char, p.role); room.broadcastLobby(); }
        break;
      }
      case 'leave': {
        if (!room) return;
        room.leavePlayer(c.id);
        clients.delete(ws);
        room.broadcastLobby();
        break;
      }
      case 'start': {
        if (!room) return;
        if (room.hostId !== c.id) return send(ws, { type: 'error', text: 'Only the host can start.' });
        room.start();
        break;
      }
      case 'input': {
        if (!room) return;
        room.setInput(c.id, msg);
        break;
      }
      case 'pick': if (room) room.pickup(c.id, msg.i); break;
      case 'drop': if (room) room.drop(c.id); break;
      case 'door': if (room) room.useDoor(c.id, msg.id); break;
      case 'ability': if (room) room.ghostAbility(c.id, msg.which); break;
      case 'hold': if (room) room.holdAction(c.id, msg.kind, msg.on); break;
      case 'hide': if (room) room.setHide(c.id, !!msg.on); break;
      case 'reset': {
        if (!room) return;
        const hostSeat = room.players.get(room.hostId);
        // Let anyone reset the room when the host is gone, and any player after a match.
        if (room.phase === 'over' || room.hostId === c.id || !hostSeat || hostSeat.dropped) room.resetToLobby();
        break;
      }
      case 'ping': send(ws, { type: 'pong', t: msg.t }); break;
    }
  });

  ws.on('close', () => {
    const c = clients.get(ws);
    if (c) {
      const room = manager.get(c.room);
      if (room) { room.removePlayer(c.id); room.broadcastLobby(); }
      clients.delete(ws);
    }
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, 30000);

server.listen(PORT, '0.0.0.0', () => console.log('Nightfall server on ' + PORT));
