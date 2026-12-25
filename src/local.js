// Offline play: the game room runs inside the app, so the phone needs no server.
// It speaks the same messages as the online server, so the rest of the client is unchanged.
import { GameRoom } from '../server/game.js';
import { roomCode } from '../shared/rules.js';
import { safeChar } from '../shared/characters.js';

const lobbyList = (r) => [...r.players.values()].map((p) => ({
  id: p.id, name: p.name, role: p.role, bot: p.bot, char: p.char
}));

export class LocalNet {
  constructor(handlers) {
    this.h = handlers || {};
    this.room = null;
    this.id = null;
    this.connected = false;
    this.latency = 0;
  }

  connect() {
    if (this.connected) return;
    this.connected = true;
    setTimeout(() => {
      this.h.onOpen && this.h.onOpen();
      this.h.onHello && this.h.onHello({ type: 'hello', server: 'local', rooms: 1 });
    }, 0);
  }

  send(msg) {
    if (!msg || !msg.type) return;
    setTimeout(() => this.handle(msg), 0);
  }

  ping() {}

  emit(msg) { this.h.onMessage && this.h.onMessage(msg); }

  broadcast = (code, msg) => this.emit(msg);

  handle(msg) {
    const room = this.room;
    switch (msg.type) {
      case 'create': {
        if (this.room) return;
        this.room = new GameRoom(roomCode(), this.broadcast);
        const p = this.room.addPlayer({ id: msg.id, name: msg.name || 'Player', role: msg.role, token: msg.token, char: msg.char });
        if (!p) return this.emit({ type: 'error', text: 'Room is full.' });
        this.room.hostId = msg.id;
        this.id = msg.id;
        this.emit({ type: 'joined', code: this.room.code, id: msg.id, host: true, phase: this.room.phase, players: lobbyList(this.room) });
        this.room.broadcastLobby();
        break;
      }
      case 'join':
        this.emit({ type: 'error', text: 'Offline game. Tap Start Game.', rejoin: !!msg.rejoin });
        break;
      case 'role': {
        if (!room || !this.id) return;
        const p = room.players.get(this.id);
        if (!p || room.phase !== 'lobby') return;
        if (msg.role && ![...room.players.values()].some((o) => o.role === msg.role && o.id !== p.id)) {
          p.role = msg.role;
          room.broadcastLobby();
        }
        break;
      }
      case 'char': {
        if (!room || !this.id) return;
        const p = room.players.get(this.id);
        if (!p || room.phase !== 'lobby') return;
        p.char = safeChar(msg.char, p.role);
        room.broadcastLobby();
        break;
      }
      case 'name': {
        if (!room) return;
        const p = room.players.get(this.id);
        if (p && room.phase === 'lobby') { p.name = (msg.name || 'Player').slice(0, 14); room.broadcastLobby(); }
        break;
      }
      case 'start': room && room.start(); break;
      case 'input': room && room.setInput(this.id, msg); break;
      case 'pick': room && room.pickup(this.id, msg.i); break;
      case 'drop': room && room.drop(this.id); break;
      case 'door': room && room.useDoor(this.id, msg.id); break;
      case 'ability': room && room.ghostAbility(this.id, msg.which); break;
      case 'hold': room && room.holdAction(this.id, msg.kind, msg.on); break;
      case 'hide': room && room.setHide(this.id, !!msg.on); break;
      case 'reset': room && room.resetToLobby(); break;
      case 'leave': if (room) { room.leavePlayer(this.id); room.broadcastLobby(); } break;
      case 'ping': this.emit({ type: 'pong', t: msg.t }); break;
    }
  }
}
