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

const FIELDS = ['w', 'h', 'n', 'roll', 'rough', 'mud', 'wet'], DEFAULT = { n: 3, roll: 0, rough: 1, mud: 0, wet: 0.6 };

export class Passage {
  /** `st`: stations in order, each { p: [x, y, z] on the floor line, w, h, and optionally n, roll, rough, mud, wet, tag }. */
  constructor(def) {
    this.id = def.id; this.def = def;
    const st = def.st.map((s) => ({ ...DEFAULT, ...s })), fine = [], tmp = [0, 0, 0];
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
  /** A point in the section at `s`: `u` metres to the right of the thread and `v` above the floor line. */
  point(s, u, v, out = [0, 0, 0]) {
    const q = this.at(s, (this._q ||= {})), c = Math.cos(q.roll), n = Math.sin(q.roll), y = v - q.h / 2, ru = u * c - y * n, rv = u * n + y * c + q.h / 2;
    for (let k = 0; k < 3; k++) out[k] = q.pos[k] + q.R[k] * ru + q.U[k] * rv;
    return out;
  }
}

/** Builds the passages of a cave from its site description. */
export function openCave(site) {
  const passages = site.passages.map((d) => new Passage(d)), by = Object.fromEntries(passages.map((p) => [p.id, p]));
  return { site, passages, by, main: passages[0] };
}
