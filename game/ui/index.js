// The whole interface: loading sheet, title, riding plates, pause, map, settings, results, photo and messages.
// It shows what the game is doing and calls back into it; main.js decides what happens.
import { PLACES } from '../places.js';
import { LINE, LIP } from '../run/course.js';
import { Prefs } from './prefs.js';
import { Loading } from './loading.js';
import { Run } from './run.js';
import { Hud } from './hud.js';
import { Title, Pause, Sports, Credits, Result, photoTips } from './screens.js';
import { Controls } from './controls.js';
import { Journal } from './journal.js';
import { Shop } from './shop.js';
import { Settings } from './settings.js';
import { MapScreen } from './map.js';
import { TogetherScreen } from './together.js';
import { SheetStore } from './sheet/store.js';
import { collectNames } from './sheet/names.js';
import { measure } from './layout.js';
import { arm, el, labelKeys, metres } from './dom.js';

const FONTS = ['16px "Oberland Sheet"', 'italic 16px "Oberland Sheet"', '16px "Oberland Plate"', '700 16px "Oberland Plate"'];
const ARROWS = { ArrowUp: 'menuUp', ArrowDown: 'menuDown', ArrowLeft: 'menuLeft', ArrowRight: 'menuRight' };

const GREET = 5; // seconds the sports stand on their post the first time
export class Ui {
  constructor(host, game) {
    this.game = game; this.settings = game.settings = new Prefs(game); this.store = new SheetStore(); this.loading = Loading.on(host); this.muted = false; this.from = 'title'; this.sub = null; this.screen = null;
    this.root = el('div', 'ui'); this.root.dataset.state = 'loading'; host.insertBefore(this.root, this.loading.root); this.run = new Run(game); this.hud = new Hud(this.root, game);
    this.screens = { title: new Title(this), paused: new Pause(this), map: new MapScreen(this), sports: new Sports(this), settings: new Settings(this), keys: new Controls(this), credits: new Credits(this), stamps: new Journal(this), result: new Result(this), shop: new Shop(this), together: new TogetherScreen(this) };
    for (const s of Object.values(this.screens)) { s.root.hidden = true; this.root.append(s.root); }
    this.root.append(photoTips()); this.message = el('div', 'screen message paper'); this.message.setAttribute('role', 'alertdialog'); this.message.hidden = true; this.root.append(this.message);
    game.events.on('line', (r) => setTimeout(() => { if (r.id === 'descent' && this.hud.ofRun.ends) return; game.pause(); this.screens.result.set(r); this.open('result'); })); // after the physics step that finished it
    game.events.on('run', (r) => { if (r.what === 'start') { if (this.hud.switchT === GREET) { this.greeted = false; this.greet = true; } this.hud.switchT = 0; } if (this.greet && (r.what === 'finish' || r.what === 'abort')) this._greet(); });
    this.off = []; const on = (t, ev, fn) => { t.addEventListener(ev, fn); this.off.push(() => t.removeEventListener(ev, fn)); };
    on(window, 'resize', () => this.layout()); on(window, 'keydown', (e) => this._key(e));
    this.layout(); Promise.all(FONTS.map((f) => document.fonts.load(f))).then(() => { for (const s of Object.values(this.screens)) if (s.sheet) { s.sheet.lettering = null; s.sheet.invalidate(); } });
  }
  layout() { const m = measure(innerWidth, innerHeight); this.root.style.setProperty('--u', m.u); this.root.classList.toggle('small', m.small); for (const s of Object.values(this.screens)) s.layout(m); }

  // --- loading and failure
  /** Lift the loading sheet. Behind it lies the title's, at the same scale; it waits a moment for that one to be drawn. */
  reveal(film) { if (film) return this.loading.fade(); let done = false; const lift = () => { if (!done) { done = true; this.loading.finish(this.game.scripted); setTimeout(() => this.screens.map.warm(), 600); } }; if (this.game.scripted) return lift(); this.screens.title.drawn = lift; setTimeout(lift, 2500); }
  /** A full page with one button. Resolves when it is pressed. */
  ask(title, detail, button) {
    if (this.game.state === 'loading' && !this.loading.gone) return this.loading.ask(title, detail, button);
    this.loading.root.classList.add('behind'); const press = button ? arm(button, () => { this.message.hidden = true; this.loading.root.classList.remove('behind'); this.answer?.(); }) : null; this.message.replaceChildren(el('div', 'framed', el('h2', '', title), el('p', '', detail), press)); this.message.setAttribute('aria-label', title); this.message.hidden = false; press?.focus({ preventScroll: true });
    return new Promise((r) => { this.answer = r; });
  }
  closeMessage() { if (this.loading.failed) this.loading.resume(); this.message.hidden = true; this.loading.root.classList.remove('behind'); }

  // --- states
  setState(state) {
    const was = this.root.dataset.state; if (state === 'map') { this.from = was; this.game.explore?.lessons.learn('map'); } this.root.dataset.state = state; this.hud.root.inert = true; this.sub = null; document.activeElement?.blur?.();
    if (state === 'title' && was === 'intro') setTimeout(() => this.screens.map.warm(), 1200);
    if (state === 'playing') { this.loading.finish(true); if (!this.greeted) { if (this.game.run?.on) this.greet = true; else this._greet(); } }
    this._put(this.screens[state] || null, state === 'playing' && (was === 'title' || was === 'map' || was === 'loading'));
  }
  /** The first time out, show what the number keys do; after the run, if that comes first, which has enough on the screen as it is. */
  _greet() { this.greeted = true; this.greet = false; this.hud.switchT = GREET; }
  /** Swap screens. Leaving a sheet for the valley pulls it up and away; everything else is a cut, with the arms swinging in. */
  _put(next, pull) {
    const last = this.screen; if (last === next) return; this.screen = next;
    if (last) { last.hide(); if (pull && !matchMedia('(prefers-reduced-motion: reduce)').matches) { last.root.classList.add('away'); setTimeout(() => { last.root.classList.remove('away'); if (this.screen !== last) last.root.hidden = true; }, 240); } else last.root.hidden = true; }
    if (next) { next.root.classList.remove('away'); next.root.hidden = false; const first = next.show(); this.label(this.game.input?.pad); first?.focus({ preventScroll: true }); }
  }
  /** Open a screen that belongs to the interface alone: sports, settings, keys or a result. */
  open(name) { this.under ||= []; if (!this.sub) this.under.length = 0; this.under.push([this.sub, document.activeElement]); this.sub = name; this._put(this.screens[name]); }
  /** One step back within the interface. False when there was nothing of its own to close, or the screen says `back = true`, so the game should act. */
  back() { if (!this.sub || this.sub === 'result' || this.screens[this.sub].back === true) return false; const [sub, from] = this.under.pop(); this.sub = sub; if (!sub && this.fromRide) { this.fromRide = false; if (this.game.state === 'paused') { this.game.play(); return true; } } this._put(this.screens[sub || this.game.state] || null); if (this.screen?.root.contains(from)) from.focus({ preventScroll: true }); return true; }
  closeMap() { this.game.closeMap(); }
  start() { this.game.run.start(); this.game.play(); }
  leave() { const g = this.game; this.setContinue(g.nearest?.name || `${metres(g.player.pos.y)} up`); g.toTitle(); }
  photo() { this.game.openPhoto(); }
  /** True while paper covers the whole picture and the valley need not be drawn. */
  get covers() { return !!this.screen && this.screen.root.classList.contains('paper') && !this.screen.root.classList.contains('away'); }

  // --- what the game tells it
  /** Name the place a saved visit goes on from. */
  setContinue(place, loaded) { this.screens.title.setContinue(place, this.game.sport?.id, loaded); }
  setMuted(m) { this.muted = m; this.screens.settings.refresh(); }
  setSport(id) { this.hud.sport(id, this.game.state === 'playing'); }
  atShop() { this.hud.atShop(); }
  toast(text, ms) { this.hud.toast(text, ms ? ms / 1000 : undefined); }
  offerRewind() { this.hud.crashT = 5; }
  setHold(f) { this.hud.setHold(f); }
  /** Give the sheet its survey data the first time; after that, tell it where the snow lies now. */
  buildMapImage(data, terrain) { if (this.store.worker) return this.store.setSnow(terrain.snowLine); this.store.load(data, terrain); const names = collectNames(PLACES, data.features), race = LINE.slice(0, -9); names.unshift({ kind: 'water', id: 'run', loose: true, text: 'To Lauterbrunnen', parts: [{ p: race.map(([x, z]) => [x, z]), len: LIP }], size: 17 }); for (const s of Object.values(this.screens)) if (s.sheet) s.sheet.names = s === this.screens.map ? names : names.slice(1); this.screens.title.show(); }
  redrawMap() { this.store.setSnow(this.game.terrain.snowLine); }
  unit(kmh) { const mph = this.settings.get('units') === 'mph'; return `${Math.round(kmh * (mph ? 0.621371 : 1))} ${mph ? 'mph' : 'km/h'}`; }
  update(dt) { this.run.update(dt); this.hud.update(dt); }

  // --- moving around without a mouse
  /** Name every key, everywhere, the way it is called on what is in the player's hands: false for keys, or the kind of gamepad. */
  label(pad) { this.root.classList.toggle('pad', !!pad); labelKeys(this.root, pad); this.screens?.keys.relabel(pad); }
  _key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return; if (this.root.classList.contains('pad')) this.label(false); const typing = e.target instanceof HTMLInputElement && e.target.type === 'text'; if ((e.code === 'KeyJ' || e.code === 'KeyH') && !e.repeat && !typing) return this._peek(e.code === 'KeyJ' ? 'stamps' : 'keys'); if (!this.screen) return; this.screen.key?.(e);
    if (ARROWS[e.key]) this._arrow(e); else if (this.sub === 'sports') this.screens.sports.arms.find((a) => a.key === e.key)?.click(); else if (this.sub === 'result' && e.code === 'KeyR') this.screens.result.again.click();
  }
  /** J opens the stamp book from anywhere and H the controls, and the same key closes them again. Opened from the ride, any way of closing them leads straight back to it: see `back`. */
  _peek(name) { const g = this.game; if (this.sub === name) return void this.back(); if (this.sub || !['playing', 'paused', 'title', 'map'].includes(g.state) || !this.message.hidden) return; this.fromRide = g.state === 'playing'; if (this.fromRide) g.pause(); if (name === 'keys') g.explore?.lessons.learn('keys'); this.open(name); }
  _arrow(e) { const at = document.activeElement, sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight'; if (sideways && at instanceof HTMLInputElement) return; e.preventDefault(); this._move(ARROWS[e.key]); }
  /** Commands from the gamepad: menuUp, menuDown, menuLeft, menuRight and menuOk. */
  nav(cmd) {
    const pad = this.game.input.pad; if (pad && !this.root.classList.contains('pad')) this.label(pad); const at = document.activeElement; if (cmd === 'menuOk') return at && at !== document.body ? at.click() : this._move('menuDown');
    if (cmd === 'menuLeft' || cmd === 'menuRight') {
      const by = cmd === 'menuRight' ? 1 : -1; if (at?.type === 'range') { by > 0 ? at.stepUp(2) : at.stepDown(2); at.dispatchEvent(new Event('input')); return; } if (at?.step instanceof Function) return at.step(by * 3);
      if (at?.type === 'radio') { const all = [...at.closest('.choice').querySelectorAll('input:enabled')], next = all[all.indexOf(at) + by]; if (next) { next.focus(); next.click(); } return; }
    }
    this._move(cmd);
  }
  /** Focus whatever lies in that direction, nearest and straightest first. */
  _move(cmd) {
    const root = this.message.hidden ? this.screen?.root : this.message; if (!root) return; const at = document.activeElement, own = at?.closest?.('.choice');
    const all = [...root.querySelectorAll('button, input, a')].filter((e) => !e.disabled && !e.closest('[hidden]') && !e.classList.contains('out') && (e.type !== 'radio' || e.checked) && !(own && own.contains(e))); if (!root.contains(at)) return all[0]?.focus({ preventScroll: true });
    const mid = (e) => (e.closest('.choice') || e).getBoundingClientRect(), a = mid(at), dx = cmd === 'menuRight' ? 1 : cmd === 'menuLeft' ? -1 : 0, dy = cmd === 'menuDown' ? 1 : cmd === 'menuUp' ? -1 : 0; let best = null, least = Infinity;
    for (const e of all) {
      if (e === at) continue; const b = mid(e), x = (b.left + b.right - a.left - a.right) / 2, y = (b.top + b.bottom - a.top - a.bottom) / 2, ahead = x * dx + y * dy; if (ahead < 4) continue;
      // things that overlap sideways are in line, however different their widths
      const gap = dy ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom), off = Math.abs(dy ? x : y), score = ahead + gap * 3 + off * 0.35; if (score < least) { least = score; best = e; }
    }
    best?.focus({ preventScroll: true }); best?.scrollIntoView?.({ block: 'nearest' });
  }
  dispose() { this.off.forEach((f) => f()); this.loading.finish(true); this.screens.map.hide(); this.screens.title.hide(); this.store.dispose(); this.root.remove(); }
}
