// Caving. This is all of it that loads with the game: where the mouths are, the prompt beside one, and the few hooks by
// which a cave borrows the frame loop. The caves themselves, and everything that draws and sounds them, arrive only when
// one is entered and are let go on the way out.
import { SITES } from './sites.js';
import { load, save } from '../settings.js';
import { arm, cap, el, labelKeys } from '../ui/dom.js';

const KEPT = new Set(['pause', 'map', 'mute', 'cancel', 'padLost']); // what the keys still do underground; the rest belong to the valley
const CSS = `
.cave-veil { position: absolute; inset: 0; pointer-events: none; opacity: 0; background: #000; transition: opacity 0.4s linear; }
.ride.caving > :not(.toast, .low, .cave-name), .ride.caving .main, .ride.caving .keys-plate, .ride.caving .prompt { display: none; }
.pause .cave-leave:not([hidden]) + .leave { margin-top: 0; }
.cave-hint { position: absolute; left: 0; bottom: 0; box-sizing: border-box; height: calc(38px * var(--r)); display: flex; align-items: center; gap: calc(7px * var(--r)); padding: 0 calc(11.2px * var(--r)) 0 calc(7px * var(--r)); white-space: nowrap;
  background: #111; border: 1px solid rgba(250, 248, 241, 0.22); color: rgba(250, 248, 241, 0.7); font: 400 max(14px, calc(14px * var(--r))) / 1.3 'Oberland Plate', sans-serif; opacity: 0; transition: opacity 0.3s; }
.cave-hint.on { opacity: 1; } .cave-hint.bare { padding-left: calc(11.2px * var(--r)); } .cave-hint .cap { background: #ffcb05; border-color: #ffcb05; color: #111; }
.cave-name { position: absolute; left: 50%; top: 48%; translate: -50% -50%; display: flex; align-items: baseline; gap: 14px; color: #faf8f1; white-space: nowrap; opacity: 0; transition: opacity 1.4s; }
.cave-name.on { opacity: 0.6; } .cave-name b { font: italic 400 calc(56px * var(--u, 1)) / 1.07 'Oberland Sheet', serif; } .cave-name span { font: 400 calc(17px * var(--u, 1)) / 1.3 'Oberland Plate', sans-serif; }
.pin.cave i { inset: 5px; rotate: none; background: none; border: 0; } .pin.cave svg { display: block; width: 20px; height: 20px; }
.pin.cave span { position: absolute; left: 29px; top: 6.5px; font: italic 400 15px / 17px 'Oberland Sheet', serif; color: #111; white-space: nowrap; text-shadow: 0 0 3px #faf8f1, 0 0 3px #faf8f1, 0 0 2px #faf8f1; pointer-events: none; }`;
const SIGN = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M1 32h11V18a8 8 0 0 1 16 0v14h11" fill="none" stroke="#FAF8F1" stroke-width="10" stroke-linejoin="round"/><path d="M12 32V18a8 8 0 0 1 16 0v14z" fill="#FAF8F1"/><path d="M4 32h8V18a8 8 0 0 1 16 0v14h8" fill="none" stroke="#111" stroke-width="4"/></svg>';
const NEAR = 450; // metres from a mouth at which its rock is put in the valley

export class Caves {
  constructor(game, kit) {
    this.game = game; this.kit = kit; this.session = null; this.busy = false; this.sites = SITES;
    try { this.found = JSON.parse(load('caves') || '{}'); } catch { this.found = {}; }
    // anything that moves the walker somewhere else (the map, a new run, another sport) ends the visit at once
    this.turn = 0; // counts every time the walker is moved or changed from outside, so a cave still loading knows it is no longer wanted
    for (const type of ['spawn', 'rewind', 'sport']) game.events.on(type, () => { if (!this.moving) { this.turn++; this.abort(); } });
    game.events.on('restored', () => this.abort()); // the graphics card came back without what the cave had drawn on it: out to the mouth, and in again fresh
    if (typeof document === 'undefined') return;
    document.head.append(el('style', '', CSS)); this.veil = el('div', 'cave-veil'); kit.renderer.domElement.after(this.veil);
    const paused = game.hud.screens?.paused, ride = game.hud.hud;
    this.arm = arm('Leave the cave', () => { this.leave(); game.play(); }, { note: 'back to daylight', left: true, cls: 'leave cave-leave' }); this.arm.hidden = true; paused?.root.querySelector('.leave')?.before(this.arm);
    this.hintEl = el('div', 'cave-hint'); ride.prompt.parentElement.append(this.hintEl); this.nameEl = el('div', 'cave-name', el('b'), el('span')); ride.root.append(this.nameEl);
    this.mouths = new Map(); this.pinned = new Set(); this.lookT = 0;
  }
  /** Found caves are drawn on the map sheet; the others are for finding. */
  _pin(site) {
    const map = this.game.hud.screens?.map; if (!map?._pin || this.pinned.has(site.id) || !this.found[site.id]) return; this.pinned.add(site.id);
    const b = map._pin({ id: site.id, name: site.name, x: site.x, z: site.z }, 'spot', `${site.name}, cave`); b.classList.add('cave'); b.firstChild.innerHTML = SIGN; b.append(el('span', '', site.name)); map.field.prepend(b); map.pins.push(b);
  }
  /** One line at the foot of the picture, in the dark plate drawn for caves; nothing when `text` is empty. */
  hint(key, text) {
    if (text === this.hinted) return; this.hinted = text; const h = this.hintEl; h.classList.toggle('on', !!text); if (!text) return;
    h.replaceChildren(...(key ? [cap(key)] : []), text); h.classList.toggle('bare', !key); labelKeys(h, this.game.input.pad);
  }
  /** The name of the cave, for a few seconds on the way in. */
  title(name, metres) { const n = this.nameEl; n.firstChild.textContent = name; n.lastChild.textContent = `${Math.round(metres)} m`; n.classList.add('on'); clearTimeout(this.nameT); this.nameT = setTimeout(() => n.classList.remove('on'), 3200); }
  get inside() { return !!this.session?.inside; }

  /** Keys and buttons that would act on the valley are swallowed while underground. */
  takes(name) { return (this.inside || this.busy) && !KEPT.has(name) && !name.startsWith('menu'); }

  /** Once per physics step in the valley, after everything else that listens for E: the prompt at a mouth, and going in. */
  step(player, inp) {
    const g = this.game; if (this.busy || this.session) return;
    if (this._begin()) return;
    if ((this.lookT -= 1) < 0) { this.lookT = 120; this._dress(player); }
    if (g.sport?.id !== 'walk' || !player.onGround || g.run?.on) return; // on foot, and not in the middle of the run
    let near = null, door = null; // a cave may have more mouths than one: the others are found from inside first
    for (const s of this.sites) for (const d of [s, ...(s.doors || [])]) if (Math.hypot(player.pos.x - d.x, player.pos.z - d.z) < (d.reach || s.reach)) { near = s; door = d === s ? null : d; }
    if (!near || g.explore.prompt || g.transit?.prompt || g.village?.prompt) return;
    g.explore.prompt = { id: 'cave', key: 'E', text: 'Enter the cave', note: this.found[near.id] ? near.name : '' };
    if (inp.pressed.has('action')) this.enter(near, door);
  }

  /** Stands the rock of each mouth in the valley once a walker is near enough to see it, and marks found caves on the map. */
  _dress(player) {
    for (const s of this.sites) {
      this._pin(s);
      for (const d of [s, ...(s.doors || [])]) {
        const key = `${s.id} ${d.x} ${d.z}`; if (this.mouths.has(key) || Math.hypot(player.pos.x - d.x, player.pos.z - d.z) > NEAR) continue; this.mouths.set(key, null);
        import('./mouth.js').then(({ buildMouth }) => { const m = buildMouth(d, this.game.terrain); this.mouths.set(key, m); this.kit.scene.add(m); }).catch((err) => console.error(err));
      }
    }
  }

  /** Once per rendered frame. True while a cave has the picture, and the valley's own frame is to be skipped. */
  /**
   * `?cave=<id>` starts at that mouth, for trying one out. On the title the way there is Continue, named for the cave: Start is the run
   * from the top of the mountain. True on the one call that moves the walker.
   */
  _begin() {
    if (this.start !== undefined) return false; const g = this.game, id = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('cave'), to = (this.start = this.sites.find((s) => s.id === id) || null);
    if (!to) return false; g.setSport('walk'); g.travelTo(to.x, to.z, undefined, to.yaw); if (g.state === 'title') g.hud.setContinue(to.name); return true;
  }
  frame(dt, raw, look, running) {
    if (this.start === undefined && this.game.state === 'title') this._begin();
    const s = this.session; if (!s?.inside) return false;
    if (this.game.state === 'title' || this.game.state === 'photo' || this.game.state === 'intro') { this.abort(); return false; }
    s.frame(dt, raw, look, running && !this.busy); return true;
  }

  _fade(to, colour, ms) { const v = this.veil; if (!v) return Promise.resolve(); v.style.transitionDuration = `${ms}ms`; if (colour) v.style.background = colour; v.style.opacity = to; return new Promise((r) => setTimeout(r, ms + 30)); }

  async enter(site, door) {
    if (this.busy || this.session) return; const g = this.game, turn = this.turn; this.busy = true; g.paused = true; g.input.releaseAll(); let s = null; // nothing held on the way in goes on acting in the valley
    try {
      const [{ Session }, mod] = await Promise.all([import('./runtime.js'), site.load(), this._fade(1, '#000', 380)]);
      s = new Session(g, this.kit, site, mod.default, door); await s.build();
      if (turn !== this.turn) { s.dispose(); s = null; } // the walker went somewhere else while the cave was being made
      else {
        this.session = s; s.enter(); if (this.arm) this.arm.hidden = false;
        if (!this.found[site.id]) { this.found[site.id] = new Date().toISOString().slice(0, 10); save('caves', JSON.stringify(this.found)); g.events.emit('cave', { id: site.id, name: site.name, found: true }); }
        this.title(site.name, g.player.pos.y);
      }
    } catch (err) { console.error(err); this.session = null; try { s?.dispose(); } catch (e) { console.error(e); } g.hud.toast('The cave could not be opened'); }
    finally { g.paused = false; this.busy = false; this._fade(0, null, 900); }
  }

  /** Out: by the way the caver has just walked out of (`exit`, from the cave's own list), or from the pause menu back to where they came in. A white-out, as eyes meet daylight. */
  async leave(exit) {
    const s = this.session, g = this.game; if (!s || this.busy) return; this.busy = true;
    try {
      await this._fade(1, '#f4f6f8', 420);
      const site = s.door || s.site; this.abort(); this.moving = true; // out by the mouth one came in by, unless the cave has brought one somewhere else
      const to = exit?.to || (exit && s.door ? { x: s.site.x, z: s.site.z, yaw: s.site.yaw + Math.PI } : null); // walked out somewhere other than where the walker was left standing
      if (to) g.travelTo(to.x, to.z, undefined, to.yaw); else { g.player.yaw = site.yaw + Math.PI; g.player.vel.set(0, 0, 0); g.chase.yaw = g.player.yaw; g.chase.pitch = 0.1; g.chase.snap(g.view); }
    } catch (err) { console.error(err); }
    finally { this.moving = false; this.busy = false; this._fade(0, null, 1300); }
  }
  /** Ends the visit where it stands, without moving anyone. */
  abort() { const s = this.session; if (!s) return; this.session = null; if (this.arm) this.arm.hidden = true; this.hint('', ''); try { s.dispose(); } catch (err) { console.error(err); } }
}
