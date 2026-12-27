// What shows while you ride. Plates are small, white and brief; numbers change by moving digits, never by laying out text.
import { SPORTS } from '../sports/index.js';
import { Digits, arm, cap, el, flag, labelKeys, length, metres, namePlate, points, post, put, wording } from './dom.js';
import { RockLine } from './rock.js';
import { RunPlates } from './runPlates.js';
import { stampArt } from './stamps.js';
import { BANNERS } from '../run/course.js';

const MPH = 0.621371, SOUND = 343,  PLACE_FOR = 4, FLOW = new Set(['ski', 'board', 'pogo']), FLYING = new Set(['wingsuit', 'superman', 'supersonic']), ROLL = ['Q|LB', 'E|RB'];
const RIDE_KEYS = {
  walk: [[['Shift'], 'Run'], [['Space'], 'Jump']], ski: [[['A', 'D'], 'Carve'], [['Space'], 'Hold to jump'], [['Shift'], 'Boost'], [['S'], 'Brake']], board: [[['A', 'D'], 'Carve'], [['Space'], 'Hold to jump'], [['Q'], 'Drift']],
  wingsuit: [[['W'], 'Dive'], [['S'], 'Lift'], [['A', 'D'], 'Turn'], [['C'], 'Flip']], superman: [[['W'], 'Go'], [['Space'], 'Climb'], [['Shift'], 'Faster'], [ROLL, 'Barrel roll']], supersonic: [[['Space'], 'Hold, let go to take off'], [['W'], 'Fly'], [['Shift'], 'Faster than sound'], [ROLL, 'Barrel roll']], pogo: [[['Space'], 'Tap as you land'], [['W', 'S'], 'Flip'], [['Shift'], 'Big bounce']],
};
const AIR_KEYS = [[[], 'Press in the air:'], [['W', 'S'], 'Flip'], [['A', 'D'], 'Spin'], [['E'], 'Grab']];
const AGAIN = 'Let go, press again', PLATES = 3, STAMP_FOR = 3.4; // plates at once, and seconds a new stamp stays
const TIMES = 2; // how often each set of keys is shown before it is taken as known

/** The arms of the post beside the ride, in the order of their keys: one for each sport, and the ski shop. */
export const onPost = (make, shop) => [...SPORTS.map((s) => [s.key, make(s)]), ['8', shop]].sort((a, b) => a[0] - b[0]).map(([, a]) => a);

export class Hud {
  constructor(host, game) {
    this.game = game; this.known = {};
    this.place = namePlate(); this.speed = new Digits(4); this.unit = el('span', 'unit', 'km/h'); this.flow = new Digits(3); this.bar = el('i', 'fill'); this.agl = new Digits(4);
    this.flowCell = el('div', 'cell flow', el('div', '', (this.flowName = el('span', '', 'Flow')), this.flow.el), el('div', 'bar', this.bar, el('i', 'ticks')));
    this.machText = el('b'); this.machNote = el('span'); this.machBar = el('i', 'fill'); this.soundCell = el('div', 'cell sound gone', el('div', '', this.machText, this.machNote), el('div', 'bar', this.machBar, el('i', 'barrier')));
    this.aglCell = el('div', 'cell agl', el('div', '', this.agl.el, el('span', 'unit', 'm')), el('span', '', 'above ground'));
    this.down = new Digits(4); this.downBar = el('i', 'fill'); this.downCell = el('div', 'cell flow down gone', el('div', '', el('span', '', 'Descent'), this.down.el, el('span', 'unit', 'm')), el('div', 'bar', this.downBar));
    this.wayName = el('span'); this.wayLeft = el('b'); this.wayBar = el('i', 'fill'); this.wayCell = el('div', 'cell flow ahead gone', el('div', '', this.wayName, this.wayLeft), el('div', 'bar', this.wayBar)); this.total = new Digits(5); this.totalNote = el('span', '', 'Points'); this.totalCell = el('div', 'cell total gone', this.total.el, this.totalNote);
    this.main = el('div', 'plate main', (this.speedCell = el('div', 'cell speed', this.speed.el, this.unit)), this.flowCell, this.soundCell, this.aglCell, this.downCell, this.wayCell, this.totalCell);
    this.rideName = el('b'); this.rideTo = el('span'); this.rideEta = el('b'); this.rideBar = el('i', 'fill'); this.seat = el('div', 'plate main seated gone', el('div', 'cell', this.rideName, this.rideTo), (this.trip = el('div', 'cell flow', el('div', '', this.rideEta), el('div', 'bar', this.rideBar))));
    this.min = new Digits(2); this.sec = new Digits(2, true); this.tenth = new Digits(1); this.gate = el('span'); this.gap = el('b', 'gap'); this.clock = el('div', 'plate clock', el('div', 'digital', this.min.el, ':', this.sec.el, '.', this.tenth.el), (this.aim = el('i', 'aim')), this.gate, this.gap);
    this.stampArt = el('div', 'art'); this.stampNote = el('span'); this.stampBook = el('p', '', cap('J'), ' Stamp book'); this.stamp = el('div', 'plate stamped paper', this.stampArt, this.stampNote, this.stampBook);
    this.promptKey = el('span', 'caps'); this.promptAim = el('i', 'aim'); this.promptText = el('b'); this.promptNote = el('span', 'note'); this.hold = el('i', 'hold'); this.prompt = el('div', 'arm prompt', el('i', 'tip face'), this.hold, el('span', 'on', this.promptKey, this.promptAim, this.promptText, this.promptNote));
    this.keys = el('div', 'plate keys-plate'); this.trickName = el('b'); this.trickPoints = el('span'); this.trickTimes = el('b'); this.trickTotal = el('span'); this.trickMult = el('div', 'times', this.trickTimes, this.trickTotal);
    this.trick = el('div', 'plate trick', el('div', 'did', this.trickName, this.trickPoints), this.trickMult); this.toastEl = el('div', 'plate toast'); this.toastEl.setAttribute('role', 'status'); this.fps = el('div', 'plate fps');
    this.arms = onPost((s) => { const a = arm(s.name, () => {}, { key: s.key, icon: s.id, size: 's', left: true }); a.sport = s.id; return a; }, (this.shop = arm('Ski shop', () => {}, { key: '8', icon: 'shop', size: 's', left: true }))); this.switch = post(...this.arms); this.switch.classList.add('switch');
    this.nook = el('div', 'nook'); // the corner for a small map
    this.root = el('div', 'ride', this.place, this.clock, this.stamp, this.trick, this.toastEl, el('div', 'low', this.main, this.seat, el('div', 'say', this.prompt, this.keys)), this.switch, this.nook, this.fps); this.root.inert = true;
    this.rock = new RockLine(this.root, game); this.ofRun = new RunPlates(game); this.root.append(this.ofRun.card, this.ofRun.done, (this.side = el('div', 'wayback')));
    this.side.innerHTML = '<svg viewBox="0 0 120 60">' + [0, 1, 2].map((i) => `<path d="M${18 + i * 32} 12l18 18-18 18"/>`).join('') + '</svg>'; host.append(this.root);
    this.placeT = this.toastT = this.trickT = this.keysT = this.crashT = this.switchT = this.lipT = this.freeT = this.promptT = this.stampT = this.gapT = 0; this.lips = this.stales = 3; this.wants = null; this.nearId = null; this.frames = this.framesT = 0; this.slow = 0;
    const on = (type, fn) => game.events.on(type, fn);
    on('spawn', () => { this.nearId = this.nearAt = null; this.crashT = 0; }); on('crash', () => { this.crashT = 5; this.trickT = 0; }); on('rewind', () => { this.crashT = 0; });
    on('trick', (t) => { if (t.name) this.did(t.again ? `${t.name}, ${t.again + 1}${['nd', 'rd'][t.again - 1] || 'th'} time` : t.name, t.got ?? t.points); });
    on('land', (l) => { if (l.chute) this.toast(l.impact > 7 ? 'Hard landing' : l.clean === false ? 'Landed' : 'Down safely'); });
    on('link', () => { const got = this._newest(); if (this.trickT > 0.9) this.after = ['Sport linked', got]; else this.did('Sport linked', got); }); // a flip off the cliff is not hidden by the suit that ends it
    on('skimmed', ({ points: n, near }) => this.did(`${near} m from the rock`, n));
    on('low', () => this.toast('Too low to flip')); on('late', () => this.toast('Too close to the ground', 1.1));
    on('exit', () => this._teach('wingsuit', RIDE_KEYS.wingsuit, 5.5));
    on('near', (n) => { if (n.kind !== 'rock' && this.trickT < 0.8) this.did('Near miss', this._newest()); });
    on('gate', (g) => { if (g.missed) this._gap('Missed, 3 seconds', true); else if (g.delta != null) this._gap(`${g.delta < 0 ? '−' : '+'}${Math.abs(g.delta).toFixed(1)}`, g.delta > 0); });
    on('stamp', ({ stamp }) => this._found(stamp));
    on('boost', (b) => flag(this.flowCell, 'spending', b.on)); on('setting', () => this.settings()); this.settings();
  }
  /** How far behind or ahead of your best, at the gate just passed. */
  _gap(text, late) { put(this.gap, text); flag(this.gap, 'late', late); flag(this.gap, 'on', true); this.gapT = 2.2; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.gap.animate([{ transform: 'translateY(-60%)' }, { transform: 'none' }], { duration: 130, easing: 'ease-out' }); }
  /** A card drops in, and the stamp comes down on it hard. */
  _found(s) {
    const { game: g } = this, all = g.explore.stamps; this.stampArt.innerHTML = stampArt(s, (x, z) => g.terrain.height(x, z)); const got = all.filter((q) => q.got).length; put(this.stampNote, `${got} of ${all.length} stamps`); flag(this.stampBook, 'gone', got > 1); this.stampT = got > 1 ? STAMP_FOR : STAMP_FOR * 2; if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const turn = `rotate(${(s.x % 13) - 6}deg)`; this.stampArt.animate([{ transform: `scale(2.1) ${turn}`, opacity: 0 }, { transform: `scale(1.7) ${turn}`, opacity: 0.25, offset: 0.55 }, { transform: `scale(0.96) ${turn}`, opacity: 1, offset: 0.8 }, { transform: turn, opacity: 1 }], { duration: 420, delay: 160, fill: 'both', easing: 'ease-in' }); setTimeout(() => { g.audio?.land(7, 0); g.audio?.chime(3); }, 490);
  }
  _newest() { const c = this.game.world.flow?.chain; return c?.length ? c[c.length - 1].points : 0; }
  settings() { const s = this.game.settings; this.mph = s.get('units') === 'mph'; put(this.unit, s.get('units')); this.root.dataset.size = s.get('plateSize'); flag(this.root, 'off', !s.get('plates')); this.showFps = s.get('frameRate'); flag(this.fps, 'on', this.showFps); flag(this.root, 'counts', this.showFps); }

  /** Name something just done, with what it is worth. It goes again in under two seconds. */
  did(name, worth) {
    const flow = this.game.world.flow, times = flow?.multiplier || 1; put(this.trickName, name); put(this.trickPoints, worth ? `+${points(Math.round(worth))}` : '');
    flag(this.trickMult, 'none', times < 2); if (times > 1) { put(this.trickTimes, `×${times}`); put(this.trickTotal, times > (this.times || 1) ? flow.why : ''); } const more = times > (this.times || 1); this.times = times; // why everything counts so many times from here on is said once, as it begins
    this.trickT = more ? 1.6 : 1.2; this._replay(this.trick); // gone as soon as it has been read: a name and a number take a second, the reason for a new multiplier a little longer
  }
  /** Flip a plate over again when its text changes while it is already up. */
  _replay(node) { flag(node, 'on', true); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) node.animate([{ transform: 'perspective(700px) rotateX(-62deg)' }, { transform: 'perspective(700px) rotateX(9deg)', offset: 0.7 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' }); }
  toast(text, seconds = 1.8) { if (!text) return; put(this.toastEl, text); this.toastT = seconds; this._replay(this.toastEl); }

  sport(id, playing) {
    const s = SPORTS.find((q) => q.id === id); this.id = id; this.keysT = 0; this.rock.reset(); this.lipT = 0; if (!s) return;
    flag(this.flowCell, 'gone', !FLOW.has(id)); flag(this.aglCell, 'gone', !FLYING.has(id) || id === 'supersonic'); flag(this.soundCell, 'gone', id !== 'supersonic');
    for (const a of this.arms) flag(a, 'is', a.sport === id); flag(this.speedCell, 'wide', id === 'supersonic'); if (playing && !(this.game.run?.on && id === 'wingsuit')) this.switchT = 1.2;
    if (id !== 'wingsuit' || this.game.player.mode !== 'ground') this._teach(id, RIDE_KEYS[id], id === 'supersonic' ? 7 : 5.5); // on a cliff edge the only thing to know is how to jump
  }
  /** Key 8 is on the same post as the sports. */
  atShop() { for (const a of this.arms) flag(a, 'is', a === this.shop); this.switchT = 2.2; }
  _teach(id, keys, seconds) {
    if (!keys || (this.known[id] || 0) >= TIMES || ((id === 'ski' || id === 'board') && this.game.explore?.lessons.basics === false && !this.game.scripted)) return; // the first runs are taught one thing at a time instead
    this.known[id] = (this.known[id] || 0) + 1; this.keysT = seconds;
    this.keys.replaceChildren(...keys.map(([caps, does]) => el('span', '', ...caps.map(cap), el('span', '', does)))); labelKeys(this.keys, this.game.input.pad);
  }
  /** The one thing worth pressing right now, if any. */
  _wanted(p, dt) {
    const mode = p.mode, { input, world } = this.game;
    if (this.game.run?.track.fell) return this.game.run.prompt; // three seconds back would only be the same fall
    if (this.crashT > 0) return ['R', 'Rewind', 'hold to start again'];
    if (p.prompt === 'canopy') return ['Space', 'Open the parachute'];
    if (p.prompt === 'wingsuit') return ['F', 'Open the wingsuit'];
    if (mode === 'chute' && world.agl < 12) return ['S', 'Slow down to land'];
    if (!p.onGround && p.stale > 0.2 && p.landIn > 0.9 && this.stales > 0) return [p.stuck, AGAIN, p.stuck === 'A' || p.stuck === 'D' ? 'to spin' : 'to flip'];
    const { transit, village, explore, run } = this.game, lost = run?.on && run.track.offer, way = run?.prompt, near = transit?.prompt || village?.prompt || (explore?.lesson?.over && !lost && !(way?.to?.far >= 0) && this.ofRun.on !== 'done' ? explore.lesson : null) || way || explore?.prompt; if (near) return near; // riding tail first comes before where to go, except on the last metres to the cliff: what comes there stays on the screen
    if (p.onGround && (p.charge || 0) > 0.5 && this.lips > 0) { this.lipT = 0.2; return ['Space', 'Let go to jump', 'or hold it to the lip']; }
    if (this.lipT > 0 && (this.lipT -= dt) <= 0) this.lips--;
    if (p.parked && p.onGround && p.restT > 1.2) return ['W', 'Push off'];
    if (this.id === 'wingsuit' && mode === 'ground' && this.edgeT > 0 && this.ofRun.on !== 'done') return ['Space', 'Jump off an edge'];
    if (explore?.lesson && this.ofRun.on !== 'done' && !(explore.lesson.to && (this.keysT > 0 || run?.on))) return explore.lesson; // the way somewhere can wait until the keys have been read
    return this.freeT > 1.5 && this.keysT <= 0 ? ['Click', 'Look around'] : null;
  }
  _say(want, dt) {
    const { pad } = this.game.input, text = want ? want.text || want[1] : null, to = want?.to, note = !want ? '' : to ? this._toward(to) : this._worded(want.note ?? want[2] ?? '', pad); if (want && text === this.saying) put(this.promptNote, note);
    if (text !== this.saying) { // a wish has to last a moment before it is shown, and then stays long enough to read
      this.askT = (this.asked === text ? this.askT : 0) + dt; this.asked = text; this.promptT -= dt; if (this.saying === AGAIN && !want && this.promptT > -1) { this.promptT = -2; this.stales--; } /* it goes the moment it is done, or the ground is there */ if (this.askT < 0.12 || (this.promptT > 0 && !want)) return;
      this.saying = text; if (want) { this.promptT = 0.7; put(this.promptText, text); put(this.promptNote, note); flag(this.prompt, 'toward', !!to && !want.key); flag(this.prompt, 'both', !!to && !!want.key); flag(this.prompt, 'lesson', !to && typeof want.when === 'function'); this.promptKey.replaceChildren(...(to && !want.key ? [] : [cap(want.key || want[0]), want.key2 ? cap(want.key2) : ''])); labelKeys(this.prompt, pad); }
      flag(this.prompt, 'on', !!want);
    } else { this.asked = text; this.askT = 0; this.promptT -= dt; }
  }
  /** How far to the speed of sound, on a scale where every tenfold is as long as the last; past it, how many times over. */
  _sound(ms) {
    const past = ms >= SOUND, v = ms * 3.6 * (this.mph ? MPH : 1), step = past ? Math.round((ms / SOUND) * 10) : -Math.round(((SOUND * 3.6 * (this.mph ? MPH : 1)) - v) / 10); if (step === this._step && this.mph === this._stepMph) return; this._step = step; this._stepMph = this.mph;
    put(this.machText, past ? `Mach ${(step / 10).toFixed(1)}` : 'Below sound'); put(this.machNote, past ? `${((ms / 1000) * (this.mph ? MPH : 1)).toFixed(2)} ${this.mph ? 'miles' : 'km'}/s` : `${Math.max(0, -step * 10)} to go`); flag(this.soundCell, 'past', past); this.machBar.style.transform = `scaleX(${Math.max(0, Math.min(1, Math.log(Math.max(ms * 3.6, 50) / 50) / Math.log(100))).toFixed(3)})`;
  }
  _worded(note, pad) { if (note !== this._note || pad !== this._notePad) { this._note = note; this._notePad = pad; this._noteText = wording(note, pad); } return this._noteText; }
  /** Point the arrow on the prompt at a place, as the camera sees it, and say how far it is. */
  _toward({ x, z, far }) { // `far`: how far it is, where that is not the way to the place pointed at
    const p = this.game.player.pos, d = Math.max(10, Math.round((far ?? Math.hypot(x - p.x, z - p.z)) / 10) * 10); this._point(this.promptAim, x, z); if (d !== this._far) { this._far = d; this._farText = length(d); } return this._farText;
  }
  _point(node, x, z) { const p = this.game.player.pos, turn = Math.round((this.game.chase.yaw - Math.atan2(x - p.x, z - p.z)) * 14.324); if (turn !== node._turn) { node._turn = turn; node.style.rotate = `${turn * 4}deg`; } }
  /** A board at the edge of the picture, like those in the bends, for somebody who has the way back beside or behind him. */
  _side(to) { let turn = 0; if (to) { const p = this.game.player.pos; turn = this.game.chase.yaw - Math.atan2(to.x - p.x, to.z - p.z); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); } const on = Math.abs(turn) > (this.sideOn ? 0.55 : 0.7); this.sideOn = on; flag(this.side, 'on', on); if (on) flag(this.side, 'left', turn < 0); }
  setHold(f) { if (f !== this._hold) { this._hold = f; this.hold.style.transform = `scaleX(${f})`; if (f > 0) this.crashT = Math.max(this.crashT, 0.3); } }

  /** Let a plate be seen if there is room left for it. They are asked in order of importance. */
  _show(node, want) { const on = want && this.room > 0; if (on) this.room--; flag(node, 'on', on); }
  /** In a cabin, on a chair or on a train: its name, where it is going and how long that takes, instead of the speed. */
  _riding(r) {
    flag(this.seat, 'gone', !r); flag(this.main, 'gone', !!r); if (!r) return; put(this.rideName, r.name || ''); put(this.rideTo, r.to ? `to ${r.to}` : ''); flag(this.trip, 'gone', !r.to); if (!r.to) return; this.rideBar.style.transform = `scaleX(${Math.max(0, Math.min(1, r.progress || 0)).toFixed(3)})`;
    const s = Math.max(0, Math.ceil(r.eta || 0)); if (s !== this._eta) { this._eta = s; put(this.rideEta, s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`); }
  }
  /** How far it still is to the edge or the meadow while the run is on, and what it has brought so far. */
  _way(run, p) {
    const on = !!run?.on; flag(this.wayCell, 'gone', !on); flag(this.totalCell, 'gone', !on); if (!on) { flag(this.root, 'under', false); if (this._times > 1) { this._times = 1; put(this.totalNote, 'Points'); } return; } const { name, left, part } = run.track.ahead(p), to = Math.round(left / 10) * 10, f = Math.round(part * 200) / 200; put(this.wayName, name); if (to !== this._to) { this._to = to; put(this.wayLeft, length(to)); } if (f !== this._part) { this._part = f; this.wayBar.style.transform = `scaleX(${f})`; }
    this.total.set(Math.min(99999, run.points)); const times = this.game.world.flow.multiplier; if (times !== this._times) { const was = this._times; this._times = times; put(this.totalNote, times > 1 ? `Points ×${times}` : 'Points'); if (times < 2) this.times = 1; if (was > 1 && times < 2) this.toast(`×${was} is over: ${this.crashT > 4 ? 'lost in the fall' : 'no new move in time'}`, 2.4); } // it never goes without a word
    flag(this.root, 'under', !run.track.flown && BANNERS.some(([at]) => at - run.track.s < 12 && at - run.track.s > -1)); // for the moment a banner fills the top of the picture, what is said there is said below it; once the rider is under it, it is out of the picture and the plates are back at the top
  }
  /** The clock of a timed line, or how far The Descent has come. */
  _line(x, dt) {
    const run = x?.run; this.timing = !!run; const fall = !run && !this.game.run?.on && x?.descent; flag(this.downCell, 'gone', !fall); if (fall) { this.down.set(fall.drop); const f = Math.round(fall.progress * 200) / 200; if (f !== this._down) { this._down = f; this.downBar.style.transform = `scaleX(${f})`; } }
    if (!run) { this.gapT = 0; flag(this.gap, 'on', false); return; } const t = Math.floor(run.time * 10 + 1e-6); this.min.set(Math.floor(t / 600)); this.sec.set(Math.floor(t / 10) % 60); this.tenth.set(t % 10); if (run.next !== this._next) { this._next = run.next; put(this.gate, `Gate ${run.next + 1} of ${x.active.gates.length}`); } if ((this.gapT -= dt) <= 0) flag(this.gap, 'on', false);
    const gate = x.active.gates[run.next]; if (gate) this._point(this.aim, gate[0], gate[1]); // where the next gate is, seen from the camera
  }

  update(dt) {
    const g = this.game, p = g.player, flow = g.world.flow, { pad } = g.input;
    const ms = p.vel.length(), shown = ms * 3.6 * (this.mph ? MPH : 1); this.speed.set(shown < 1000 ? shown : Math.round(shown / 10) * 10); if (this.id === 'supersonic') this._sound(ms);
    if (FLOW.has(this.id)) { const v = Math.round(Math.max(0, Math.min(100, flow?.value || 0))); this.flow.set(v); if (v !== this._fill) { this._fill = v; this.bar.style.transform = `scaleX(${v / 100})`; } flag(this.flowCell, 'short', v < (flow.again ? 25 : 5) && !flow.boosting); const dry = !flow.dry || v > 25 ? 'Flow' : v < 5 ? 'Empty: carve to fill' : 'Low: carve to fill'; if (dry !== this.dry) { this.dry = dry; flag(this.flowCell, 'dry', dry !== 'Flow'); put(this.flowName, dry); } /* Shift is held and nothing is there for it: the bar says so, and what fills it */ }
    if (FLYING.has(this.id)) this.agl.set(p.onGround ? 0 : g.world.agl || 0);
    this.rock.update(dt); this.ofRun.update(dt);

    this._riding(g.world.riding); this._line(g.explore, dt); this._way(g.run, p); this._side(g.run?.on && (g.run.track.flown ? p.mode === 'fly' || p.mode === 'chute' ? (p.mode === 'fly' ? g.run.track.goal : null) : null : g.run.track.lost ? g.run.track.to : null));
    this.crashT -= dt; this.edgeT = this.id === 'wingsuit' && p.mode === 'ground' ? (this.edgeT ?? 0.4) - dt : 0.4; this.freeT = g.input.locked || pad || g.scripted ? 0 : this.freeT + dt;
    if (!p.onGround && (p.air || 0) > 0.45 && (p.landIn || 0) > 0.9 && (this.id === 'ski' || this.id === 'board') && !this.aired) { this.aired = true; this._teach('air', AIR_KEYS, 3); } if (p.onGround && this.aired) { this.aired = false; this.keysT = Math.min(this.keysT, 0.4); }
    if (pad !== this._pad) { this._pad = pad; g.hud.label(pad); }
    { const want = this._wanted(p, dt), l = g.explore?.lessons; if (l) l.covered = !!l.now && want !== l.now; this._say(want, dt); } // a lesson that something more pressing covers has not been offered
    this.keysT -= dt; this.toastT -= dt; this.trickT -= dt; this.stampT -= dt; if (this.ofRun.on !== 'done') this.switchT -= dt; this.placeT -= dt; if (this.after && this.trickT < 0.6) { this.did(...this.after); this.after = null; } const keys = this.keysT > 0 && (!this.saying || !!g.run?.track.flown) && !g.world.riding; flag(this.keys, 'on', keys); flag(this.switch, 'on', this.switchT > 0 && this.stampT <= 0 && this.ofRun.on !== 'done');
    this.room = PLATES - 1 - (this.saying || keys ? 1 : 0); this._show(this.clock, this.timing); this._show(this.stamp, this.stampT > 0); this._show(this.toastEl, this.toastT > 0); this._show(this.trick, this.trickT > 0 && this.stampT <= 0); this._show(this.place, this.placeT > 0 && !this.timing && !this.ofRun.on);
    if (this.showFps) { this.frames++; if ((this.framesT += dt) >= 0.5) { put(this.fps, `${Math.round(this.frames / this.framesT)} frames a second`); this.frames = this.framesT = 0; } }
    if ((this.slow -= dt) > 0) return; this.slow = 0.25; const near = g.nearest;
    if (near && near.id !== this.nearId && (!this.nearAt || Math.hypot(this.nearAt.x - p.pos.x, this.nearAt.z - p.pos.z) > Math.hypot(near.x - p.pos.x, near.z - p.pos.z) + 80)) { this.nearId = near.id; this.nearAt = near; /* not back and forth between two that are equally far */ put(this.place.firstChild, near.name); this.placeT = PLACE_FOR; }
    if (this.placeT > 0) put(this.place.lastChild, metres(p.pos.y));
  }
}
