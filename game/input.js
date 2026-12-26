// Keyboard, mouse and gamepad. Two kinds of action come out of here:
//  - commands (map, pause, sport keys…) are delivered the moment they happen, so clicks and key presses still count as
//    a user gesture for pointer lock and sound;
//  - controls (steer, jump, boost…) are queued and replayed into the fixed physics steps, so a press or release
//    reaches exactly one step however many steps, or none, a rendered frame contains.
const CONTROL_KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'boost', ShiftRight: 'boost', KeyC: 'sink', KeyE: 'action', KeyF: 'suit', KeyQ: 'brake',
};
const COMMAND_KEYS = {
  Escape: 'pause', KeyM: 'map', KeyR: 'reset', KeyT: 'time', KeyN: 'mute', KeyO: 'photo', KeyP: 'viewFirst', KeyK: 'viewSecond', BracketLeft: 'timeBack', BracketRight: 'timeFwd',
  Digit1: 'sport1', Digit2: 'sport2', Digit3: 'sport3', Digit4: 'sport4', Digit5: 'sport5', Digit6: 'sport6', Digit7: 'shop', Digit8: 'sport8',
};
const MENU_KEYS = new Set(['Escape', 'KeyM', 'KeyN', 'KeyO']); // the only keys the game listens to while a menu is open
const PAD_CONTROLS = { 0: 'jump', 1: 'sink', 2: 'action' };
const PAD_COMMANDS = { 3: 'map', 4: 'sportPrev', 5: 'sportNext', 8: 'reset', 9: 'pause', 11: 'photo', 12: 'viewFirst', 13: 'viewSecond', 14: 'sportPrev', 15: 'sportNext' };
const PAD_ROLLS = { 4: 'brake', 5: 'action' }; // the shoulder buttons turn a flyer over instead of changing sport
const PAD_MENU = { 0: 'menuOk', 1: 'menuBack', 3: 'map', 9: 'pause', 11: 'photo', 12: 'menuUp', 13: 'menuDown', 14: 'menuLeft', 15: 'menuRight' };
const NAV = ['menuUp', 'menuDown', 'menuLeft', 'menuRight'], NAV_FIRST = 0.42, NAV_NEXT = 0.12; // seconds before a held direction repeats, and between repeats
const LOOK = 0.0023, RETRY_LOCK_MS = 1400; // Chrome refuses to recapture the pointer for a little over a second after Esc

const deadzone = (v, d = 0.14) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
const clamp1 = (v) => Math.max(-1, Math.min(1, v));
const isField = (t) => t instanceof HTMLElement && /^(BUTTON|INPUT|SELECT|A|SUMMARY)$/.test(t.tagName);
/** A box being typed in: its letters are text, not keys of the game. Esc still leaves. */
const typing = (e) => e.target instanceof HTMLInputElement && e.target.type === 'text' && e.code !== 'Escape';

export class Input {
  /** `onCommand(name, down)` receives commands; `down` is false on release. */
  constructor(dom, onCommand) {
    this.dom = dom; this.onCommand = onCommand; this.enabled = false;
    this.sources = new Map(); // physical key or button → the control it holds down
    this.held = new Set(); this.queue = [];
    this.padDown = new Set(); this.axes = { x: 0, y: 0, boost: 0, brake: 0 }; this.padId = null; this.usingPad = false; this.rolls = false; this.going = null; this.goT = 0;
    this.lookX = this.lookY = this.wheel = 0; this.locked = false; this.dragging = false; this.wantLock = false;
    this.step = { moveX: 0, moveY: 0, jump: false, boost: false, sink: false, brake: false, action: false, suit: false, boostAmount: 0, brakeAmount: 0, lookX: 0, lookY: 0, wheel: 0, pressed: new Set(), released: new Set() };
    this.view = { lookX: 0, lookY: 0, wheel: 0 };
    this._sim = new Set(); this._seen = new Set(); this._off = [];
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); this._off.push(() => t.removeEventListener(ev, fn, opt)); };

    on(window, 'keydown', (e) => {
      // macOS never sends the keyup of a key released while Cmd is down, so let go of everything instead
      if (e.key === 'Meta') return this.releaseAll();
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      const command = COMMAND_KEYS[e.code], control = CONTROL_KEYS[e.code];
      if (!command && !control) return;
      this.usingPad = false;
      if (command) {
        if (!this.enabled && !MENU_KEYS.has(e.code)) return;
        e.preventDefault(); if (!e.repeat) this.onCommand(command, true);
      } else {
        if (!this.enabled || (e.code === 'Space' && isField(e.target)) || (e.code.startsWith('Arrow') && e.target instanceof HTMLInputElement)) return;
        e.preventDefault(); this._down(e.code, control);
      }
    });
    on(window, 'keyup', (e) => {
      if (e.key === 'Meta') return this.releaseAll();
      if (typing(e)) return;
      if (COMMAND_KEYS[e.code]) this.onCommand(COMMAND_KEYS[e.code], false); else this._up(e.code);
    });
    on(window, 'gamepaddisconnected', (e) => { if (e.gamepad.id === this.padId) this._padLost(); });
    on(document, 'pointerlockchange', () => { this.locked = document.pointerLockElement === dom; if (this.locked) this.wantLock = false; });
    on(document, 'pointerlockerror', () => this._lockRefused());
    on(dom, 'mousedown', (e) => { this.dragging = true; this.usingPad = false; if (this.enabled && !this.locked && e.button === 0) this.lock(); });
    on(window, 'mouseup', () => { this.dragging = false; });
    on(window, 'mousemove', (e) => {
      if (!this.locked && !this.dragging) return;
      // browsers occasionally report one enormous jump just after the pointer is captured
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.lookX += e.movementX * LOOK; this.lookY += e.movementY * LOOK;
    });
    on(dom, 'wheel', (e) => { this.wheel += Math.max(-1, Math.min(1, e.deltaY / 40)); e.preventDefault(); }, { passive: false });
    on(dom, 'contextmenu', (e) => e.preventDefault());
  }

  lock() {
    if (this.locked) return;
    this.wantLock = true; clearTimeout(this._retry); this._retried = false; this._request();
  }
  _request() { try { this.dom.requestPointerLock?.()?.catch?.(() => {}); } catch { this._lockRefused(); } }
  _lockRefused() {
    if (!this.wantLock || this._retried) { this.wantLock = false; return; }
    this._retried = true; this._retry = setTimeout(() => { if (this.wantLock && !this.locked) this._request(); }, RETRY_LOCK_MS);
  }
  unlock() { this.wantLock = false; clearTimeout(this._retry); if (document.pointerLockElement) document.exitPointerLock(); }

  _down(source, control) {
    if (this.sources.has(source)) return;
    this.sources.set(source, control);
    if (!this.held.has(control)) { this.held.add(control); this.queue.push(control, true); }
  }
  _up(source) {
    const control = this.sources.get(source); if (!control) return;
    this.sources.delete(source);
    for (const c of this.sources.values()) if (c === control) return; // another key still holds it
    this.held.delete(control); this.queue.push(control, false);
  }
  /** Drop every held control without reporting a release, so nothing charged up fires by itself. */
  releaseAll() {
    this.sources.clear(); this.held.clear(); this._sim.clear(); this.queue.length = 0; this.dragging = false;
    this.lookX = this.lookY = this.wheel = 0; this.axes.x = this.axes.y = this.axes.boost = this.axes.brake = 0;
    this.onCommand('cancel', true);
  }
  _padLost() { this.padDown.clear(); this.padId = null; this.releaseAll(); if (this.usingPad) this.onCommand('padLost', true); this.usingPad = false; }

  /** False while keys or mouse are in use, otherwise the family the buttons are named after. */
  get pad() { return this.usingPad && (/054c|sony|dualsense|dualshock|playstation/i.test(this.padId) ? 'sony' : 'pad'); }

  /** Once per rendered frame: read the gamepad and hand over the camera movement gathered since the last frame. */
  frame(dt) {
    const pad = navigator.getGamepads?.().find((p) => p && p.connected && p.mapping === 'standard');
    if (!pad) { if (this.padId) this._padLost(); } else this._readPad(pad, dt);
    const v = this.view; v.lookX = this.lookX; v.lookY = this.lookY; v.wheel = this.wheel; this.lookX = this.lookY = this.wheel = 0;
    return v;
  }
  _readPad(pad, dt) {
    this.padId = pad.id;
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes, a = this.axes;
    if (Math.abs(lx) + Math.abs(ly) + Math.abs(rx) + Math.abs(ry) > 0.6) this.usingPad = true;
    const x = deadzone(rx), y = deadzone(ry); this.lookX += x * Math.abs(x) * 3.4 * dt; this.lookY += y * Math.abs(y) * 2.4 * dt;
    if (this.enabled) {
      this.going = null; a.x = deadzone(lx); a.y = -deadzone(ly);
      a.boost = deadzone(pad.buttons[7]?.value ?? 0, 0.06); a.brake = deadzone(pad.buttons[6]?.value ?? 0, 0.06);
      this._trigger('padRT', 'boost', a.boost); this._trigger('padLT', 'brake', a.brake);
    } else {
      const tilt = Math.max(Math.abs(lx), Math.abs(ly)) > 0.6, b = pad.buttons, way = b[12]?.pressed || (tilt && ly < -Math.abs(lx)) ? 0 : b[13]?.pressed || (tilt && ly >= Math.abs(lx)) ? 1 : b[14]?.pressed || (tilt && lx < 0) ? 2 : b[15]?.pressed || tilt ? 3 : -1;
      if (this.going == null) { this.going = way; this.goT = NAV_FIRST; } // the stick was still over when the menu opened
      if (way !== this.going) { this.going = way; this.goT = NAV_FIRST; if (way >= 0) this.onCommand(NAV[way], true); } else if (way >= 0 && (this.goT -= dt) <= 0) { this.goT = NAV_NEXT; this.onCommand(NAV[way], true); }
      this.wheel += ((b[6]?.value ?? 0) - (b[7]?.value ?? 0)) * 6 * dt; // the triggers zoom a photo
    }
    for (let i = 0; i < pad.buttons.length; i++) {
      const down = pad.buttons[i].pressed; if (down === this.padDown.has(i)) continue;
      // edges come from the button itself, so one held while a menu closes does nothing until it is pressed again
      if (down) { this.padDown.add(i); this.usingPad = true; } else this.padDown.delete(i);
      const playing = this.enabled, turn = PAD_ROLLS[i]; if (!down) this._up('pad' + i); if (turn && playing && this.rolls) { if (down) this._down('pad' + i, turn); continue; }
      const command = (playing ? PAD_COMMANDS : PAD_MENU)[i]; if (!playing && NAV.includes(command)) continue; // read above, with the stick
      if (command) this.onCommand(command, down);
      else if (PAD_CONTROLS[i] && down && playing) this._down('pad' + i, PAD_CONTROLS[i]);
    }
  }
  _trigger(source, control, v) { if (v > 0.45) this._down(source, control); else if (v < 0.3) this._up(source); }

  /** Controls for one fixed physics step. The same object is reused every time. */
  nextStep() {
    const s = this.step, sim = this._sim, seen = this._seen, q = this.queue; s.pressed.clear(); s.released.clear(); seen.clear();
    // replay queued changes in order, at most one per control and step, so a quick tap is a press and then a release
    let i = 0;
    for (; i < q.length && !seen.has(q[i]); i += 2) {
      seen.add(q[i]);
      if (q[i + 1]) { sim.add(q[i]); s.pressed.add(q[i]); } else { sim.delete(q[i]); s.released.add(q[i]); }
    }
    if (i) q.splice(0, i);
    const a = this.axes, on = (c) => (sim.has(c) ? 1 : 0);
    s.moveX = clamp1(on('right') - on('left') + a.x); s.moveY = clamp1(on('up') - on('down') + a.y);
    s.jump = sim.has('jump'); s.boost = sim.has('boost'); s.sink = sim.has('sink'); s.brake = sim.has('brake'); s.action = sim.has('action');
    s.boostAmount = a.boost > 0 ? a.boost : on('boost'); s.brakeAmount = a.brake > 0 ? a.brake : on('brake');
    return s;
  }
  dispose() { clearTimeout(this._retry); this._off.forEach((f) => f()); }
}

/** A blank step, for settling a pose or scripting the physics. */
export const blankStep = () => ({ moveX: 0, moveY: 0, jump: false, boost: false, sink: false, brake: false, action: false, suit: false, boostAmount: 0, brakeAmount: 0, lookX: 0, lookY: 0, wheel: 0, pressed: new Set(), released: new Set() });
