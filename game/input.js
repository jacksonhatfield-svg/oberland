// Keyboard, mouse and gamepad folded into one per-frame snapshot.
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'boost', ShiftRight: 'boost', ControlLeft: 'sink', KeyC: 'sink', KeyE: 'action', KeyQ: 'brake',
  KeyM: 'map', Tab: 'map', KeyH: 'help', KeyR: 'reset', KeyT: 'time', KeyN: 'mute', KeyP: 'photo',
  Digit1: 'sport1', Digit2: 'sport2', Digit3: 'sport3', Digit4: 'sport4', Digit5: 'sport5', Digit6: 'sport6',
  BracketLeft: 'timeBack', BracketRight: 'timeFwd',
};
const PAD_BUTTONS = { 0: 'jump', 1: 'sink', 2: 'action', 3: 'map', 4: 'sportPrev', 5: 'sportNext', 6: 'brake', 7: 'boost', 8: 'reset', 9: 'help', 14: 'sportPrev', 15: 'sportNext' };

export class Input {
  constructor(dom) {
    this.dom = dom; this.held = new Set(); this.pressed = new Set(); this.released = new Set(); this.padHeld = new Set();
    this.look = { x: 0, y: 0 }; this.wheel = 0; this.locked = false; this.dragging = false; this.enabled = false;
    this._on = [];
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); this._on.push(() => t.removeEventListener(ev, fn, opt)); };
    on(window, 'keydown', (e) => {
      const a = KEYMAP[e.code]; if (!a) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      e.preventDefault(); if (!this.held.has(a)) this.pressed.add(a); this.held.add(a);
    });
    on(window, 'keyup', (e) => { const a = KEYMAP[e.code]; if (!a) return; this.held.delete(a); this.released.add(a); });
    on(window, 'blur', () => this.held.clear());
    on(document, 'pointerlockchange', () => { this.locked = document.pointerLockElement === dom; });
    on(dom, 'mousedown', () => { this.dragging = true; });
    on(window, 'mouseup', () => { this.dragging = false; });
    on(window, 'mousemove', (e) => { if (this.locked || this.dragging) { this.look.x += e.movementX; this.look.y += e.movementY; } });
    on(dom, 'wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }
  lock() { this.dom.requestPointerLock?.()?.catch?.(() => {}); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  /** Snapshot for this frame; clears edge-triggered state. */
  frame(dt) {
    const h = (a) => this.held.has(a) || this.padHeld.has(a);
    let mx = (h('right') ? 1 : 0) - (h('left') ? 1 : 0), my = (h('up') ? 1 : 0) - (h('down') ? 1 : 0);
    let lx = this.look.x * 0.0023, ly = this.look.y * 0.0023;
    const pad = navigator.getGamepads?.().find((p) => p && p.connected && p.mapping === 'standard');
    if (pad) {
      const dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
      mx += dz(pad.axes[0]); my -= dz(pad.axes[1]);
      lx += dz(pad.axes[2]) * 2.6 * dt; ly += dz(pad.axes[3]) * 1.9 * dt;
      for (const [i, a] of Object.entries(PAD_BUTTONS)) {
        const down = pad.buttons[i]?.pressed;
        if (down && !this.padHeld.has(a)) this.pressed.add(a);
        if (!down && this.padHeld.has(a)) this.released.add(a);
        if (down) this.padHeld.add(a); else this.padHeld.delete(a);
      }
      this.usingPad = this.usingPad || Math.abs(pad.axes[0]) + Math.abs(pad.axes[1]) > 0.5;
    }
    const snap = {
      moveX: Math.max(-1, Math.min(1, mx)), moveY: Math.max(-1, Math.min(1, my)),
      jump: h('jump'), boost: h('boost'), sink: h('sink'), brake: h('brake'),
      lookX: lx, lookY: ly, wheel: this.wheel, pressed: new Set(this.pressed), released: new Set(this.released),
    };
    this.pressed.clear(); this.released.clear(); this.look.x = this.look.y = 0; this.wheel = 0;
    if (!this.enabled) { snap.moveX = snap.moveY = 0; snap.jump = snap.boost = snap.sink = snap.brake = false; }
    return snap;
  }
  dispose() { this._on.forEach((f) => f()); }
}
