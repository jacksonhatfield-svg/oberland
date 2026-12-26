// The page for riding together: your name, the room, who else is in it and how to reach them.
import { roomName } from '../net/wire.js';
import { newRoomName } from '../together.js';
import { arm, el, put, row } from './dom.js';
import { far } from './bearing.js';
import './together.css';

const SAYS = { connecting: 'Finding the room', retry: 'The connection dropped. Trying again', full: 'That room is full: sixteen are riding in it', refused: 'The room could not be reached. Try again in a while' };
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const field = (label, most, hint) => { const i = el('input', 'entry'); Object.assign(i, { type: 'text', maxLength: most, placeholder: hint, autocomplete: 'off', spellcheck: false, enterKeyHint: 'go' }); i.setAttribute('autocapitalize', 'off'); return { input: i, row: row(label, i) }; };

export class TogetherScreen {
  constructor(ui) {
    this.ui = ui; const g = ui.game, t = () => g.together;
    this.name = field('Your name', 16, 'Rider'); this.code = field('Room', 24, 'eiger-42'); this.said = el('p', 'said'); this.said.setAttribute('role', 'status');
    this.join = arm('Join the room', () => this._join(this.code.input.value), { cls: 'join' }); this.fresh = arm('Start a new room', () => this._join(newRoomName()), { size: 's' });
    this.room = el('b'); this.copy = arm('Copy the link', () => this._copy(), { cls: 'copy' }); this.out = arm('Leave the room', () => { t().leave(); this.code.input.focus({ preventScroll: true }); }, { size: 's', left: true });
    this.riders = el('ul', 'riders'); this.count = el('h3'); this.primary = arm('Back', () => ui.back(), { key: 'Esc|B', left: true });
    this.name.input.addEventListener('change', () => t().setName(this.name.input.value)); this.code.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.join.click(); } }); this.name.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); (this.code.row.hidden ? this.copy : this.code.input).focus({ preventScroll: true }); } });
    this.head = el('p'); this.inRoom = row('Room', this.room); this.inRoom.classList.add('in-room');
    this.root = el('section', 'screen together paper', el('div', 'framed', el('header', '', el('h2', '', 'Ride together'), this.head), el('div', 'columns',
      el('div', '', el('h3', '', 'You'), this.name.row, this.code.row, this.inRoom, this.said, el('div', 'do', this.join, this.fresh, this.copy, this.out)),
      el('div', '', this.count, this.riders, (this.how = el('div', 'how', el('p', '', 'Everyone who joins the same room rides in the same valley, at the same time of day and in the same weather.'), el('p', '', 'Choose a room name and tell your friends, or join and send them the link. A room holds sixteen riders.'))))), this.primary));
    this.root.setAttribute('aria-label', 'Ride together'); g.events.on('together', () => { if (!this.root.hidden) this.refresh(); });
  }
  _join(text) {
    const t = this.ui.game.together, code = roomName(text); t.setName(this.name.input.value); if (!code) { put(this.said, 'A room name needs two letters or more'); this.code.input.focus({ preventScroll: true }); return; }
    this.code.input.value = code; this.moved = true; t.join(code); this.refresh(); // focus follows once the room answers
  }
  async _copy() {
    const link = this.ui.game.together.link; let ok = false; try { await navigator.clipboard.writeText(link); ok = true; } catch { const i = el('input'); i.value = link; this.root.append(i); i.select(); try { ok = document.execCommand('copy'); } catch { /* no clipboard at all */ } i.remove(); this.copy.focus({ preventScroll: true }); }
    this.copy.note.textContent = ok ? 'Copied' : 'Could not copy'; clearTimeout(this.copied); this.copied = setTimeout(() => { this.copy.note.textContent = ''; }, 2400);
  }
  /** Bring the page up to date with the room. */
  refresh() {
    const t = this.ui.game.together, s = t.status, on = s === 'in', busy = s === 'connecting' || s === 'retry', held = on || busy;
    this.code.row.hidden = this.join.hidden = this.fresh.hidden = held; this.inRoom.hidden = this.out.hidden = !held; this.copy.hidden = !on; put(this.room, t.code); put(this.head, on ? `Room ${t.code}` : 'Up to sixteen riders in one valley');
    if (s !== this.was) { this.was = s; put(this.said, SAYS[s] || ''); if (this.moved && on) { this.moved = false; this.copy.focus({ preventScroll: true }); } }
    const list = on ? t.roster() : []; this.how.hidden = on && list.length > 0; this.riders.hidden = !list.length; put(this.count, !on ? 'How it works' : list.length ? `${list.length + 1} in the room` : 'Nobody else yet');
    const at = document.activeElement, kept = at?.closest?.('.riders') ? at.peer : null; this.riders.replaceChildren(...list.map((r) => {
      const dot = el('i'); dot.style.background = hex(r.colour); const go = arm('Go to', () => { if (t.goTo(r.peer)) this.ui.game.play(); }, { size: 's' }); go.peer = r.peer; go.disabled = r.far == null; go.setAttribute('aria-label', `Go to ${r.name}`);
      return el('li', '', dot, el('div', '', el('b', '', r.name), el('span', '', [r.doing, r.where].filter(Boolean).join(', '))), el('span', 'far', r.far == null ? '' : far(r.far)), go);
    })); if (kept) [...this.riders.querySelectorAll('button')].find((b) => b.peer === kept)?.focus({ preventScroll: true });
  }
  layout() {}
  show() { const t = this.ui.game.together; this.name.input.value = t.name; if (!this.code.input.value) this.code.input.value = t.code; this.was = null; this.refresh(); clearInterval(this.tick); this.tick = setInterval(() => { if (t.on) this.refresh(); }, 1500); return t.on ? this.copy : this.name.input.value ? this.code.input : this.name.input; }
  hide() { clearInterval(this.tick); const t = this.ui.game.together; t?.setName(this.name.input.value); }
}
