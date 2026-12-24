// The house band: accordion, Hackbrett and double bass, with a brush on the snare for the blues. Four tunes, written for this bar. They are played, not looped:
// every time through, the parts are arranged afresh, with a little push and pull in the time and other small notes round the tune.
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const midi = (s) => (s === 'R' ? 0 : NAMES[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12 * (+s.at(-1) + 1));
/** 'G4:2 R:1 | A4:3' as bars of [note, length]. */
const tune = (s) => s.split('|').map((b) => b.trim().split(/\s+/).map((n) => { const [p, l] = n.split(':'); return [midi(p), +l]; }));
const KINDS = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], m6: [0, 3, 7, 9], o: [0, 3, 6, 9], 9: [0, 4, 10, 14], 6: [0, 4, 7, 9] };
/** 'G D7 Em' as { root, tones }; 'G/B' puts another note in the bass, 'A7+D7' changes in the middle of a bar. */
const chord = (s) => { const [c, over] = s.split('/'), cut = c[1] === '#' || c[1] === 'b' ? 2 : 1, root = midi(`${c.slice(0, cut)}2`), tones = KINDS[c.slice(cut)].map((i) => root + i); return { root: over ? midi(`${over}2`) : root, fifth: root + (tones[2] - root), tones }; };
const chords = (s) => s.trim().split(/\s+/).map((c) => c.split('+').map(chord));

const WALTZ = {
  meter: 3, tempo: 116, feel: 'waltz', parts: {
    A: [tune(`D4:1 G4:1 B4:1 | D5:2 B4:1 | C5:1.5 B4:0.5 A4:1 | F#4:2 A4:1 | A4:1 C5:1 E5:1 | D5:2 C5:1 | B4:1.5 C5:0.5 A4:1 | G4:2 R:1 |
      D4:1 G4:1 B4:1 | D5:1.5 E5:0.5 F5:1 | E5:2 G5:1 | Eb5:2 C5:1 | D5:1 B4:1 G4:1 | A4:1.5 B4:0.5 F#4:1 | G4:3 | G4:1 R:2`), chords('G G/B D7 D7/A D7 D7/A G G/D G G7/B C Cm G/D D7 G G')],
    B: [tune(`E5:1 G5:1 C6:1 | B5:1.5 A5:0.5 G5:1 | D5:1 G5:1 B5:1 | A5:1.5 G5:0.5 D5:1 | C5:1 F#5:1 A5:1 | G5:1 F#5:1 E5:1 | D5:2 B4:1 | F5:1 E5:1 D5:1 |
      E5:1 G5:1 C6:1 | B5:1.5 A5:0.5 G5:1 | D5:1 G5:1 B5:1 | G#5:2 E5:1 | A5:1 G5:0.5 E5:0.5 C#5:1 | F#5:1 A5:1 C5:1 | B4:1 D5:0.5 G5:1.5 | G5:1 R:2`), chords('C C/E G G/B D7 D7/A G G7 C C/E G/D E7 A7 D7 G G')],
    C: [tune(`B4:2 E5:1 | D#5:1.5 C5:0.5 B4:1 | G4:2 B4:1 | E4:3 | C5:2 E5:1 | B4:1.5 A4:0.5 G4:1 | F#4:1 G4:1 A4:1 | B4:2 R:1 |
      B4:2 E5:1 | F#5:1.5 E5:0.5 D#5:1 | E5:2 G5:1 | E5:1 D5:1 B4:1 | C5:1 E5:1 A5:1 | G5:1.5 F#5:0.5 E5:1 | D#5:1 F#5:1 B4:1 | E5:2 D5:1`), chords('Em B7/F# Em Em/B Am Em/G B7 B7/F# Em B7/D# Em E7/G# Am Em/B B7 Em')] },
  form: [['A', 'reed', 'soft'], ['A', 'strings'], ['B', 'reed', 'thirds'], ['A', 'strings', 'low'], ['C', 'pipe', 'soft'], ['C', 'reed', 'low'], ['B', 'strings', 'thirds'], ['A', 'reed', 'thirds']],
};
const LAENDLER = {
  meter: 3, tempo: 104, feel: 'waltz', parts: {
    A: [tune(`B4:1 D5:1 G5:1 | F#5:1.5 E5:0.5 D5:1 | C5:1 E5:1 A4:1 | D5:2 R:1 | A4:1 C5:1 F#5:1 | E5:1.5 D5:0.5 C5:1 | B4:1 C5:0.5 A4:0.5 B4:1 | G4:2 R:1`), chords('G G/D Am D7 D7 D7/A G G')],
    B: [tune(`E5:1.5 G5:0.5 E5:1 | C5:2 E5:1 | D5:1.5 G5:0.5 D5:1 | B4:2 D5:1 | C5:1 B4:1 A4:1 | F#4:1 A4:1 C5:1 | B4:0.5 A4:0.5 G4:1 D4:1 | G4:2 R:1`), chords('C C/G G G/B Am D7 G G')],
    T: [tune(`G4:1 C5:1 E5:1 | D5:1.5 C5:0.5 A4:1 | G4:1 E5:1 D5:1 | C5:2 G4:1 | A4:1 B4:0.5 C5:0.5 D5:1 | F5:1.5 E5:0.5 D5:1 | E5:1 G5:0.5 E5:0.5 D5:1 | C5:2 R:1 | G4:1 C5:1 E5:1 | G5:1.5 F5:0.5 E5:1 | D5:1 F5:1 A5:1 | G5:2 E5:1 | F5:1 E5:0.5 D5:0.5 C5:1 | B4:1 D5:1 F5:1 | E5:0.5 D5:0.5 C5:1 B4:1 | C5:2 R:1`), chords('C F C/G C/E G7 G7/D C C/G C C7/E Dm C/G F G7 C C')] },
  form: [['A', 'strings'], ['A', 'reed', 'soft'], ['B', 'reed', 'thirds'], ['A', 'reed', 'low'], ['T', 'pipe', 'soft'], ['T', 'strings', 'thirds'], ['A', 'reed', 'soft'], ['B', 'strings'], ['B', 'reed', 'thirds'], ['A', 'reed', 'thirds']],
};
// written in thirds of a beat: long-short is the shuffle
const BLUES = {
  meter: 4, tempo: 60, feel: 'blues', unit: 3, parts: {
    H: [tune(`R:2 A4:1 C5:2 D5:1 F5:2 D5:1 C5:2 A4:1 | D5:7 R:5 | R:2 A4:1 C5:2 D5:1 F#5:2 A5:1 F5:2 D5:1 | C5:2 A4:5 R:5 | R:2 B4:1 D5:2 E5:1 F5:2 D5:1 B4:2 G4:1 | B4:2 D5:5 R:5 | R:2 A4:1 D5:2 F#5:1 A5:3 F#5:2 D5:1 | D#5:3 F#5:2 D#5:1 B4:3 R:3 |
      R:2 B4:1 E5:2 G5:1 B5:3 A5:2 G5:1 | G5:2 E5:1 C#5:3 A4:3 R:3 | F5:1 F#5:2 D5:3 A4:2 B4:1 C5:3 | B4:3 D5:3 C#5:4 R:2`), chords('D7 G7 D7 D7 G7 G#o D7/A B7 Em7 A7 D7+B7 Em7+A7')],
    S: [tune(`D5:3 F5:1 F#5:2 A5:3 C6:3 | B5:2 A5:1 G5:2 F5:1 D5:3 R:3 | R:3 A5:1 C6:1 D6:1 C6:2 A5:1 F#5:3 | F5:1 F#5:1 D5:1 C5:3 A4:3 R:3 | G5:3 B5:2 D6:1 F6:3 D6:2 B5:1 | B5:3 G#5:3 F5:3 D5:3 | A5:2 F#5:1 D5:3 R:3 C5:2 D5:1 | D#5:2 F#5:1 A5:2 C6:1 B5:3 R:3 |
      E5:1 G5:1 B5:1 D6:3 C6:2 B5:1 G5:3 | A5:2 G5:1 E5:2 C#5:1 A4:3 R:3 | R:2 D5:1 F5:1 F#5:2 A5:3 B5:3 | B5:1 A5:1 G5:1 E5:3 D5:3 R:3`), chords('D7 G7 D7 D7 G7 G#o D7/A B7 Em7 A7 D7+B7 Em7+A7')],
    L: [tune(`D4:6 F4:2 F#4:1 A4:3 | G4:3 F4:2 D4:1 F4:3 R:3 | R:3 D4:2 F4:1 F#4:3 A4:3 | C5:5 A4:4 R:3 | B4:6 G4:2 B4:1 D5:3 | D5:3 B4:3 G#4:3 R:3 | F#4:5 A4:4 D4:3 | D#4:3 F#4:3 A4:3 R:3 | G4:6 B4:3 E5:3 | E5:2 C#5:4 G4:3 R:3 | F#4:3 A4:3 A4:3 B4:3 | D5:7 R:5`), chords('D7 G7 D7 D9 G7 G#o D7/A B7 Em7 A7 D7+B7 Em7+A7')] },
  form: [['H', 'reed', 'soft'], ['S', 'strings'], ['L', 'pipe', 'soft'], ['H', 'reed', 'soft']],
};
const LULLABY = {
  meter: 3, tempo: 82, feel: 'lullaby', parts: {
    A: [tune(`C5:2 A4:1 | G4:1.5 A4:0.5 C5:1 | D5:2 F5:1 | D5:3 | C5:2 A4:1 | Bb4:1 A4:1 G4:1 | G4:3 | R:2 C4:1 | F4:1 A4:1 C5:1 | Eb5:2 C5:1 | D5:2 Bb4:1 | Db5:2 Bb4:1 | C5:1.5 A4:0.5 F4:1 | G4:1 A4:1 E4:1 | F4:3 | R:3`), chords('F C/E Dm Bb F/A Gm C7 C7/G F F7/A Bb Bbm6 F/C C7 F F')],
    B: [tune(`A4:1 D5:1 F5:1 | E5:2 C#5:1 | D5:1.5 C5:0.5 A4:1 | F4:3 | Bb4:1 D5:1 G5:1 | F5:2 A4:1 | G4:1 Bb4:1 D5:1 | C5:3 | A4:1 D5:1 F5:1 | A5:2 G5:1 | F5:1 D5:1 Bb4:1 | Db5:3 | C5:1 F5:1 A5:1 | G5:1.5 F5:0.5 E5:1 | F5:3 | R:3`), chords('Dm A7/C# Dm/C Bb Gm F/A Gm7 C7 Dm A7/C# Bb Bbm6 F/C C7 F F')] },
  form: [['A', 'pipe', 'soft'], ['A', 'strings', 'soft'], ['B', 'reed', 'soft'], ['A', 'pipe', 'low'], ['B', 'pipe', 'thirds'], ['A', 'strings', 'soft']],
};
export const TUNES = { waltz: WALTZ, laendler: LAENDLER, blues: BLUES, lullaby: LULLABY };

/** The nearest note of a chord below another one, two scale steps or so down: the second voice. */
function under(note, c, gap = 3) { for (let n = note - gap; n > note - 10; n--) if (c.tones.some((t) => (t - n) % 12 === 0)) return n; return note - 12; }
/** Chord notes close to where the last ones were, inside a range. */
function voice(c, last, lo, hi) { const want = c.tones.slice(c.tones.length > 3 ? 1 : 0), all = []; for (const t of want) { const mid = last?.length ? last.reduce((a, b) => a + b) / last.length : (lo + hi) / 2; let best = 0; for (let n = t % 12; n < 128; n += 12) if (n >= lo && n <= hi && (!best || Math.abs(n - mid) < Math.abs(best - mid))) best = n; if (best && !all.includes(best)) all.push(best); } return all.sort((a, b) => a - b); }

/** One performance of a tune: { events: [{ t, who, note, len, loud, pan }], beats: [t], end }. `calm` 0..1 is how late it is. */
export function perform(name, calm = 0, rnd = Math.random) {
  const P = TUNES[name], M = P.meter, U = P.unit || 1, beat0 = 60 / (P.tempo * (1 - 0.08 * calm)), out = [], beats = [], sway = (s) => (rnd() + rnd() + rnd() - 1.5) * s; let t = 0.05, drift = 0, pad = null, hands = null, walk = 0;
  const add = (who, note, at, len, loud) => out.push({ who, note, t: Math.max(0, at), len, loud });
  // two bars to find each other
  const bars = [{ intro: true, c: P.parts[P.form[0][0]][1][0], part: P.form[0] }, { intro: true, c: P.parts[P.form[0][0]][1].at(-1), part: P.form[0] }]; P.form.forEach((part, k) => { const [notes, cs] = P.parts[part[0]]; notes.forEach((n, i) => bars.push({ n, c: cs[i], next: cs[(i + 1) % cs.length], part, i, of: notes.length, k, last: k === P.form.length - 1 && i >= notes.length - 2 })); });
  bars.forEach((b, x) => {
    const [, lead, how] = b.part, arc = b.intro ? 0.6 : 0.8 + 0.2 * Math.sin(((b.i % 8) + 0.5) / 8 * Math.PI) + (b.k ? 0.06 * Math.sin(b.k * 1.3) : -0.06), slow = b.last ? (b.i === b.of - 1 ? 1.42 : 1.16) : !b.intro && b.i === b.of - 1 ? 1.045 : 1; drift = drift * 0.8 + sway(0.006); const beat = beat0 * slow * (1 + drift), T = (q) => t + q * beat; for (let q = 0; q < M; q++) beats.push(T(q));
    const c0 = b.c[0], c1 = b.c[1] || c0, end = b.last && b.i === b.of - 1, thin = b.intro ? 0.7 : 1;
    // ---- bass
    if (P.feel === 'blues') {
      const goal = (b.next || b.c)[0].root; for (let q = 0; q < M; q++) { const c = q > 1 ? c1 : c0, on = q === 0 || (q === 2 && c1 !== c0) ? c.root : q === 3 ? goal + (goal > walk ? -1 : 1) : q === 1 ? c.tones[1] : c.tones[2]; let n = on; while (n > 45) n -= 12; while (n < 28) n += 12; walk = n; if (end && q) break; add('bass', n, T(q) + sway(0.012), beat * (end ? 3 : 0.86), (q % 2 ? 0.72 : 0.84) * thin); if (q === 3 && rnd() < 0.3) add('bass', n, T(q + 2 / 3) + sway(0.01), beat * 0.25, 0.4); }
    } else {
      let r = c0.root; while (r > 46) r -= 12; add('bass', r, T(0) + sway(0.01), beat * (end ? 2.6 : P.feel === 'lullaby' ? 2.4 : 1.25), 0.82 * arc * thin); if (!end && !b.intro && b.i % 4 === 3 && rnd() < 0.7) { const g = b.next[0].root, s = g > r ? -1 : 1; let a = g + s * 2; while (a > 46) a -= 12; add('bass', a, T(M - 1) + sway(0.012), beat * 0.8, 0.5 * arc); }
    }
    // ---- what goes along with the tune
    pad = voice(c0, pad, 53, 67); hands = voice(c0, hands, 59, 74); const strings = lead === 'strings';
    if (P.feel === 'waltz') {
      if (!strings) { for (const q of [1, 2]) if (!(end || (q === 2 && !b.intro && b.i === b.of - 1))) hands.forEach((n, j) => { if (j !== 1 || rnd() < 0.7) add('string', n, T(q) + sway(0.008) + j * 0.007, beat * 0.9, (q === 1 ? 0.34 : 0.27) * arc * thin); }); if (rnd() < 0.24 && !b.intro) add('string', hands.at(-1) + 12, T(2.5) + sway(0.008), beat * 0.5, 0.2 * arc); }
      if (strings || b.intro) for (const q of [1, 2]) if (!end) pad.forEach((n) => add('pad', n, T(q) + sway(0.008), beat * 0.46, (q === 1 ? 0.30 : 0.24) * arc * thin));
      if (lead === 'pipe') pad.forEach((n) => add('pad', n, T(0) + sway(0.01), beat * 2.9, 0.17 * arc));
      for (const q of [1, 2]) if (!end && !b.intro) add('brush', 0, T(q) + sway(0.006), 0.12, (q === 1 ? 0.24 : 0.18) * arc);
    } else if (P.feel === 'lullaby') {
      const h = [...hands, hands[0] + 12]; if (!strings) for (let q = 0; q < (end ? 1 : 6); q++) add('string', h[[0, 1, 2, 3, 2, 1][q] % h.length], T(q / 2) + sway(0.014), beat, (q ? 0.26 : 0.36) * arc * thin); if (!b.intro) pad.slice(0, 3).forEach((n) => add('pad', n, T(0) + 0.03 + sway(0.02), beat * (end ? 3.4 : 2.95), (strings ? 0.24 : 0.14) * arc));
    } else {
      const v = [c0, c1].map((c) => voice(c, hands, 57, 72)); for (const q of [1, 3]) if (!(end && q === 3)) { const V = v[q > 2 ? 1 : 0]; if (strings) V.forEach((n) => add('pad', n, T(q) + sway(0.01), beat * 0.34, 0.27 * arc)); else V.forEach((n, j) => add('string', n, T(q) + sway(0.008) + j * 0.012, beat * 0.8, 0.30 * arc * thin)); }
      if (!strings && rnd() < 0.55 && !end) v[1].forEach((n, j) => add('string', n, T(3 + 2 / 3) + j * 0.01, beat * 0.3, 0.16 * arc)); if (!b.intro) v[0].forEach((n) => add('pad', n, T(0) + 0.04, beat * (c1 === c0 ? 3.9 : 1.95), (strings ? 0.06 : 0.11) * arc)); if (c1 !== c0 && !b.intro && !end) v[1].forEach((n) => add('pad', n, T(2) + 0.02, beat * 1.9, 0.10 * arc));
      for (let q = 0; q < M; q++) { add('brush', 1, T(q) + sway(0.008), beat * 0.9, 0.16 * arc); if (q % 2) add('brush', 0, T(q) + sway(0.006), 0.14, 0.34 * arc); add('brush', 0, T(q + 2 / 3) + sway(0.008), 0.07, 0.10 * arc); }
    }
    // ---- the tune
    if (b.n) {
      let q = 0; const who = strings ? 'string' : lead, down = who !== 'string' && how === 'low' ? 12 : 0, lag = P.feel === 'blues' ? 0.032 : 0.012; b.n.forEach(([p, l], j) => {
        const L = l / U, at = T(q) + lag + sway(0.012), c = q * 2 >= M ? c1 : c0, top = 1 + 0.10 * clamp((p - 72) / 12, -1, 1); q += L; if (!p) return; const n = p - down, sing = j === b.n.length - 1 || b.n[j + 1][0] === 0 ? 0.97 : 0.93, loud = (who === 'string' ? 0.78 : 0.62) * arc * top * (j ? 0.93 : 1) * (0.94 + 0.12 * rnd()), len = L * beat * sing;
        if (who === 'string') { if (L >= 1.9 && !end) { const step = 0.082 + 0.01 * rnd(), m = Math.floor(len / step); add('string', n, at, len, loud); for (let i = 2; i < m; i++) add('string', n, at + i * step + sway(0.006), step * 2.2, loud * (0.16 + 0.24 * Math.sin((i / m) * Math.PI)) * (i % 2 ? 0.85 : 1)); } else add('string', n, at, len * 1.4, loud); }
        else { if (L >= 0.9 && rnd() < (P.feel === 'blues' ? 0.3 : 0.16) && j) { const g = 0.055 + 0.02 * rnd(), s = P.feel === 'blues' ? -1 : c.tones.some((x) => (x - n) % 12 === 1) ? 1 : 2; add(who, n + s, at - g * 0.3, g, loud * 0.7); add(who, n, at + g * 0.7, len - g * 0.7, loud); } else add(who, n, at, len, loud); }
        if (how === 'thirds' && L >= 0.5) add(who, under(n, c), at + sway(0.006), len, loud * (who === 'string' ? 0.55 : 0.5)); if (how === 'low' && who === 'string') add('string', n - 12, at + 0.01, len, loud * 0.5);
        if (P.feel === 'waltz' && who === 'string' && L === 1 && b.k > 0 && rnd() < 0.22) add('string', n + (rnd() < 0.5 ? 12 : 0), T(q - 0.5) + sway(0.006), beat * 0.4, loud * 0.42);
      });
    }
    t = T(M);
  });
  return { events: out.sort((a, b) => a.t - b.t), beats, meter: M, end: t + 1.8 };
}

// ---- the instruments
/** A course of strings struck with a felted hammer: two strings, a hair apart. */
export function struck(ctx, note, seconds, rnd) {
  const sr = 32000, n = Math.floor(sr * seconds), buf = ctx.createBuffer(1, n, sr), o = buf.getChannelData(0), f = 440 * 2 ** ((note - 69) / 12);
  const dull = clamp(0.2 - (note - 60) * 0.0045, 0.05, 0.22); for (const [cents, gain] of [[-1.7, 1], [1.9, 0.85]]) {
    const D = sr / (f * 2 ** (cents / 1200)) - dull, N = Math.floor(D), fr = D - N, line = new Float32Array(N + 1), soft = clamp(0.50 + (note - 60) * 0.006, 0.35, 0.72); let lp = 0, dc = 0; for (let i = 0; i <= N; i++) { lp += ((rnd() * 2 - 1) - lp) * soft; line[i] = lp; dc += lp / (N + 1); } const hit = Math.max(2, Math.floor(N * 0.13)), first = line.slice(); for (let i = 0; i <= N; i++) line[i] = first[i] - dc - (first[(i + N + 1 - hit) % (N + 1)] - dc) * 0.8;
    const loss = Math.exp(-6.9 / (f * clamp(3.6 - (note - 55) * 0.036, 1.6, 3.6))); let p = 0, z = 0; for (let i = 0; i < n; i++) { const a = line[p], b = line[(p + 1) % (N + 1)], y = b + (a - b) * fr; o[i] += y * gain; const w = (y * (1 - dull) + z * dull) * loss; z = y; line[p] = w; p = (p + 1) % (N + 1); }
  }
  let k1 = 0, k2 = 0, peak = 1e-6; const r = 0.986, w = 2 * Math.PI * 410 / sr, c1 = 2 * r * Math.cos(w), c2 = r * r; for (let i = 0; i < n; i++) { const y = o[i] + c1 * k1 - c2 * k2; k2 = k1; k1 = y; const e = Math.min(1, i / 40) * Math.min(1, (n - i) / 3000); o[i] = (o[i] * 0.9 + y * 0.018 + (rnd() - 0.5) * 0.10 * Math.exp(-i / 90)) * e; peak = Math.max(peak, Math.abs(o[i])); } let sum = 0; for (let i = 320; i < 4800; i++) sum += o[i] * o[i]; const level = Math.min(0.24 / Math.sqrt(sum / 4480 + 1e-9), 1.4 / peak); for (let i = 0; i < n; i++) o[i] *= level; return buf;
}
/** A gut string pulled with the side of a finger. */
export function pulled(ctx, note, rnd) {
  const sr = 16000, n = Math.floor(sr * 1.9), buf = ctx.createBuffer(1, n, sr), o = buf.getChannelData(0), f = 440 * 2 ** ((note - 69) / 12); let peak = 1e-6, lp = 0;
  const h = [[1, 1, 1.05], [2, 0.72, 0.66], [3, 0.42, 0.42], [4, 0.24, 0.28], [5, 0.13, 0.2], [6, 0.08, 0.14], [7, 0.05, 0.1]].map(([m, a, d]) => ({ w: 2 * Math.PI * f * m * (1 + 0.0004 * m * m) / sr, a, d: d * sr * 0.62 })); for (let i = 0; i < n; i++) { const g = 1 + 0.012 * Math.exp(-i / 420); let y = 0; for (const q of h) y += q.a * Math.sin(q.w * i * g) * Math.exp(-i / q.d); lp += ((rnd() - 0.5) - lp) * 0.22; y = y * (1 - Math.exp(-i / 46)) + lp * 0.9 * Math.exp(-i / 210); o[i] = y * Math.min(1, (n - i) / 1500); peak = Math.max(peak, Math.abs(o[i])); } for (let i = 0; i < n; i++) o[i] /= peak; return buf;
}
/** The sound of a small panelled room: early knocks off the walls, then half a second that darkens as it goes. */
export function room(ctx, rnd = Math.random) {
  const sr = ctx.sampleRate, n = Math.floor(sr * 0.62), b = ctx.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const o = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const x = i / n; lp += ((rnd() * 2 - 1) - lp) * (0.42 * (1 - x) ** 1.6 + 0.05); o[i] = lp * Math.exp(-x * 6.2) * Math.min(1, i / (sr * 0.012)) * 0.5; } for (const [ms, g] of [[7.1, 0.5], [11.3, 0.42], [17.9, 0.33], [23.7, 0.28], [31.1, 0.2]]) { const i = Math.floor((ms + c * 1.7) * sr / 1000); for (let k = 0; k < 24; k++) o[i + k] += g * Math.exp(-k / 6) * (k % 2 ? -0.35 : 1); } let e = 0; for (let i = 0; i < n; i++) e += o[i] * o[i]; const k = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) o[i] *= k; } return b;
}

export class Band {
  /** Plays into `out`. Buffers are made a few at a time, so that sitting down never costs a frame. */
  constructor(ctx, out, rnd = Math.random) {
    this.ctx = ctx; this.rnd = rnd; this.piece = null; this.next = 0; this.from = 0; this.live = new Set(); this.wire = {}; const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, filter = (type, f, q, to, db = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(to); return b; }, side = (p, to) => { const s = ctx.createStereoPanner(); s.pan.value = p; s.connect(to); return s; };
    const left = side(-0.32, out), right = side(0.30, out), mid = side(0.06, out); this.wire.string = filter('lowpass', 7000, 0.5, filter('peaking', 2700, 0.9, gain(0.95, left), -3)); this.wire.bass = filter('lowpass', 1100, 0.5, gain(0.50, mid)); this.wire.reed = filter('lowpass', 3000, 0.4, filter('peaking', 620, 0.8, gain(0.24, right), 3)); this.wire.pad = filter('lowpass', 1500, 0.4, gain(0.24, right)); this.wire.pipe = filter('lowpass', 2300, 0.5, gain(0.27, right)); this.wire.brush = filter('highpass', 900, 0.5, filter('lowpass', 5200, 0.4, gain(0.5, left)));
    const wave = (h) => ctx.createPeriodicWave(new Float32Array(h.length), new Float32Array(h)); this.reeds = wave([0, 1, 0.66, 0.52, 0.36, 0.26, 0.2, 0.13, 0.1, 0.07, 0.05, 0.03]); this.pipes = wave([0, 1, 0.05, 0.46, 0.05, 0.20, 0.04, 0.09, 0.02, 0.04]);
    const hiss = (this.hiss = ctx.createBuffer(1, 22050, 22050)), d = hiss.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l += ((rnd() * 2 - 1) - l) * 0.7; d[i] = l; }
    this.strings = new Map(); this.basses = new Map(); this.todo = []; for (let n = 52; n <= 92; n += 4) this.todo.push(() => this.strings.set(n, struck(ctx, n, n > 78 ? 1.4 : 2.1, rnd))); for (const n of [30, 34, 38, 42, 46]) this.todo.push(() => this.basses.set(n, pulled(ctx, n, rnd)));
  }
  get ready() { return !this.todo.length; }
  /** One more of the notes it needs. False once all are there. */
  tune() { const f = this.todo.shift(); f?.(); return !!f; }
  start(name, calm = 0, at = this.ctx.currentTime + 0.15) { this.piece = perform(name, calm, this.rnd); this.name = name; this.from = at; this.next = 0; this.mark = 0; }
  stop() { this.piece = null; const t = this.ctx.currentTime; for (const n of this.live) try { n.stop(t + 0.3); } catch { /* it had ended already */ } this.live.clear(); }
  /** Hand over everything that begins before `until`. False when the tune is over. */
  play(until) {
    const P = this.piece; if (!P) return false; const E = P.events; while (this.next < E.length && this.from + E[this.next].t < until) { const e = E[this.next++]; this._note(e, this.from + e.t); } if (this.next === E.length && until > this.from + P.end + 0.5) { this.piece = null; return false; } return true;
  }
  /** Where the music is, in beats, for the hands that play it. */
  get beat() { const P = this.piece; if (!P) return 0; const t = this.ctx.currentTime - this.from, B = P.beats; while (this.mark < B.length - 2 && B[this.mark + 1] <= t) this.mark++; const a = B[this.mark], b = B[this.mark + 1]; return this.mark + clamp((t - a) / (b - a), 0, 1); }
  _keep(src) { this.live.add(src); src.onended = () => this.live.delete(src); }
  _sample(map, note, to, t, len, loud, tail) {
    let near = 0; for (const n of map.keys()) if (Math.abs(n - note) < Math.abs(near - note)) near = n; if (!near) return; const { ctx } = this, s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = map.get(near); s.playbackRate.value = 2 ** ((note - near) / 12); g.gain.setValueAtTime(loud, t); g.gain.setTargetAtTime(0, t + len, tail); s.connect(g).connect(to); s.start(t); s.stop(t + len + tail * 6); this._keep(s);
  }
  _note({ who, note, len, loud }, t) {
    const { ctx, wire } = this; t = Math.max(t, ctx.currentTime);
    if (who === 'string') return this._sample(this.strings, note, wire.string, t, len, loud * loud * 1.25, 0.16); if (who === 'bass') return this._sample(this.basses, note, wire.bass, t, len, loud, 0.05);
    const g = ctx.createGain(); g.connect(wire[who]);
    if (who === 'brush') { const s = ctx.createBufferSource(); s.buffer = this.hiss; s.loop = true; s.playbackRate.value = 0.9 + 0.2 * this.rnd(); if (note) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + len * 0.4); g.gain.linearRampToValueAtTime(loud * 0.25, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.05); } else { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.006); g.gain.setTargetAtTime(0, t + 0.012, len * 0.32); } s.connect(g); s.start(t, this.rnd() * 0.8); s.stop(t + len * 2 + 0.1); return this._keep(s); }
    const rise = who === 'pad' ? 0.05 : who === 'pipe' ? 0.045 : 0.03, stay = Math.max(rise + 0.01, len - 0.05), swell = len > 0.5 ? 1.12 : 1; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * 0.86, t + rise); g.gain.linearRampToValueAtTime(loud * swell, t + rise + (stay - rise) * 0.45); g.gain.linearRampToValueAtTime(loud * 0.8, t + stay); g.gain.linearRampToValueAtTime(0, t + stay + 0.08);
    for (const cents of who === 'reed' ? [-4.5, 4.5] : [0]) { const o = ctx.createOscillator(); o.setPeriodicWave(who === 'pipe' ? this.pipes : this.reeds); o.frequency.value = 440 * 2 ** ((note - 69) / 12); o.detune.setValueAtTime(cents - (who === 'pipe' ? 14 : 0), t); if (who === 'pipe') { o.detune.linearRampToValueAtTime(0, t + 0.06); if (len > 0.7) for (let q = 0.35, k = 1; q < len; q += 0.095, k = -k) o.detune.linearRampToValueAtTime(k * 5, t + q); } o.connect(g); o.start(t); o.stop(t + stay + 0.12); this._keep(o); }
  }
}
