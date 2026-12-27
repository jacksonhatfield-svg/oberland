// Lettering for the map sheet: which names exist, and where they fit without touching each other.
const SIZE = { murren: 26, lauterbrunnen: 26, wengen: 26, gimmelwald: 18, stechelberg: 18, trummelbach: 18, birg: 18, schiltgrat: 18 };
// Summits whose position and height in the survey match the national map: the survey reads 2756.5, 2472.1 and 2520.7 m there.
const PEAKS = [['Bietenhorn', 2756, 1160, 3784], ['Lauberhorn', 2472, 7522, 2046], ['Tschuggen', 2521, 7640, 1172]];
const MIN_WATER = 700; // metres of named stream before it is worth lettering

export const SERIF = '"Oberland Sheet", serif';

/** Everything that can be lettered, in order of importance. */
export function collectNames(places, features) {
  const out = places.filter((p) => !p.alt).map((p) => ({ kind: 'place', id: p.id, text: p.name, x: p.x, z: p.z, size: SIZE[p.id] || 15 })).sort((a, b) => b.size - a.size);
  for (const [text, height, x, z] of PEAKS) out.push({ kind: 'peak', text: `${text} ${height}`, x, z, size: 15 });
  const streams = new Map();
  for (const w of features.water) if (w.n && !w.poly) { const list = streams.get(w.n) || []; list.push(w.p); streams.set(w.n, list); }
  const water = [];
  for (const [text, parts] of streams) {
    const long = parts.map((p) => { let len = 0; for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return { p, len }; }).sort((a, b) => b.len - a.len);
    const total = long.reduce((a, l) => a + l.len, 0); if (total > MIN_WATER) water.push({ kind: 'water', text, parts: long.filter((l) => l.len > 300), total, size: 15 });
  }
  return out.concat(water.sort((a, b) => b.total - a.total));
}

const hits = (box, taken) => taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);

/**
 * Letter the whole sheet at scale `s` (CSS pixels per metre). Working on all of it, not just the part in view, keeps every
 * name in the same place while the sheet is moved. Returns [{ text, font, x, y, angle, kind }] in CSS pixels from the map's corner.
 * Names keep clear of `marks`, which are points, and of `avoid`, which are [x0, z0, x1, z1] in metres.
 */
export function letter(ctx, names, s, size, { k = 1, only, marks = [], avoid = [] }) {
  const out = [], edge = size * s, taken = marks.map((m) => [m.x * s - 9, m.z * s - 9, m.x * s + 9, m.z * s + 9]).concat(avoid.map((a) => a.map((v) => v * s)));
  const placed = new Map(); // where each stream name already is
  const free = (box) => box[0] > 2 && box[1] > 2 && box[2] < edge - 2 && box[3] < edge - 2 && !hits(box, taken);
  for (const n of names) {
    if (only && !only(n)) continue;
    const px = Math.max(14, n.size * k), font = `${n.kind === 'water' ? 'italic ' : ''}400 ${px}px ${SERIF}`; ctx.font = font;
    const w = ctx.measureText(n.text).width, h = px * 0.8;
    if (n.kind === 'water') { for (const part of n.parts) along(part, w, px, n.text, font, n.loose); continue; }
    const x = n.x * s, y = n.z * s, gap = n.kind === 'peak' ? 11 : 15;
    if (n.kind === 'peak' && hits([x - 6, y - 7, x + 6, y + 5], taken)) continue;
    const spots = (gap) => [[x + gap, y], [x - gap - w, y], [x - w / 2, y - gap - h / 2], [x - w / 2, y + gap + h / 2], [x + gap * 0.6, y - gap - h / 4], [x + gap * 0.6, y + gap + h / 4], [x - gap * 0.6 - w, y - gap - h / 4], [x - gap * 0.6 - w, y + gap + h / 4]];
    for (const [lx, ly] of n.size > 20 ? [...spots(gap), ...spots(gap * 1.7), ...spots(gap * 2.4)] : spots(gap)) { // a village must have its name, however many pins crowd it
      const box = [lx - 4, ly - h / 2 - 3, lx + w + 4, ly + h / 2 + 3]; if (!free(box)) continue;
      taken.push(box); out.push({ text: n.text, font, x: lx + w / 2, y: ly, angle: 0, kind: n.kind, px, mark: n.kind === 'peak' ? [x, y] : null });
      if (n.kind === 'peak') taken.push([x - 6, y - 7, x + 6, y + 5]);
      break;
    }
  }
  return out;

  /** Stream names sit just above a straight enough stretch of the stream, turned with it, and repeat on long ones. */
  function along({ p, len }, w, px, text, font, loose) { // `loose`: it must be named, so a bent stretch will do, and either side of it
    if (len * s < w * 1.5) return;
    const d = [0]; for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const at = (m) => { let i = 1; while (i < d.length - 1 && d[i] < m) i++; const t = (m - d[i - 1]) / (d[i] - d[i - 1] || 1); return [(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t) * s, (p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t) * s]; };
    const span = (w + 8) / s, twins = placed.get(text) || [];
    for (let m = Math.min(len * 0.12, 200); m + span < len; m += 40) for (const side of loose ? [1, -1] : [1]) {
      const a = at(m), b = at(m + span), chord = Math.hypot(b[0] - a[0], b[1] - a[1]); if (chord < w * (loose ? 0.8 : 0.93)) continue;
      let angle = Math.atan2(b[1] - a[1], b[0] - a[0]); if (angle > Math.PI / 2) angle -= Math.PI; else if (angle <= -Math.PI / 2) angle += Math.PI;
      const c = at(m + span / 2), off = px * (loose ? 1.25 : 0.95) * side, x = c[0] + Math.sin(angle) * off, y = c[1] - Math.cos(angle) * off;
      // boxes strung along the text follow a slanted name far better than one box around all of it
      if (twins.some((t) => Math.hypot(t[0] - x, t[1] - y) < 800)) continue;
      const boxes = [], n = Math.max(2, Math.ceil(w / px)); for (let i = 0; i <= n; i++) { const t = (i / n - 0.5) * w, bx = x + Math.cos(angle) * t, by = y + Math.sin(angle) * t; boxes.push([bx - px * 0.5, by - px * 0.5, bx + px * 0.5, by + px * 0.5]); }
      if (!boxes.every(free)) continue;
      taken.push(...boxes); out.push({ text, font, x, y, angle, kind: 'water', px }); twins.push([x, y]); placed.set(text, twins);
    }
  }
}
