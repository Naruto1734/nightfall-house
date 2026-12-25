export class Net {
  constructor(handlers) {
    this.h = handlers;
    this.ws = null;
    this.connected = false;
    this.queue = [];
    this.latency = 0;
  }

  // A packaged app (APK / IPA) has no server of its own, so the build sets an address.
  url() {
    const fixed = typeof __NF_SERVER__ !== 'undefined' ? __NF_SERVER__ : '';
    if (fixed) return fixed.replace(/^http/, 'ws').replace(/\/+$/, '');
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}`;
  }

  connect() {
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    const ws = new WebSocket(this.url());
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.h.onOpen && this.h.onOpen();
      for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
    };
    ws.onclose = () => {
      this.connected = false;
      this.h.onClose && this.h.onClose();
    };
    ws.onerror = () => {};
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'pong') { this.latency = Date.now() - msg.t; return; }
      if (msg.type === 'hello') { this.h.onHello && this.h.onHello(msg); return; }
      this.h.onMessage && this.h.onMessage(msg);
    };
  }

  send(msg) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
    else this.queue.push(msg);
  }

  ping() { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); }
}

export const uid = () => 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
