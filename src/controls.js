// Multi-touch controls: floating thumbstick (left), drag-look (right).
// Desktop fallback: WASD + mouse drag.
export class Controls {
  constructor(dom) {
    this.dom = dom;
    this.move = { x: 0, y: 0, active: false, sprint: false };
    this.look = { yaw: 0, pitch: 0 };
    this.keys = new Set();
    this.mobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.stickId = null;
    this.lookId = null;
    this.lastX = 0;
    this.lastY = 0;
    this.bind();
  }

  bind() {
    const stick = this.dom.stick;
    const base = this.dom.stickBase;
    const knob = this.dom.stickKnob;
    const R = 58;
    if (!stick || !base || !knob) { this.bindDesktopOnly(); return; }

    const stickAt = (t) => {
      this.stickId = t.identifier;
      this.originX = t.clientX;
      this.originY = t.clientY;
      base.style.left = t.clientX + 'px';
      base.style.top = t.clientY + 'px';
      stick.classList.add('on');
      knob.style.transform = 'translate(-50%,-50%)';
      this.move.active = true;
    };

    const updateStick = (t) => {
      let dx = t.clientX - this.originX;
      let dy = t.clientY - this.originY;
      const d = Math.hypot(dx, dy);
      const max = R;
      if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      const mag = Math.min(1, d / max);
      this.move.x = dx / max;
      this.move.y = -dy / max;
      this.move.sprint = mag > 0.87;
    };

    const endStick = () => {
      this.stickId = null;
      this.move.active = false;
      this.move.x = this.move.y = 0;
      this.move.sprint = false;
      stick.classList.remove('on');
      base.style.left = '-200px';
    };

    document.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (e.target.closest('.btn,.menu')) continue;
        if (t.clientX < window.innerWidth * 0.42 && this.stickId === null) {
          stickAt(t);
        } else if (this.lookId === null) {
          this.lookId = t.identifier;
          this.lastX = t.clientX;
          this.lastY = t.clientY;
        }
      }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stickId) updateStick(t);
        else if (t.identifier === this.lookId) {
          const dx = t.clientX - this.lastX, dy = t.clientY - this.lastY;
          this.lastX = t.clientX; this.lastY = t.clientY;
          this.look.yaw -= dx * 0.0045;
          this.look.pitch = Math.max(-1.05, Math.min(1.05, this.look.pitch - dy * 0.0038));
        }
      }
    }, { passive: true });

    const onEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stickId) endStick();
        if (t.identifier === this.lookId) this.lookId = null;
      }
    };
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onEnd, { passive: true });

    this.bindDesktopOnly();
  }

  bindDesktopOnly() {
    const canvas = this.dom.canvas;
    let down = false;
    const lookStart = (e) => {
      if (e.target.closest && e.target.closest('.btn,.menu')) return;
      down = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const lookMove = (e) => {
      if (!down) return;
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.look.yaw -= dx * 0.0045;
      this.look.pitch = Math.max(-1.05, Math.min(1.05, this.look.pitch - dy * 0.0038));
    };
    if (canvas) canvas.addEventListener('mousedown', lookStart);
    window.addEventListener('mousemove', lookMove);
    window.addEventListener('mouseup', () => { down = false; });

    // Some keyboards and remote tools send a key name but no code, so accept both.
    const is = (e, ...names) => names.includes(e.code) || names.includes((e.key || '').toLowerCase());
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.repeat) return;
      if (is(e, 'KeyF', 'f')) this.press('flashlight');
      if (is(e, 'KeyE', 'e')) this.press('interact', true);
      if (is(e, 'KeyQ', 'q')) this.press('drop');
      if (is(e, 'Digit1', '1')) this.press('a1');
      if (is(e, 'Digit2', '2')) this.press('a2');
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (is(e, 'KeyE', 'e')) this.press('interact', false);
    });
  }

  press(name, arg) { if (this.buttons[name]) this.buttons[name](arg); }

  resetLook(yaw = 0) { this.look.yaw = yaw; this.look.pitch = 0; }

  update() {
    // A thumb on the stick owns the move vector; otherwise the keys always work,
    // also on a touch screen with a keyboard attached.
    if (this.stickId !== null) return;
    const k = this.keys;
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (kx || ky) {
      this.move.x = kx; this.move.y = ky; this.move.active = true;
      this.move.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    } else if (this.stickId === null) {
      this.move.x = this.move.y = 0; this.move.active = false; this.move.sprint = false;
    }
  }
}
