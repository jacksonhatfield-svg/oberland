// Music for the way down: a few long, quiet pieces, one at a time, with some plain mountain between them. It is heard on skis, on a board and
// in the suit, and nowhere else: on foot the valley keeps its own sound, and towards the bar it fades until the accordion has the evening to
// itself. The pieces are streamed, never loaded whole, and go round the limiter, so the wind does not pump them. Nothing here is asked of the
// frame loop: the game is looked at five times a second, which is plenty for a fade.

/** The pieces. `gain` brings each to the same loudness (-20 LUFS: they arrive anywhere from -10 to -25). The credits are written from this list,
 * in the words each licence asks for, so a piece added here is credited without anything else being touched. */
export const TRACKS = [
  { file: '/music/wandering.mp3', title: 'Wandering', by: 'Andrewkn', licence: 'CC0 1.0', from: 'https://freesound.org/people/Andrewkn/sounds/455855/', home: 'https://freesound.org/people/Andrewkn/', site: 'Freesound', gain: 0.9 },
  { file: '/music/dunes.mp3', title: 'Dunes', by: 'Andrewkn', licence: 'CC0 1.0', from: 'https://freesound.org/people/Andrewkn/sounds/447511/', home: 'https://freesound.org/people/Andrewkn/', site: 'Freesound', gain: 1.8 },
  { file: '/music/peaks-of-winter.mp3', title: 'Peaks of Winter', by: 'Aesaire', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', from: 'https://opengameart.org/content/peaks-of-winter', site: 'OpenGameArt', gain: 0.42 },
  { file: '/music/readers-do-you-read.mp3', title: 'Readers! Do You Read?', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Reappear', from: 'https://chriszabriskie.com/reappear/', gain: 0.51 },
  { file: '/music/out-of-the-skies-under-the-earth.mp3', title: 'Out of the Skies, Under the Earth', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Reappear', from: 'https://chriszabriskie.com/reappear/', gain: 0.44 },
  { file: '/music/what-true-self.mp3', title: 'What True Self? Feels Bogus, Let\'s Watch Jason X', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Reappear', from: 'https://chriszabriskie.com/reappear/', gain: 0.62 },
  { file: '/music/virtues-inherited-vices-passed-on.mp3', title: 'Virtues Inherited, Vices Passed On', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Reappear', from: 'https://chriszabriskie.com/reappear/', gain: 0.57 },
  { file: '/music/stories-about-the-world-that-once-was.mp3', title: 'Stories About the World That Once Was', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Music from Neptune Flux', from: 'https://chriszabriskie.com/neptuneflux/', gain: 0.44 },
  { file: '/music/your-mothers-daughter.mp3', title: 'Your Mother\'s Daughter', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Music from Neptune Flux', from: 'https://chriszabriskie.com/neptuneflux/', gain: 0.61 },
  { file: '/music/that-hopeful-future.mp3', title: 'That Hopeful Future Is All I\'ve Ever Known', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Music from Neptune Flux', from: 'https://chriszabriskie.com/neptuneflux/', gain: 0.32 },
  { file: '/music/i-should-have-been-more-human.mp3', title: 'I Should Have Been More Human', by: 'Chris Zabriskie', licence: 'Creative Commons Attribution 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/', site: 'chriszabriskie.com', home: 'https://chriszabriskie.com/', album: 'Music from Neptune Flux', from: 'https://chriszabriskie.com/neptuneflux/', gain: 0.46 },
];

const RIDES = new Set(['ski', 'board', 'wingsuit']);
const NEAR = 150, FAR = 290; // metres from the bar: nothing inside the first, all of it beyond the second
export const LEVEL = 1; // with the pieces levelled and the sliders as they come, the music sits a little under the wind at speed
const LEAD = 3, REST = [10, 26], LINGER = 6; // seconds of riding before the first piece, of quiet between two, and of silence before a piece is put down
const TICK = 200, RISE = 1.6, FALL = 0.7; // milliseconds between looks at the game; seconds a fade takes, roughly, up and down

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** How much of the music the moment wants, 0 to 1. `s`: { playing, sound, sport, bar } with `bar` the metres to it. */
export function wanted(s) { return s.playing && s.sound && RIDES.has(s.sport) ? clamp((s.bar - NEAR) / (FAR - NEAR)) : 0; }
/** The order of a new round: every piece once, and never the same one twice in a row. */
export function shuffle(n, last, random = Math.random) { const o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } if (n > 1 && o[0] === last) [o[0], o[1]] = [o[1], o[0]]; return o; }

export class Music {
  constructor(game, tracks = TRACKS) {
    this.game = game; this.tracks = tracks; this.order = []; this.last = -1; this.piece = null; this.rest = LEAD; this.silent = 0; this.level = 0; this.held = false;
    let then = 0; if (tracks.length && typeof Audio !== 'undefined') this.timer = setInterval(() => { const now = performance.now(); this.tick(Math.min(5, (now - (then || now - TICK)) / 1000)); then = now; }, TICK); // by the clock: a busy page or a hidden one is looked at less often
  }
  _build(ctx) {
    const el = (this.el = new Audio()); el.preload = 'none'; el.addEventListener('ended', () => this._over()); el.addEventListener('error', () => this._over());
    this.out = ctx.createGain(); this.out.gain.value = 0; ctx.createMediaElementSource(el).connect(this.out).connect(ctx.destination);
  }
  _over() { this.piece = null; this.held = false; this.rest = REST[0] + Math.random() * (REST[1] - REST[0]); }
  _next() {
    if (!this.order.length) this.order = shuffle(this.tracks.length, this.last); const i = (this.last = this.order.shift()), t = (this.piece = this.tracks[i]);
    this.el.src = t.file; this.el.play().catch(() => this._over()); this.game.events?.emit('music', t);
  }
  /** Metres to the bar, or a long way where there is none. */
  _bar(p) { const b = (this.bar ||= this.game.village?.spots?.find((s) => s.id === 'bar')); return b ? Math.hypot(b.x - p.pos.x, b.z - p.pos.z) : 1e9; }
  tick(dt) {
    const g = this.game, a = g.audio, ctx = a?.ctx; if (!ctx || !this.tracks.length) return; if (!this.el) this._build(ctx);
    const share = (g.settings?.get('music') ?? 60) / 100, awake = !!a.active && g.state === 'playing' && !g.intro?.on;
    const want = wanted({ playing: awake, sound: !a.muted && share > 0 && a.volume > 0, sport: g.sport?.id, bar: this._bar(g.player) });
    const to = want * share * a.volume * LEVEL * (this.piece?.gain ?? 1); if (Math.abs(to - this.level) > 1e-3) { this.out.gain.setTargetAtTime(to, ctx.currentTime, (to > this.level ? RISE : FALL) / 3); this.level = to; }
    this.silent = want > 0 ? 0 : this.silent + dt;
    // a menu stops the piece where it is; so does a long walk. Either way it goes on from there
    if (this.piece && !this.held && (!awake || this.silent > LINGER)) { this.el.pause(); this.held = true; }
    if (!want) return;
    if (this.piece) { if (this.held) { this.held = false; this.el.play().catch(() => this._over()); } }
    else if ((this.rest -= dt) <= 0) this._next();
  }
  dispose() { clearInterval(this.timer); if (this.el) { this.el.pause(); this.el.removeAttribute('src'); this.out.disconnect(); } }
}
