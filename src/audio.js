// Procedural WebAudio: no audio files, tiny CPU cost.
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.muted = false;
    this.vol = 0.85;
    this.drone = null;
    this.heart = null;
    this.heartRate = 0;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;
    this.master.connect(this.ctx.destination);
    this.noiseBuf = this.makeNoise(2);
    this.startDrone();
  }

  makeNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  setMuted(m) {
    this.muted = !!m;
    this.enabled = !m;
    if (this.master) this.master.gain.value = m ? 0 : this.vol;
  }

  setVolume(v) {
    const n = Number(v);
    this.vol = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.85;
    if (this.master && !this.muted) this.master.gain.value = this.vol;
  }

  noiseSource(dur = 0.25) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = 1 + Math.random() * 0.4;
    return src;
  }

  env(node, dur, peak = 0.3, attack = 0.008) {
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g);
    g.connect(this.master);
    return g;
  }

  startDrone() {
    if (!this.ctx || this.drone) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.value = 0.035;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 220;
    const o1 = this.ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 46;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 61.5;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 8;
    lfo.connect(lfoGain); lfoGain.connect(o1.frequency);
    o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.master);
    o1.start(t); o2.start(t); lfo.start(t);
    this.drone = { g, o1, o2, lfo };
  }

  footstep(run = false) {
    if (!this.ctx) return;
    const src = this.noiseSource();
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = run ? 420 : 260; bp.Q.value = 1.2;
    src.connect(bp);
    this.env(bp, run ? 0.1 : 0.16, run ? 0.14 : 0.08);
    src.start();
    src.stop(this.ctx.currentTime + 0.2);
  }

  pickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [660, 990].forEach((f, i) => {
      const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.06 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.06 + 0.35);
      o.connect(g); g.connect(this.master); o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.4);
    });
  }

  door(open = true) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    const t = this.ctx.currentTime;
    o.frequency.setValueAtTime(open ? 110 : 240, t);
    o.frequency.exponentialRampToValueAtTime(open ? 320 : 70, t + 0.5);
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 800; bp.Q.value = 4;
    o.connect(bp);
    this.env(bp, 0.55, 0.09);
    o.start(t); o.stop(t + 0.6);
  }

  slam() {
    if (!this.ctx) return;
    const src = this.noiseSource();
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    src.connect(lp);
    this.env(lp, 0.5, 0.5, 0.002);
    src.start(); src.stop(this.ctx.currentTime + 0.6);
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, this.ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(38, this.ctx.currentTime + 0.4);
    this.env(o, 0.45, 0.4);
    o.start(); o.stop(this.ctx.currentTime + 0.5);
  }

  shatter() {
    if (!this.ctx) return;
    const src = this.noiseSource();
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600;
    src.connect(hp);
    this.env(hp, 0.4, 0.32, 0.001);
    src.start(); src.stop(this.ctx.currentTime + 0.5);
    for (let i = 0; i < 6; i++) {
      const o = this.ctx.createOscillator(); o.type = 'triangle';
      o.frequency.value = 1800 + Math.random() * 3600;
      this.env(o, 0.18, 0.06, 0.001);
      o.start(this.ctx.currentTime + Math.random() * 0.2);
      o.stop(this.ctx.currentTime + 0.4);
    }
  }

  scream() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dist = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 255) * 2 - 1; curve[i] = Math.tanh(x * 4); }
    dist.curve = curve;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.55, t + 0.02);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    out.connect(this.master);
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 1.4;
    bp.connect(dist); dist.connect(out);
    for (let i = 0; i < 4; i++) {
      const o = this.ctx.createOscillator();
      o.type = i % 2 ? 'sawtooth' : 'square';
      o.frequency.setValueAtTime(900 + i * 130, t);
      o.frequency.exponentialRampToValueAtTime(120 + i * 20, t + 1.25);
      const g = this.ctx.createGain(); g.gain.value = 0.35;
      o.connect(g); g.connect(bp);
      o.start(t); o.stop(t + 1.4);
    }
    const src = this.noiseSource();
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    src.connect(hp); hp.connect(out);
    src.start(t); src.stop(t + 1.3);
  }

  heartbeat(intensity = 0.5) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const thump = (at, freq, peak) => {
      const o = this.ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(freq, t + at);
      o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + at + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(peak, t + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.22);
      o.connect(g); g.connect(this.master);
      o.start(t + at); o.stop(t + at + 0.25);
    };
    thump(0, 62, 0.18 + intensity * 0.3);
    thump(0.19, 52, 0.1 + intensity * 0.2);
  }

  blip(freq = 440, dur = 0.12, type = 'square') {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    this.env(o, dur, 0.12);
    o.start(); o.stop(this.ctx.currentTime + dur + 0.02);
  }

  // A low, growing rumble while a ghost is near. It fades out when the ghost leaves.
  startGhostPresence() {
    if (!this.ctx || this.ghostPres) return;
    const t = this.ctx.currentTime;
    const src = this.noiseSource(2);
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 0.7;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(bp); bp.connect(gain); gain.connect(this.master);
    src.start(t);
    const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 38;
    const og = this.ctx.createGain();
    og.gain.value = 0.0001;
    o.connect(og); og.connect(this.master); o.start(t);
    this.ghostPres = { src, bp, gain, o, og };
  }

  setGhostPresence(v) {
    if (!this.ctx) return;
    this.startGhostPresence();
    const p = this.ghostPres;
    if (!p) return;
    const t = this.ctx.currentTime;
    const k = Math.max(0, Math.min(1, Number(v) || 0));
    const on = k > 0.02;
    p.gain.gain.setTargetAtTime(on ? 0.008 + k * 0.075 : 0.0001, t, 0.3);
    p.bp.frequency.setTargetAtTime(240 + k * 880, t, 0.4);
    p.og.gain.setTargetAtTime(on ? 0.012 + k * 0.062 : 0.0001, t, 0.35);
    p.o.frequency.setTargetAtTime(36 + k * 16, t, 0.4);
  }

  // A short breathy whisper and a low growl. pan: -1 left, 0 centre, 1 right.
  ghostWhisper(intensity = 0.7, pan = 0) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const k = Math.max(0, Math.min(1, Number(intensity) || 0));
    const out = this.ctx.createGain();
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, Number(pan) || 0));
      out.connect(p); p.connect(this.master);
    } else {
      out.connect(this.master);
    }
    const src = this.noiseSource(2);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 3.4;
    bp.frequency.setValueAtTime(650, t);
    bp.frequency.exponentialRampToValueAtTime(2200, t + 0.45);
    bp.frequency.exponentialRampToValueAtTime(520, t + 1.1);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.085 + k * 0.15, t + 0.22);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    src.connect(bp); bp.connect(env); env.connect(out);
    src.start(t); src.stop(t + 1.3);
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(84 + k * 30, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 1.1);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.05 + k * 0.09, t + 0.18);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.connect(lp); lp.connect(og); og.connect(out);
    o.start(t); o.stop(t + 1.3);
  }

  setTension(v) {
    if (!this.drone) return;
    const f = 46 + v * 26;
    this.drone.o1.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.4);
    this.drone.g.gain.setTargetAtTime(0.03 + v * 0.05, this.ctx.currentTime, 0.5);
  }
}

export const audio = new AudioEngine();
