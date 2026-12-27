// The music, checked without a browser: when it is wanted, how it fades towards the bar, and that a piece is put down and picked up rather than started again.
//   node tools/music.mjs
import { existsSync } from 'node:fs';
import { LEVEL, Music, TRACKS, shuffle, wanted } from '../game/music.js';

let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else { failed++; console.log(`FAIL  ${name}${detail ? `: ${detail}` : ''}`); } };

// --- when
const on = { playing: true, sound: true, sport: 'ski', bar: 2000 };
check('on skis, on a board and in the suit', ['ski', 'board', 'wingsuit'].every((sport) => wanted({ ...on, sport }) === 1));
check('not on foot, not flying, not on a pogo stick', ['walk', 'superman', 'supersonic', 'pogo'].every((sport) => wanted({ ...on, sport }) === 0));
check('not in a menu and not with the sound off', wanted({ ...on, playing: false }) === 0 && wanted({ ...on, sound: false }) === 0);
check('nothing at the bar, all of it well away, and in between', wanted({ ...on, bar: 20 }) === 0 && wanted({ ...on, bar: 150 }) === 0 && wanted({ ...on, bar: 290 }) === 1 && wanted({ ...on, bar: 220 }) === 0.5, `${wanted({ ...on, bar: 220 })}`);
{ const far = Array.from({ length: 300 }, (_, i) => wanted({ ...on, bar: i * 2 })); check('nearer the bar is never louder', far.every((v, i) => !i || v >= far[i - 1])); }

// --- which
{ let bad = 0, last = -1; for (let k = 0; k < 400; k++) { const o = shuffle(4, last); if (o[0] === last || [...o].sort().join() !== '0,1,2,3') bad++; last = o[3]; } check('every piece once a round, never the same twice running', !bad, `${bad} rounds`); check('one piece alone just comes round again', shuffle(1, 0).join() === '0'); }

// --- the player, with an element and a context that only keep count
{
  const log = []; class El { constructor() { this.paused = true; this.on = {}; } addEventListener(k, f) { this.on[k] = f; } play() { this.paused = false; log.push(`play ${this.src}`); return Promise.resolve(); } pause() { this.paused = true; log.push('pause'); } removeAttribute() {} } globalThis.Audio = undefined;
  const gain = { value: 0, to: 0, setTargetAtTime(v) { this.to = v; } }, ctx = { currentTime: 0, createGain: () => ({ gain, connect: (x) => x, disconnect() {} }), createMediaElementSource: () => ({ connect: (x) => x }), destination: {} };
  const tracks = [{ file: '/a', title: 'A', by: 'x', gain: 1 }, { file: '/b', title: 'B', by: 'y', gain: 0.5 }], said = [];
  const g = { audio: { ctx, active: true, muted: false, volume: 0.8 }, state: 'playing', sport: { id: 'ski' }, player: { pos: { x: 0, z: 0 } }, village: { spots: [{ id: 'bar', x: 1000, z: 0 }] }, settings: { get: () => 50 }, events: { emit: (k, t) => said.push(t.title) } };
  globalThis.Audio = El; const m = new Music(g, tracks); clearInterval(m.timer); const run = (s) => { for (let t = 0; t < s; t += 0.2) m.tick(0.2); };
  run(2); check('nothing in the first moments of a ride', !m.piece && !log.length); run(2); check('then a piece begins and is named', !!m.piece && log.length === 1 && said.length === 1, log.join());
  check('at its share of the volume', Math.abs(gain.to - 0.8 * 0.5 * LEVEL * m.piece.gain) < 1e-6, `${gain.to}`);
  const first = m.piece; g.sport.id = 'walk'; run(1); check('skis off: it fades at once and plays on for a moment', gain.to === 0 && !m.el.paused); run(7); check('and is then put down', m.el.paused && m.piece === first);
  g.sport.id = 'ski'; run(0.4); check('skis on: the same piece goes on', !m.el.paused && m.piece === first && log.filter((l) => l.startsWith('play')).length === 2 && said.length === 1, log.join());
  g.state = 'paused'; g.audio.active = false; run(0.2); check('a menu stops it there', m.el.paused && gain.to === 0); g.state = 'playing'; g.audio.active = true; run(0.4); check('and playing takes it up again', !m.el.paused && gain.to > 0);
  g.player.pos.x = 900; run(0.4); check('at the bar there is none of it', gain.to === 0); g.player.pos.x = 0; run(0.4);
  g.audio.muted = true; run(0.4); check('nor with the sound off', gain.to === 0); g.audio.muted = false; run(0.4);
  m.el.on.ended(); check('when a piece is over there is quiet first', !m.piece && m.rest >= 10); run(9); check('for a while', !m.piece); run(20); check('then the other piece', !!m.piece && m.piece !== first && said.length === 2, said.join());
  m.el.on.error(); run(30); check('a piece that will not load is passed over', !!m.piece); m.dispose();
  const none = new Music(g, []); check('with no pieces there is nothing to do', !none.timer); none.tick(1);
}

// --- the pieces themselves
{ const missing = TRACKS.filter((t) => !existsSync(new URL(`../public${t.file}`, import.meta.url))).map((t) => t.file); check('every piece is there to be played', !missing.length, missing.join());
  const bare = TRACKS.filter((t) => !t.title || !t.by || !t.licence || !t.from || !t.site || !(t.gain > 0.2 && t.gain < 2) || (/Attribution/.test(t.licence) && !t.terms)).map((t) => t.title); check('and has what its credit needs', !bare.length, bare.join());
  check('no piece is listed twice', new Set(TRACKS.map((t) => t.file)).size === TRACKS.length); }

console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
