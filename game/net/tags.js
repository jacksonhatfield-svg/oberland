// A name over every other rider, and how far off they are once that is more than a few turns away. Moved by transforms alone.
import * as THREE from 'three';
import { el, flag, put } from '../ui/dom.js';
import { far } from '../ui/bearing.js';
import './tags.css';

const HEAD = 2.25, WITH_DISTANCE = 60, TEXT_EVERY = 0.3, TALL = 26, // metres above the feet; metres from which the distance is said; seconds between rewordings; the height of a tag in pixels
  _p = new THREE.Vector3();
const DOING = { train: 'on the train', cabin: 'in the cable car', chair: 'on the chairlift', seat: 'at the bar', bus: 'on the bus' };
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

export class Tags {
  constructor(host) { this.root = el('div', 'tags'); this.root.setAttribute('aria-hidden', 'true'); host.append(this.root); this.textT = 0; }
  _tag(peer) { if (peer.tag) return peer.tag; const dot = el('i'), name = el('b'), note = el('span'), root = el('div', 'tag', dot, name, note); this.root.append(root); return (peer.tag = { root, dot, name, note }); }
  remove(peer) { peer.tag?.root.remove(); peer.tag = null; }
  /** `w` and `h` are the size of the picture in CSS pixels; `me` is where the player is. Where two names would lie on each other, the nearer rider keeps theirs. */
  update(dt, peers, camera, w, h, me, show) {
    const words = (this.textT -= dt) <= 0, list = (this.near ||= []), kept = (this.kept ||= []); if (words) this.textT = TEXT_EVERY; list.length = kept.length = 0;
    for (const p of peers) {
      const t = this._tag(p), on = show && p.seen && !p.hidden; if (!on) { flag(t.root, 'on', false); continue; }
      _p.copy(p.who.pos); _p.y += HEAD; _p.applyMatrix4(camera.matrixWorldInverse); const ahead = _p.z < -0.5; _p.applyMatrix4(camera.projectionMatrix);
      t.x = (_p.x + 1) / 2 * w; t.y = (1 - _p.y) / 2 * h; t.away = p.who.pos.distanceTo(me); if (ahead && t.x > -40 && t.x < w + 40 && t.y > 0 && t.y < h + 20) list.push(p); else flag(t.root, 'on', false);
    }
    list.sort((a, b) => a.tag.away - b.tag.away);
    for (const p of list) {
      const t = p.tag; if (words || !t.said) { t.said = true; const doing = p.quiet ? 'lost touch' : p.away ? 'paused' : DOING[p.riding] || '', note = [t.away > WITH_DISTANCE ? far(t.away) : '', doing].filter(Boolean).join(', ');
        put(t.name, p.name); put(t.note, note); flag(t.root, 'faint', p.quiet || p.away); t.wide = 26 + (p.name.length + note.length) * 7.5; if (t.colour !== p.colour) { t.colour = p.colour; t.dot.style.background = hex(p.colour); } }
      const half = t.wide / 2 + 3, clear = kept.every((k) => Math.abs(k.x - t.x) > half + k.wide / 2 || Math.abs(k.y - t.y) > TALL); flag(t.root, 'on', clear); if (!clear) continue;
      kept.push(t); t.root.style.transform = `translate(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
  dispose() { this.root.remove(); }
}
