// Building blocks of the interface: signpost arms, plates, key caps, sliders and choices, and numbers that change without layout.
export const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k != null) e.append(k); return e; };
export const metres = (m) => `${Math.round(m)} m`;
export const points = (n) => (n < 10000 ? String(Math.round(n)) : Math.round(n).toLocaleString('en-GB'));
export const length = (m) => (m < 995 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

const GEAR = {
  walk: '<path d="M12 4h12v14.5c3.6 1.7 8 2.6 11 4.3 1.6.9 2.2 2.4 2.2 4.2H12z"/><path d="M11 29h26.4v2.6h-2.2v2.4h-3.4v-2.4h-3v2.4h-3.4v-2.4h-3V34H11z"/>',
  ski: '<path d="M6.2 9.6 9 6.8l25 25h1.2l2.4-2.2 1.6 1.6-3.4 3.6h-3z" transform="translate(-1.5 .5)"/><path d="M33.8 9.6 31 6.8l-25 25H4.8l-2.4-2.2L.8 31.2l3.4 3.6h3z" transform="translate(1.5 .5)"/>',
  board: '<path d="M29.5 3.6c3.3-3.3 10.2 3.6 6.9 6.9L10.5 36.4c-3.3 3.3-10.2-3.6-6.9-6.9z"/><path d="M21.6 11.8l6.6 6.6M11.8 21.6l6.6 6.6" class="cut"/>',
  wingsuit: '<circle cx="20" cy="6.4" r="3.2"/><path d="M17.5 10.5h5l16 3v2.6L27 25l5.5 11.5h-3.2l-9.3-8-9.3 8H7.5L13 25 1.5 16.1v-2.6z"/>',
  superman: '<path d="M1 14.5C7 11 13 11.5 18.5 16.8c.8-3.3 2.6-5.4 5.4-6.2l3.6.9-2.7 1.5c-.3 1.3-.2 2.4.2 3.5 4.5-4 9-5.3 14.5-3.5-5.3.9-8.5 3.6-10.5 8-1.7 3.7-4.5 5.7-8.5 6.1l-4.2 5.4-2.7-.8 1.6-6.4C12.5 19.5 8 15.6 1 14.5z"/>',
  shop: '<path d="M5 5h30l3 10a4.5 4.5 0 0 1-8.7 1.2 4.7 4.7 0 0 1-9.3 0 4.7 4.7 0 0 1-9.3 0A4.5 4.5 0 0 1 2 15z"/><path d="M6 23h28v13H22V26h-7v10H6z"/>',
  supersonic: '<path d="M38.500 7.500 27 12.500l-6-1.500c-1.200-.3-2.300.1-3 1l-2 2.700L1.500 25.500v2.700l15.700-7.400 3 1.700-6.700 7.300-9 4.200.900 2.500 10.600-4 10.300-9.500c1.300-1.200 1.300-3-.1-4.100l-1.800-1.400 5.200-2 9.700-5.800z"/><circle cx="25.500" cy="7.300" r="3.100"/><path d="M30.500 3.500c4 .8 7 3 8.500 6.500M33 25c3.500-2.500 5.700-6 6.300-10.500" class="wire"/>',
  pogo: '<path d="M10 5h20v3.4h-8.2V22H27v3.4h-5.2v1.4h-3.6v-1.4H13V22h5.2V8.4H10z"/><path d="M15.5 28.5l9 1.7-9 1.9 9 1.9" class="wire"/><path d="M18.2 34.5h3.6V39h-3.6z"/>',
};
function gear(id) { const t = document.createElement('template'); t.innerHTML = `<svg class="gear" viewBox="0 0 40 40" aria-hidden="true">${GEAR[id] || ''}</svg>`; return t.content.firstChild; }

const PAD = { Esc: 'Menu', Space: 'A', Enter: 'A', Shift: 'RT', Q: 'LT', E: 'X', C: 'B', F: 'B', R: 'View', M: 'Y', O: 'RS press', P: 'D-pad up', K: 'D-pad down', W: 'LS', S: 'LS', A: 'LS', D: 'LS', Mouse: 'RS', Click: 'RS' };
const SONY = { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', 'LB RB': 'L1 R1', LT: 'L2', RT: 'R2', LS: 'L', RS: 'R', 'RS press': 'R3', Menu: 'Options', View: 'Create' };
/** What a gamepad calls `key`, or '' when it has no button for it. `pad` is false, 'pad' or 'sony'. */
const called = (b, pad) => (pad === 'sony' ? SONY[b] || b : b), button = (key, pad) => called(PAD[key] || '', pad);
/** A key cap. It names the gamepad button instead while one is in use: see `labelKeys`. 'Q|LB' gives a button of its own. */
export function cap(key) { const [text, pad] = key.split('|'), k = el('kbd', 'cap', text); k.dataset.key = text; if (pad != null) k.dataset.pad = pad; return k; }
export function labelKeys(root, pad) {
  for (const k of root.querySelectorAll('.cap')) {
    const { key, pad: own } = k.dataset, text = pad ? (own != null ? called(own, pad) : button(key, pad)) : key, before = k.previousElementSibling;
    if (k.textContent !== text) k.textContent = text; k.hidden = !!pad && (!text || (!!before?.matches('.cap') && !before.hidden && before.textContent === text));
  }
}
/** The same for keys named inside a sentence: 'Space to stand up', 'Shift: go faster'. */
export const wording = (text, pad) => (pad ? text.replace(/\b(Space|Shift|Enter|Q|E)\b(?= to |:)/g, (key) => button(key, pad)) : text);

/** One arm of a signpost: the only kind of button there is. `size` is l, m or s; `left` points it the other way. */
export function arm(label, press, { note, key, icon, size = 'm', left = false, cls = '' } = {}) {
  const b = el('button', `arm arm-${size}${left ? ' left' : ''} ${cls}`, el('i', 'tip white'), el('i', 'tip red'), el('i', 'tip white'), el('i', 'tip face')); b.type = 'button';
  b.label = el('b', '', label); b.note = el('span', 'note', note || ''); b.append(el('span', 'on', key ? cap(key) : null, icon ? gear(icon) : null, b.label, b.note));
  b.addEventListener('click', press); b.addEventListener('pointermove', () => { if (document.activeElement !== b) b.focus({ preventScroll: true }); }); return b;
}
/** The white plate at the top of a post: a place and its height. */
export function namePlate() { const name = el('b'), height = el('span'); const p = el('div', 'plate name', name, height); p.set = (n, h) => { name.textContent = n; height.textContent = h == null ? '' : metres(h); }; return p; }
export function post(...arms) { const p = el('div', 'post', el('i', 'pole'), ...arms); arms.forEach((a, i) => a.style.setProperty('--i', i)); return p; }

export function row(label, control, value) { const id = `f${++row.n}`, text = el('span', 'row-label', label); text.id = id; control.setAttribute('aria-labelledby', id); return el('div', 'row', text, control, value); }
row.n = 0;
export function slider({ min = 0, max = 100, step = 1, show, input }) {
  const i = el('input', 'scale'), out = el('output', 'value'); Object.assign(i, { type: 'range', min, max, step });
  const paint = () => { const t = show(+i.value); out.textContent = t; i.setAttribute('aria-valuetext', t); };
  i.addEventListener('input', () => { paint(); input(+i.value); }); return { control: i, value: out, set(v) { i.value = v; paint(); } };
}
/** A few options side by side. `options` is [[value, text], …]. */
export function choice(options, change) {
  const name = `c${++choice.n}`, box = el('div', 'choice'); box.setAttribute('role', 'radiogroup'); const inputs = options.map(([value, text]) => {
    const i = el('input'); Object.assign(i, { type: 'radio', name }); i.addEventListener('change', () => change(value)); box.append(el('label', '', i, el('span', '', text))); return [value, i];
  });
  return { control: box, set(v) { for (const [value, i] of inputs) i.checked = value === v; } };
}
choice.n = 0;

/** A right-aligned number whose digits are columns moved by transforms: changing it costs no layout and touches only what changed. */
export class Digits {
  constructor(n, zeros = false) { this.zeros = zeros; this.el = el('span', 'digits'); this.el.setAttribute('aria-hidden', 'true'); this.cells = Array.from({ length: n }, () => { const c = el('i', '', '0123456789'.split('').join('\n')); this.el.append(el('span', '', c)); return c; }); this.now = new Array(n).fill(-1); this.value = null; }
  set(value) {
    value = Math.max(0, Math.round(value)); if (value === this.value) return; this.value = value;
    for (let i = this.cells.length - 1, v = value, first = true; i >= 0; i--, first = false) {
      const d = v > 0 || first || this.zeros ? v % 10 : -2; v = Math.floor(v / 10); if (d === this.now[i]) continue;
      const s = this.cells[i].style; if (d < 0) s.opacity = 0; else { if (this.now[i] < 0) s.opacity = 1; s.transform = `translateY(${d * -10}%)`; } this.now[i] = d;
    }
  }
}
/** Write text only when it is different. */
export function put(node, text) { if (node._text !== text) { node._text = text; node.textContent = text; } }
export function flag(node, name, on) { if (node[`_${name}`] !== on) { node[`_${name}`] = on; node.classList.toggle(name, on); } }
