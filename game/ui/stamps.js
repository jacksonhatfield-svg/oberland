// The stamps themselves: one small drawing for every place, set in the frame of its kind. Drawn on a 120 × 120 field, ink only.
const INK = { fall: '#1f5f9f', peak: '#6b3f1d', station: '#b8232a', village: '#2c6338', view: '#5a2f70' };
const n = (v) => +v.toFixed(1), at = (x, y, body, s = 1) => `<g transform="translate(${x} ${y})${s === 1 ? '' : ` scale(${s})`}">${body}</g>`;
const solid = (d) => `<path d="${d}"/>`, line = (d, w = 1.8) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}"/>`, bare = (d) => `<path d="${d}" fill="var(--paper)"/>`, cut = (d, w = 1.6) => `<path d="${d}" fill="none" stroke="var(--paper)" stroke-width="${w}"/>`;
const fir = (x, y, h) => solid(`M${x} ${y - h}l${n(h * 0.17)} ${n(h * 0.34)}h-${n(h * 0.06)}l${n(h * 0.14)} ${n(h * 0.3)}h-${n(h * 0.07)}l${n(h * 0.15)} ${n(h * 0.28)}h-${n(h * 0.27)}v${n(h * 0.08)}h-${n(h * 0.12)}v-${n(h * 0.08)}h-${n(h * 0.27)}l${n(h * 0.15)}-${n(h * 0.28)}h-${n(h * 0.07)}l${n(h * 0.14)}-${n(h * 0.3)}h-${n(h * 0.06)}z`);
const chalet = (x, y, w) => at(x, y, solid('M-13-9L0-18 13-9 11.5-7 10-8V0H-10V-8L-11.5-7z') + bare('M-6-7h3.500v3.500h-3.500zM2.5-7H6v3.500H2.500zM-1.5-5h3V0h-3z'), w / 26);
const water = (x, y, h, w = 6) => { let d = ''; for (let i = 0; i < 3; i++) { const u = x + (i - 1) * w * 0.36; d += `M${n(u)} ${y}c${i - 1} ${n(h * 0.3)} ${n((i - 1) * 1.8)} ${n(h * 0.7)} ${n((i - 1) * 2.6)} ${h}`; } return line(d, 1.5); };
const spray = (x, y, w) => line(`M${x - w} ${y}q${n(w * 0.25)}-3 ${n(w * 0.5)} 0t${n(w * 0.5)} 0t${n(w * 0.5)} 0t${n(w * 0.5)} 0`, 1.6);
/** Rock drawn as on the sheet: short strokes down the face, ragged at the foot. */
const rock = (x0, x1, top, h, seed) => { let d = ''; for (let x = x0, i = seed; x <= x1; x += 3.4, i++) { const r = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1; d += `M${n(x)} ${n(top(x) + 2)}l${n((r - 0.5) * 2.2)} ${n(h * (0.4 + r * 0.6))}`; } return line(d, 1.3); };
const cabin = (x, y, s = 1) => at(x, y, line('M0-17V-9M-5-18L5-16', 1.6) + solid('M-11-9H11Q13-9 13-7V5Q13 9 9 9H-9Q-13 9-13 5V-7Q-13-9-11-9z') + bare('M-10-6h6V1h-6zM-3-6h6V1h-6zM4-6h6V1H4z'), s);
const chair = (x, y, s = 1) => at(x, y, line('M0-20V-7M0-7Q0-3-5-3', 1.7) + line('M-8-3H7M-8 4H7M-8-10V4M7 4V9', 2.2), s);

const ART = {
  staubbach: rock(33, 52, () => 38, 34, 2) + rock(68, 88, () => 40, 32, 9) + line('M30 38H54M66 40H90', 2) + water(60, 37, 42, 7) + spray(60, 82, 15) + solid('M76 84V72l3.5-9 3.5 9V84z'),
  spissbach: line('M31 40H56L62 60H70', 2) + rock(33, 54, () => 40, 26, 4) + rock(66, 88, () => 60, 18, 8) + water(59, 39, 19, 5) + water(68, 61, 20, 7) + fir(39, 84, 17) + fir(83, 85, 12) + spray(68, 83, 10),
  buechenbaechli: line('M30 42H46M52 42H64', 2) + rock(31, 45, () => 42, 36, 3) + rock(54, 63, () => 42, 28, 12) + water(49, 41, 42, 4) + at(77, 63, solid('M0-20C12-13 13 3 0 14-13 3-12-13 0-20z') + cut('M0-17V14M0-10L6-13M0-10L-6-13M0-4L8-8M0-4L-8-8M0 2L7-2M0 2L-7-2M0 8L4 5M0 8L-4 5', 1.3) + line('M0 13Q1 19-3 22', 1.8)),
  hasenbach: line('M30 40H42M50 40H58', 2) + rock(31, 41, () => 40, 38, 5) + rock(51, 57, () => 40, 26, 10) + water(46, 39, 43, 5) + at(74, 74, solid('M-13 10C-15 0-6-7 3-5 4-9 5-10 6-11 3-18 3-25 6-26 9-25 9-18 9-14 12-20 16-24 18-22 19-19 15-13 13-10 17-7 18-3 15-1 12 0 11 1 11 4L12 10H6L4 5C1 7-2 8-3 10z') + bare('M12.5-6.800a1.2 1.2 0 1 0 .1 0z')),
  aegertenbach: solid('M30 52H58V55H30z') + rock(32, 56, () => 55, 28, 6) + chalet(43, 52, 23) + water(62, 52, 30, 7) + spray(64, 84, 14) + line('M66 47Q76 42 90 44', 1.8) + fir(83, 84, 20),
  muerrenbachfall: rock(31, 47, () => 46, 32, 7) + line('M30 46H49', 2) + water(53, 45, 36, 6) + spray(54, 83, 14) + line('M30 34L92 50', 1.4) + cabin(76, 64, 0.95),
  truemmelbach: solid('M30 36H54C50 46 58 52 52 62 49 70 55 76 52 85H30z') + solid('M90 36H64C62 44 70 50 64 60 61 68 68 76 65 85H90z') + cut('M36 44l4 14M44 42l2 22M37 66l3 12M46 70l1 10M74 44l-2 18M83 42l-3 15M76 66l1 12M85 64l-3 14', 1.3) + line('M58 37C54 47 63 52 57 62 54 70 61 77 58 86M61 37C58 46 67 51 61 61 58 69 64 77 61 86', 1.4),
  birg: solid('M30 85L41 68 47 72 60 56H80L84 68 91 85z') + cut('M45 85l5-9M58 82l4-14M72 84l1-15M80 82l-1-9', 1.4) + solid('M58 56V46L63 42H84V46H80V56z') + bare('M62 48h4v4h-4zM69 48h4v4h-4zM76 48h2v4h-2z') + line('M30 47L62 42', 1.4) + cabin(40, 60, 0.55),
  muttleren: line('M30 50L90 36M30 58L90 44', 1.4) + chair(46, 74, 0.95) + chair(73, 66, 0.95) + solid('M30 86Q46 78 60 85T90 82V88H30z'),
  schiltgrat: line('M30 46L90 38', 1.4) + chair(49, 63, 1.15) + line('M80 60a7 7 0 1 0 .1 0M80 55V51M80 78V82M69 67H65M91 67H95M72 59L69 56M88 59L91 56', 1.6) + solid('M30 87L48 77 62 82 78 86H90V88H30z'),
  allmendhubel: line('M30 80L88 46M33 84L91 50', 1.7) + line('M38 75l4 6M50 68l4 6M62 61l4 6M74 54l4 6', 1.4) + at(58, 53, solid('M-16-1L9-15V0L-16 14z') + bare('M-13 1.500L-8.5-1V5L-13 7.500zM-5.5-3L-1-5.500V.5L-5.5 3zM2-7L6-9.300V-3L2-.8z')) + fir(84, 86, 20) + fir(74, 88, 14),
  winteregg: at(60, 62, solid('M-15-22Q0-27 15-22L17 12H-17z') + bare('M-12-18Q0-21 12-18L13-6H-13z') + cut('M0-20V-6', 1.6) + bare('M-12 0a2.6 2.6 0 1 0 .1 0zM12 0a2.6 2.6 0 1 0 .1 0z') + line('M-5-25L0-32 5-25M-9-32H9', 1.6)) + line('M44 76L36 88M76 76L84 88M38 80H82M34 86H86', 1.8) + fir(33, 74, 22) + fir(88, 72, 17),
  gruetschalp: line('M30 40L70 34', 1.4) + cabin(46, 57, 0.9) + solid('M62 50L76 41 91 50V53H88V80H65V53H62z') + bare('M69 56h5v6h-5zM79 56h5v6h-5zM73 68h8V80h-8z') + line('M30 81H91M34 85H88', 1.8) + line('M38 81v5M46 81v5M54 81v5', 1.4),
  wixi: line('M30 42L90 36', 1.4) + chair(60, 60, 0.95) + line('M37 86L74 66M46 66L83 86', 3) + line('M74 66q4-2 6 1M46 66q-4-2-6 1', 2),
  muerren: solid('M30 64H74L70 72 74 78 69 87H30z') + cut('M38 87l2-12M47 85l1-14M56 87l2-13M65 84l-1-10', 1.4) + chalet(42, 64, 22) + chalet(62, 64, 19) + solid('M50 64V50l3-9 3 9V64z') + line('M80 52L88 46M80 60H90', 1.5) + line('M76 86H91', 1.8),
  gimmelwald: at(60, 63, solid('M-9-14Q-9-20 0-20 9-20 9-14L15 9H-15z') + solid('M-17 9H17V13H-17zM-4 13H4Q4 19 0 19T-4 13z') + cut('M-9-7H9', 1.6) + bare('M0-4l2 4 4 .5-3 3 .8 4L0 5.5-3.8 7.500l.8-4-3-3 4-.5z') + line('M-7-19V-25H7V-19M-20-25H20', 3)) + line('M34 70q-4-7 0-14M86 70q4-7 0-14', 1.6),
  wengen: solid('M30 70Q46 62 62 68T91 66V72Q76 74 62 75T30 78z') + chalet(41, 67, 20) + chalet(82, 67, 18) + solid('M55 68V52H53L60 38 67 52H65V68z') + bare('M58.5 55h3v5h-3z') + line('M30 84Q46 78 60 81T90 78', 1.6) + line('M60 38V33M58 35H62', 1.4),
  lauterbrunnen: rock(33, 45, () => 38, 34, 11) + line('M31 38H47', 2) + water(51, 38, 40, 5) + solid('M66 84V55H64L72 36 80 55H78V84z') + bare('M70 60h4v7h-4z') + cut('M72 71a3 3 0 1 0 .1 0M72 72v2l1.5 1', 1.1) + solid('M78 84V70L91 72V84z') + line('M31 85H91', 2),
  stechelberg: line('M52 86V42', 3.4) + solid('M52 44H78L87 51 78 58H52z') + cut('M57 51H77', 2.6) + solid('M52 62H36L29 68 36 74H52z') + cut('M36 68H48', 2.2) + line('M44 86H62M66 86l3-3M72 86l3-3M78 86l3-3', 1.8) + fir(77, 82, 17),
  'cliff-edge': solid('M30 58H53L51 66 55 72 50 80 53 87H30z') + cut('M35 87l1-20M42 85l2-18M48 77l-1-9', 1.4) + at(73, 52, solid('M-1.5-9a3 3 0 1 1 3 0L14-3 16 1 3 3 7 15 4 16 0 8-4 16-7 15-3 3-16 1-14-3z'), 1.05) + line('M62 72l-2 6M74 74l-1 7M85 70l-2 6', 1.4),
  'staubbach-rim': solid('M30 56H47L45 66 49 74 44 87H30z') + cut('M35 85l1-18M41 78l1-14', 1.4) + water(52, 55, 31, 4) + at(76, 60, solid('M-15-9Q-13-22 0-22T15-9Q11-13 7.5-10 4-13 0-10-4-13-7.5-10-11-13-15-9z') + line('M-15-9L-1 9M-7.5-10L0 9M7.5-10L0 9M15-9L1 9', 1.1) + solid('M-2.5 9h5l1 9h-2.500L0 13-1 18h-2.500z')),
  floeschwaldsee: fir(38, 62, 24) + fir(48, 63, 17) + fir(84, 62, 20) + line('M30 62H91', 2) + line('M34 68H60M66 68H86M40 73H54M59 73H80M46 78H72M53 83H66', 1.7) + line('M56 60L64 47 70 54 75 49 80 60', 1.8),
};

/** The outline of a real summit, seen from the valley, from the survey: `height(x, z)` in metres. The mark on top is the map's own, for a surveyed point. */
function summit(s, height) {
  const hs = []; for (let i = 0; i <= 44; i++) { const z = s.z + ((i - 22) / 22) * 700; let top = 0; for (let x = -200; x <= 200; x += 25) top = Math.max(top, height(s.x + x, z)); hs.push(top); } if (s.x > 4096) hs.reverse();
  const hi = Math.max(...hs), k = Math.min(0.15, 40 / Math.max(1, hi - Math.min(...hs))), p = hs.map((h, i) => [n(27 + i * 1.5), n(44 + (hi - h) * k)]), top = p.reduce((a, q) => (q[1] < a[1] ? q : a)), foot = Math.max(...p.map((q) => q[1])) + 5; let ribs = '';
  for (let i = 3; i < 42; i += 2) { const [x, y] = p[i], r = Math.abs(Math.sin(i * 78.233 + s.z) * 43758.5) % 1, lee = p[i + 1][1] >= p[i - 1][1], l = Math.min(foot - y - 5, lee ? 9 + r * 13 : 3 + r * 5); if (l > 3) ribs += `M${n(x)} ${n(y + 3)}l${n((x - top[0]) * 0.09)} ${n(l)}`; }
  return solid(`M${p.map((q) => q.join(' ')).join('L')}V${foot}H27z`) + cut(ribs, 1.5) + line(`M${top[0]} ${n(top[1] - 10)}l4.5 7h-9z`, 1.5);
}

const FRAME = {
  fall: ['<circle cx="60" cy="60" r="57"/>', '<circle cx="60" cy="60" r="38.5"/>'], peak: ['<path d="M60 2L112 24V74Q100 106 60 118 20 106 8 74V24z"/>', ''], station: ['<path d="M9 16H111V26a5 5 0 0 0 0 10V84a5 5 0 0 0 0 10V104H9V94a5 5 0 0 0 0-10V36a5 5 0 0 0 0-10z"/>', '<path d="M9 90H111"/>'],
  village: ['<ellipse cx="60" cy="60" rx="58" ry="52"/>', ''], view: ['<path d="M34 6H86L114 34V86L86 114H34L6 86V34z"/>', ''],
};
let serial = 0;
/** The stamp as SVG text. Not yet found it is only its outline; `date` is written in when it is. */
export function stampArt(s, height, { found = !!s.got } = {}) {
  const [outer, inner] = FRAME[s.kind], id = `st${++serial}`, name = s.name.toUpperCase(), low = `${s.alt || Math.round(s.y)} M`, date = s.got ? s.got.split('-').reverse().map((v, i) => (i === 2 ? v.slice(2) : v)).join('.') : '';
  if (!found) return `<svg class="stamp none" viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 4">${outer}</g></svg>`;
  const art = s.kind === 'peak' ? summit(s, height) : ART[s.id], long = name.length, text = (x, y, t, size, wide) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}"${wide ? ` textLength="${wide}" lengthAdjust="spacingAndGlyphs"` : ''}>${t}</text>`;
  let words, pic = art; // names run round the ring of a waterfall and lie straight in the others
  if (s.kind === 'fall') words = `<path id="${id}" d="M16.5 60a43.5 43.5 0 0 1 87 0" fill="none"/><path id="${id}b" d="M10.5 60a49.5 49.5 0 0 0 99 0" fill="none"/><text font-size="11.5" text-anchor="middle" letter-spacing="${long > 11 ? 0.6 : 2}"><textPath href="#${id}" startOffset="50%">${name}</textPath></text><text font-size="9" text-anchor="middle" letter-spacing="1"><textPath href="#${id}b" startOffset="50%">${date}</textPath></text>`;
  else if (s.kind === 'station') { words = text(60, 101, name, 10.5, long > 11 ? 86 : 0) + text(37, 27.5, low, 8.5) + text(83, 27.5, date, 8.5); pic = `<g transform="translate(0 -2)">${art}</g>`; }
  else if (s.kind === 'peak') { words = text(60, 32, name, 11, long > 9 ? 78 : 0) + text(60, 100, low, 9) + text(60, 110, date, 7.5); pic = `<g transform="translate(6 8) scale(.9)">${art}</g>`; }
  else if (s.kind === 'village') { words = text(60, 28, name, 10.5, long > 11 ? 74 : 0) + text(60, 99, date, 8.5); pic = `<g transform="translate(3 -1) scale(.95)">${art}</g>`; }
  else { words = text(60, 31, name, 10, long > 12 ? 82 : 0) + text(60, 104, date, 8.5); pic = `<g transform="translate(0 5)">${art}</g>`; }
  if (s.kind === 'fall') pic = `<g transform="translate(5 4) scale(.92)">${art}</g>`;
  return `<svg class="stamp" viewBox="0 0 120 120" style="color: ${INK[s.kind]}" aria-hidden="true"><g filter="url(#ink${serial % 3})"><g fill="none" stroke="currentColor" stroke-width="2.6">${outer}</g><g fill="none" stroke="currentColor" stroke-width="1.3">${inner}</g><g fill="currentColor" stroke-linecap="round" stroke-linejoin="round">${pic}</g><g fill="currentColor" font-family="'Oberland Plate', sans-serif" font-weight="700">${words}</g></g></svg>`;
}
/** Three soft-edged, unevenly inked impressions, so that no two stamps side by side are worn alike. Go into the page once. */
export const INK_FILTER = `<svg width="0" height="0" style="position: absolute" aria-hidden="true">${[3, 11, 26].map((seed, i) => `<filter id="ink${i}" x="-4%" y="-4%" width="108%" height="108%"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" result="d"/><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="${seed}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -6 5.05"/><feComposite in="d" operator="in"/></filter>`).join('')}</svg>`;
