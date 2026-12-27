// A cave is a set of passages. A passage is a thread through the rock with a cross-section at every step: clear width and
// height, how square the section is, and how it leans. The picture and the body both read the same sections, so what
// looks too tight is too tight. Nothing here touches the page or the graphics card: tools/caves.mjs runs it in plain Node.

export const DS = 0.05; // metres between samples along the thread

const smooth = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Radius of a superellipse of half-axes a and b, towards the direction (c, s). n = 2 is an ellipse, larger is squarer. */
export function radius(a, b, n, c, s) {
  return Math.pow(Math.pow(Math.abs(c) / a, n) + Math.pow(Math.abs(s) / b, n), -1 / n);
}

/** The clear radius of a section `a` (as `at` returns it) towards (c, s): the roof and the floor each have their own squareness. */
export const reach = (a, c, s) => radius(a.w / 2, a.h / 2, s < 0 ? a.nf : a.n, c, s);
/** How high the floor and the roof of section `a` stand above its floor line, `x` metres to the side: [floor, roof]. */
export function span(a, x, out = [0, 0]) {
  const t = Math.min(0.999, Math.abs(x) / (a.w / 2)), b = a.h / 2;
  out[0] = b - b * Math.pow(1 - Math.pow(t, a.nf), 1 / a.nf); out[1] = b + b * Math.pow(1 - Math.pow(t, a.n), 1 / a.n); return out;
}

/** Centripetal Catmull-Rom through four points, at t in 0..1 between b and c: no loops or overshoot between uneven stations. */
function spline(a, b, c, d, t, out) {
  const knot = (p, q) => Math.max(1e-4, Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])));
  const t0 = 0, t1 = t0 + knot(a, b), t2 = t1 + knot(b, c), t3 = t2 + knot(c, d), u = t1 + (t2 - t1) * t;
  for (let k = 0; k < 3; k++) {
    const a1 = (a[k] * (t1 - u) + b[k] * (u - t0)) / (t1 - t0), a2 = (b[k] * (t2 - u) + c[k] * (u - t1)) / (t2 - t1), a3 = (c[k] * (t3 - u) + d[k] * (u - t2)) / (t3 - t2);
    const b1 = (a1 * (t2 - u) + a2 * (u - t0)) / (t2 - t0), b2 = (a2 * (t3 - u) + a3 * (u - t1)) / (t3 - t1);
    out[k] = (b1 * (t2 - u) + b2 * (u - t1)) / (t2 - t1);
  }
  return out;
}

const FIELDS = ['w', 'h', 'n', 'nf', 'roll', 'rough', 'mud', 'wet'], DEFAULT = { n: 3, roll: 0, rough: 1, mud: 0, wet: 0.6 };

export class Passage {
  /** `st`: stations in order, each { p: [x, y, z] on the floor line, w, h, and optionally n, roll, rough, mud, wet, tag }. */
  constructor(def) {
    this.id = def.id; this.def = def;
    const st = def.st.map((s) => { const a = { ...DEFAULT, ...s }; a.nf ??= a.n; return a; }), fine = [], tmp = [0, 0, 0]; // `nf` squares the floor apart from the roof: a room has a flat floor under an arched roof
    // walk the spline in small steps, noting the distance and which stations each step lies between
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[Math.max(0, i - 1)].p, b = st[i].p, c = st[i + 1].p, d = st[Math.min(st.length - 1, i + 2)].p;
      const steps = Math.max(4, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / 0.01));
      for (let k = i ? 1 : 0; k <= steps; k++) { spline(a, b, c, d, k / steps, tmp); fine.push([tmp[0], tmp[1], tmp[2], i + k / steps]); }
    }
    let run = 0; const at = [0];
    for (let i = 1; i < fine.length; i++) { run += Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1], fine[i][2] - fine[i - 1][2]); at.push(run); }
    const n = (this.count = Math.max(2, Math.floor(run / DS) + 1)); this.len = (n - 1) * DS;
    this.pos = new Float32Array(n * 3); this.T = new Float32Array(n * 3); this.R = new Float32Array(n * 3); this.U = new Float32Array(n * 3); this.k = new Float32Array(n);
    for (const f of FIELDS) this[f] = new Float32Array(n);
    this.marks = st.map(() => 0); // where each station fell along the thread
    for (let i = 0, j = 0; i < n; i++) {
      const s = i * DS; while (j < fine.length - 2 && at[j + 1] < s) j++;
      const f = clamp((s - at[j]) / Math.max(1e-6, at[j + 1] - at[j]), 0, 1), p = fine[j], q = fine[j + 1], k = p[3] + (q[3] - p[3]) * f;
      for (let c = 0; c < 3; c++) this.pos[i * 3 + c] = p[c] + (q[c] - p[c]) * f;
      const a = Math.min(st.length - 2, Math.floor(k)), t = smooth(clamp(k - a, 0, 1)); this.k[i] = k;
      for (const name of FIELDS) this[name][i] = st[a][name] + (st[a + 1][name] - st[a][name]) * t;
    }
    for (let a = 0, i = 0; a < st.length; a++) { while (i < n - 1 && this.k[i] < a) i++; this.marks[a] = i * DS; }
    // the frame: T along the thread, R to the right of someone looking along it, U from floor to roof. Where the thread stands
    // on end the frame is carried along rather than taken from gravity, so a shaft does not spin.
    let rx = 1, ry = 0, rz = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3; let tx = this.pos[b] - this.pos[a], ty = this.pos[b + 1] - this.pos[a + 1], tz = this.pos[b + 2] - this.pos[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const flat = Math.hypot(tx, tz), gx = -tz / (flat || 1), gz = tx / (flat || 1); // cross(T, up), levelled
      if (i === 0) { rx = gx; ry = 0; rz = gz; }
      const d = rx * tx + ry * ty + rz * tz; rx -= d * tx; ry -= d * ty; rz -= d * tz; // carried along
      const g = smooth(clamp((flat - 0.15) / 0.35, 0, 1)); rx += (gx - rx) * g; ry += (0 - ry) * g; rz += (gz - rz) * g;
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      this.T.set([tx, ty, tz], i * 3); this.R.set([rx, ry, rz], i * 3);
      this.U.set([ry * tz - rz * ty, rz * tx - rx * tz, rx * ty - ry * tx], i * 3); // cross(R, T)
    }
  }

  /** Everything about the section at distance `s`, written into `out` and returned. */
  at(s, out = {}) {
    const f = clamp(s / DS, 0, this.count - 1), i = Math.min(this.count - 2, Math.floor(f)), t = f - i, j = i + 1;
    for (const v of ['pos', 'T', 'R', 'U']) { const a = this[v], o = (out[v] ||= [0, 0, 0]); for (let c = 0; c < 3; c++) o[c] = a[i * 3 + c] + (a[j * 3 + c] - a[i * 3 + c]) * t; }
    for (const name of FIELDS) out[name] = this[name][i] + (this[name][j] - this[name][i]) * t;
    return out;
  }
  /** The narrowest and the lowest the passage gets between two distances: what a body lying along it has to fit. */
  gauge(s0, s1, out = {}) {
    if (s0 > s1) { const t = s0; s0 = s1; s1 = t; }
    const a = clamp(Math.floor(s0 / DS), 0, this.count - 1), b = clamp(Math.ceil(s1 / DS), 0, this.count - 1); let w = 1e9, h = 1e9;
    for (let i = a; i <= b; i++) { if (this.w[i] < w) w = this.w[i]; if (this.h[i] < h) h = this.h[i]; }
    out.w = w; out.h = h; return out;
  }
  /**
   * The section that (x, y, z) lies in or nearest to, as a distance along the thread: nearest by how far the point is outside
   * each section's own width and height, not by distance to the thread, which in a hall is a long way overhead.
   */
  nearest(x, y, z) {
    const p = this.pos, T = this.T, R = this.R, U = this.U, far = (i) => {
      const k = i * 3, dx = x - p[k], dy = y - p[k + 1], dz = z - p[k + 2], t = dx * T[k] + dy * T[k + 1] + dz * T[k + 2], r = Math.abs(dx * R[k] + dy * R[k + 1] + dz * R[k + 2]) - this.w[i] / 2, v = Math.abs(dx * U[k] + dy * U[k + 1] + dz * U[k + 2] - this.h[i] / 2) - this.h[i] / 2;
      return t * t + (r > 0 ? r * r : 0) + (v > 0 ? v * v : 0);
    };
    let best = 0, bd = 1e18; for (let i = 0; i < this.count; i += 4) { const d = far(i); if (d < bd) { bd = d; best = i; } }
    for (let i = Math.max(0, best - 4); i <= Math.min(this.count - 1, best + 4); i++) { const d = far(i); if (d < bd) { bd = d; best = i; } }
    return best * DS;
  }
  /** A point in the section at `s`: `u` metres to the right of the thread and `v` above the floor line. */
  point(s, u, v, out = [0, 0, 0]) {
    const q = this.at(s, (this._q ||= {})), c = Math.cos(q.roll), n = Math.sin(q.roll), y = v - q.h / 2, ru = u * c - y * n, rv = u * n + y * c + q.h / 2;
    for (let k = 0; k < 3; k++) out[k] = q.pos[k] + q.R[k] * ru + q.U[k] * rv;
    return out;
  }
}

/**
 * Builds the passages of a cave from its site description, and works out how they join.
 * `site.links`: { from: 'id', s, side: 'left' | 'right', to: 'id' } is a side passage leaving through one wall at `s`, and
 * { from: 'id', to: 'id' } carries on from the end of one passage into the start of the next. A side passage begins inside the
 * passage it leaves, and is entered where its own thread comes out through the wall.
 * `site.water`: { in: 'id', s0, s1, level } is water lying level in a passage, `level` metres over the floor at s0.
 */
export function openCave(site) {
  const passages = site.passages.map((d) => new Passage(d)), by = Object.fromEntries(passages.map((p) => [p.id, p])), q = {};
  const links = (site.links || []).map((l) => {
    const from = by[l.from], to = by[l.to], k = { ...l, from, to, end: l.side == null };
    if (k.end) { k.s = from.len - 0.6; k.enter = l.enter ?? 0.6; return k; }
    // walk the side passage from its start until its thread is clear of the passage it leaves
    let e = 0.3; for (; e < Math.min(to.len - 1, 16); e += 0.1) { const c = to.at(e, q), s = from.nearest(c.pos[0], c.pos[1] + 0.5, c.pos[2]), a = from.at(s, {}), u = (c.pos[0] - a.pos[0]) * a.R[0] + (c.pos[1] - a.pos[1]) * a.R[1] + (c.pos[2] - a.pos[2]) * a.R[2]; if (Math.abs(u) > a.w / 2 - 0.3 || Math.abs(s - l.s) > a.w) break; }
    k.enter = l.enter ?? Math.max(e, 0.7); k.reach = l.reach ?? Math.max(0.55, to.at(k.enter, q).w * 0.6); k.sign = l.side === 'right' ? 1 : -1; return k;
  });
  // level water lies wherever the floor is under it, so it runs on past the ends given, as far as its shores (`a` to `b`)
  const water = (site.water || []).map((w) => {
    const pass = by[w.in] || passages[0], y = pass.at(w.s0, q).pos[1] + w.level, k = { ...w, pass, y, a: w.s0, b: w.s1 }; if (w.follow) return k;
    while (k.a > 0.1 && pass.at(k.a - 0.1, q).pos[1] < y) k.a -= 0.1; while (k.b < pass.len - 0.1 && pass.at(k.b + 0.1, q).pos[1] < y) k.b += 0.1; return k;
  });
  /** Depth of water over the floor line of `pass` at `s`, in metres; zero where it is dry. */
  const depth = (pass, s) => { for (const w of water) if (w.pass === pass && s >= w.a && s <= w.b) return Math.max(0, (w.follow ? w.level : w.y - pass.at(s, q).pos[1])); return 0; };
  return { site, passages, by, main: passages[0], links, water, depth };
}
