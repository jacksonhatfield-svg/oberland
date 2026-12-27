// Controls, drawn: a keyboard with what each key does written on it, and the same for a gamepad. There is one sheet for each way of getting
// about, because the same keys mean different things on skis, in the air and in the suit. Yellow keys belong to the sheet that is open,
// white ones do the same everywhere. H opens it from the ride; so does Settings.
import { SPORTS } from '../sports/index.js';
import { arm, cap, called, choice, el, gear } from './dom.js';
import './controls.css';

/** What every key does on every sheet. A label has to fit on a key: two short words at most. */
const ALWAYS = { Esc: 'Pause', R: 'Rewind', M: 'Map', J: 'Stamps', H: 'Keys', O: 'Photo', P: 'Own eyes', K: 'Look back', T: 'Later', N: 'Sound' };
const STEER = { A: 'Left', D: 'Right' }, ROLL = { Q: 'Roll left', E: 'Roll right' };
/** The sheets. `keys`: key → label; `pad`: the same by button; `tips`: [keys, what is worth knowing], in the order they are needed. */
const VIEWS = [
  { id: 'ski', name: 'Ski', keys: { A: 'Carve left', D: 'Carve right', W: 'Push', S: 'Brake', Space: 'Jump', Shift: 'Boost', E: 'Use', F: 'Open suit' },
    pad: { LS: 'Carve · up to push, down to brake', A: 'Jump', RT: 'Boost', LT: 'Brake', X: 'Use', B: 'Open suit' },
    tips: [[['A', 'D'], 'Carve: long turns keep your speed and fill Flow'], [['Space'], 'Hold to crouch, let go to jump. A longer hold jumps higher'], [['Shift'], 'Boost uses up Flow, which turns and tricks fill'], [['R'], 'After a fall, winds back a few seconds. Hold it to start again']] },
  { id: 'board', name: 'Snowboard', keys: { A: 'Carve left', D: 'Carve right', W: 'Push', S: 'Brake', Q: 'Drift', Space: 'Ollie', Shift: 'Boost', E: 'Use', F: 'Open suit' },
    pad: { LS: 'Carve · up to push, down to brake', A: 'Ollie', RT: 'Boost', LT: 'Drift', X: 'Use', B: 'Open suit' },
    tips: [[['A', 'D'], 'Carve: long turns keep your speed and fill Flow'], [['Space'], 'Hold to crouch, let go to ollie. A longer hold goes higher'], [['Q'], 'Drift: throws the board across the slope'], [['R'], 'After a fall, winds back a few seconds. Hold it to start again']] },
  { id: 'air', name: 'In the air', keys: { W: 'Front flip', S: 'Back flip', A: 'Spin left', D: 'Spin right', E: 'Grab', F: 'Open suit', Space: 'Parachute' },
    pad: { LS: 'Flip and spin', X: 'Grab', B: 'Open suit', A: 'Parachute' },
    tips: [[['W', 'S'], 'Flip'], [['A', 'D'], 'Spin'], [['E'], 'Grab, and let go before you land'], [['F'], 'Opens the wingsuit off a cliff or a big jump'], [['Space'], 'In the suit, opens the parachute']] },
  { id: 'wingsuit', name: 'Wingsuit', keys: { W: 'Dive', S: 'Lift', A: 'Bank left', D: 'Bank right', C: 'Back flip', Shift: 'Boost', Space: 'Parachute', E: 'Chute' },
    pad: { LS: 'Dive, lift and bank', B: 'Back flip', RT: 'Boost', A: 'Parachute', X: 'Parachute' },
    tips: [[['Space'], 'On the edge of a cliff, jumps off'], [['W'], 'Dive for speed'], [['S'], 'Lifts, and slows you down'], [['C'], 'Back flip. Held with a dive it is a front flip, with a bank a barrel roll'], [['Space'], 'Parachute: open it while there is still air under you']] },
  { id: 'superman', name: 'Fly', keys: { W: 'Fly', S: 'Back', ...STEER, Space: 'Up', C: 'Down', Shift: 'Boost', ...ROLL },
    pad: { LS: 'Fly where you look', A: 'Up', B: 'Down', RT: 'Boost', LB: 'Roll left', RB: 'Roll right' },
    tips: [[['W'], 'Flies where you look'], [['Space'], 'Up'], [['C'], 'Down'], [['Shift'], 'Boost'], [['Q|LB', 'E|RB'], 'Barrel roll']] },
  { id: 'supersonic', name: 'Supersonic', keys: { W: 'Fly', S: 'Stop', ...STEER, Space: 'Take off', C: 'Down', Shift: 'Faster', ...ROLL },
    pad: { LS: 'Fly where you look', A: 'Take off', B: 'Down', RT: 'Faster', LB: 'Roll left', RB: 'Roll right' },
    tips: [[['Space'], 'Tap to lift off. Hold, then let go, to launch'], [['W'], 'Flies where you look'], [['Shift'], 'Faster than sound'], [['S'], 'Stops in the air'], [['Q|LB', 'E|RB'], 'Barrel roll']] },
  { id: 'pogo', name: 'Pogo', keys: { W: 'Lean', S: 'Lean', A: 'Lean', D: 'Lean', Space: 'Bounce', Shift: 'Big bounce' },
    pad: { LS: 'Lean', A: 'Bounce', RT: 'Big bounce' },
    tips: [[['Space'], 'Tap as you touch down to bounce higher'], [['Shift'], 'Spends Flow on a huge bounce'], [['W', 'S'], 'When high, flip'], [['A', 'D'], 'When high, spin']] },
  { id: 'walk', name: 'On foot', keys: { W: 'Walk', S: 'Back', ...STEER, Shift: 'Run', Space: 'Jump', E: 'Use', F: 'Open suit' },
    pad: { LS: 'Walk', A: 'Jump', RT: 'Run', X: 'Use', B: 'Open suit' },
    tips: [[['E'], 'Lifts, trains, seats, shops and start posts: walk up and press it'], [['Shift'], 'Run'], [['F'], 'Off a cliff, opens the wingsuit'], [['8'], 'The ski shop, from anywhere']] },
];
/** What a gamepad does on every sheet; a sheet's own labels come on top. On a flyer the shoulders roll instead of changing sport. */
const PAD_ALWAYS = { RS: 'Look · press for a photo', Y: 'Map', View: 'Rewind', Menu: 'Pause', LB: 'Previous sport', RB: 'Next sport', DPAD: 'Up: own eyes · down: look back' };

/** The keyboard, row by row: [key, width in keys]. A key without a name is only there so that the rest sit where the hands expect them; null is a space. */
const ROWS = [
  [['Esc', 1.25], [null, 13.5]],
  [['', 1], ...'12345678'.split('').map((k) => [k, 1]), ['9', 1], ['0', 1], ['', 1], ['', 1], ['', 1.75]],
  [['', 1.5], ...'QWERTYUIOP'.split('').map((k) => [k, 1]), ['', 1], ['', 1], ['', 1.25]],
  [['', 1.75], ...'ASDFGHJKL'.split('').map((k) => [k, 1]), ['', 1], ['', 1], ['', 2]],
  [['Shift', 2.25], ...'ZXCVBNM'.split('').map((k) => [k, 1]), ['', 1], ['', 1], ['', 1], ['', 2.5]],
  [['', 1.5], ['', 1.25], ['', 1.25], ['Space', 6.5], ['', 1.25], ['', 1.25], ['', 1.75]],
];
const SPORT_OF = Object.fromEntries([...SPORTS.map((s) => [s.key, s]), ['8', { id: 'shop', name: 'Ski shop' }]]);

const svg = (html, cls, box) => { const t = document.createElement('template'); t.innerHTML = `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${html}</svg>`; return t.content.firstChild; };
const MOUSE = '<rect x="6" y="6" width="88" height="148" rx="44"/><path d="M6 62h88M50 6v56"/><rect x="43" y="22" width="14" height="28" rx="7" class="wheel"/>';
/** The gamepad as drawn: where each control is, how big, which side its label is on and at what height: [x, y, radius, side, label y]. */
const SPOT = { LT: [396, 62, 0, -1, 62], LB: [396, 100, 0, -1, 100], View: [468, 176, 9, -1, 138], LS: [402, 190, 26, -1, 190], DPAD: [452, 262, 24, -1, 262], RT: [604, 62, 0, 1, 62], RB: [604, 100, 0, 1, 100], Menu: [532, 176, 9, 1, 138], Y: [604, 164, 13, 1, 164], B: [628, 190, 13, 1, 190], A: [604, 216, 13, 1, 216], X: [580, 190, 13, 1, 244], RS: [548, 262, 26, 1, 272] };
const EDGE = 236, SHELL = 'M392 118h216c40 0 62 26 74 70l24 96c9 36-5 60-30 60-22 0-34-14-48-34l-22-32H394l-22 32c-14 20-26 34-48 34-25 0-39-24-30-60l24-96c12-44 34-70 74-70z';

export class Controls {
  constructor(ui) {
    this.ui = ui; this.view = VIEWS[0]; this.primary = arm('Back', () => ui.back(), { key: 'Esc|B', left: true });
    this.tabs = choice(VIEWS.map((v) => [v.id, v.name]), (id) => this._set(id)); this.tabs.control.classList.add('sheets'); this.tabs.control.setAttribute('aria-label', 'Controls for');
    this.keys = new Map(); this.board = el('div', 'keyboard', ...ROWS.map((row) => el('div', 'keyrow', ...row.map(([k, w]) => this._key(k, w))))); this.board.setAttribute('role', 'img');
    this.mouse = el('div', 'mouse', svg(MOUSE, '', '0 0 100 160'), el('p', '', el('b', '', 'Mouse'), 'Look around'), el('p', '', el('b', '', 'Wheel'), 'Nearer, further'));
    this.padBox = el('div', 'gamepad'); this.padBox.setAttribute('role', 'img'); this.tips = el('ul', 'tips');
    this.swatches = el('p', 'swatches', el('i', 'key own'), el('span', '', 'On this sheet'), el('i', 'key all'), el('span', '', 'Everywhere'), el('span', 'by-keys', '1 to 7 change sport, 8 is the ski shop'), el('span', 'by-keys opens', cap('H'), el('span', '', 'opens this while you ride')));
    this.root = el('section', 'screen keys controls paper', el('div', 'framed', el('header', '', el('h2', '', 'Controls'), this.tabs.control), el('div', 'drawn', this.board, this.mouse, this.padBox), this.swatches, this.tips, this.primary)); this.root.setAttribute('aria-label', 'Controls');
  }
  _key(k, w) {
    const sport = SPORT_OF[k], key = el('div', `key${k ? '' : k === null ? ' gap' : ' none'}`, k ? el('kbd', '', k) : null, sport ? gear(sport.id) : null, el('span')); key.style.flex = `${w} ${w} 0`;
    if (k) this.keys.set(k, key); if (sport) { key.classList.add('all', 'sport'); key.lastChild.textContent = sport.name; } return key;
  }
  _set(id) {
    const v = (this.view = VIEWS.find((q) => q.id === id) || VIEWS[0]), pad = this.ui.game.input?.pad; this.tabs.set(v.id);
    for (const [k, key] of this.keys) { if (SPORT_OF[k]) { key.classList.toggle('now', SPORT_OF[k].id === v.id); continue; } const mine = v.keys[k], text = mine || ALWAYS[k] || ''; key.classList.toggle('own', !!mine); key.classList.toggle('all', !mine && !!ALWAYS[k]); key.classList.toggle('idle', !text); key.lastChild.textContent = text; }
    this.board.setAttribute('aria-label', `Keyboard: ${Object.entries({ ...ALWAYS, ...v.keys }).map(([k, does]) => `${k}, ${does}`).join('; ')}`);
    this.tips.replaceChildren(...v.tips.map(([caps, text]) => el('li', '', el('span', 'caps', ...caps.map(cap)), el('span', '', text)))); this.padKind = undefined; this.ui.label(pad);
  }
  /** The interface says which gamepad is in use, if any: the buttons on the drawing take its names. */
  relabel(pad) { if (pad !== this.padKind) this._pad(this.view, pad); }
  /** The gamepad, with a line from each control to what it does on this sheet. */
  _pad(v, pad) {
    this.padKind = pad;
    const does = { ...PAD_ALWAYS, ...v.pad }, mine = (b) => (v.pad[b] ? ' own' : ''), name = (b) => called(b === 'LS' ? 'L' : b === 'RS' ? 'R' : b, pad === 'sony' ? 'sony' : 'pad');
    const letter = (b) => (b === 'DPAD' || b === 'View' || b === 'Menu' ? '' : `<text class="on" x="${SPOT[b][0]}" y="${SPOT[b][1] + 5}">${name(b)}</text>`);
    const drawn = (b) => { const [x, y, r] = SPOT[b]; return (b === 'DPAD' ? `<path class="btn${mine(b)}" d="M443 238h18v15h15v18h-15v15h-18v-15h-15v-18h15z"/>` : r > 9 ? `<circle class="btn${mine(b)}" cx="${x}" cy="${y}" r="${r}"/>` : r ? `<rect class="btn${mine(b)}" x="${x - 17}" y="${y - 9}" width="34" height="18" rx="9"/>` : `<rect class="btn${mine(b)}" x="${x - 38}" y="${y - 13}" width="76" height="26" rx="9"/>`) + letter(b); };
    const lead = (b) => { const [x, y, r, side, ly] = SPOT[b], to = 500 + side * (500 - EDGE), reach = r || 13, across = Math.abs(ly - y) < reach * 0.8, from = across ? x + side * (r ? Math.sqrt(reach * reach - (ly - y) ** 2) : 38) : x;
      return `<path class="lead" d="${across ? `M${from.toFixed(1)} ${ly}` : `M${x} ${y + Math.sign(ly - y) * reach}V${ly}`}H${to}"/><text class="does${mine(b)}" x="${to + side * 10}" y="${ly + 5}" text-anchor="${side < 0 ? 'end' : 'start'}">${does[b] || ''}</text>`; };
    this.padBox.replaceChildren(svg(`<path class="shell" d="${SHELL}"/>${Object.keys(SPOT).map(lead).join('')}${Object.keys(SPOT).map(drawn).join('')}`, '', '0 0 1000 360'));
    this.padBox.setAttribute('aria-label', `Gamepad: ${Object.entries(does).map(([b, d]) => `${b === 'DPAD' ? 'D-pad' : b}, ${d}`).join('; ')}`);
  }
  layout() {}
  /** Opens on the sheet for what the rider is doing now. */
  show() { const p = this.ui.game.player, id = this.ui.game.sport?.id; this._set((id === 'ski' || id === 'board') && p && !p.onGround && (p.air || 0) > 0.6 ? 'air' : id); return this.primary; }
  hide() {}
}
