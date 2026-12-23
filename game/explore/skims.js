// Wingsuit runs: a score that builds while you fly close to rock and counts only if you land safely. The best is kept for every edge you jump from.
import { load, save } from '../settings.js';
import { nearestPlace } from '../places.js';

const MARK = 0.25, FAST = 25; // seconds between notes of the score, for rewinds; m/s below which being close is not brave

export class Skims {
  constructor() {
    this.score = 0; this.exit = this.kept = null; this.marks = []; this.markT = 0; this.best = {}; try { const b = JSON.parse(load('skims')); for (const k in b) if (Number.isFinite(b[k]?.score)) this.best[k] = b[k]; } catch { /* nothing usable kept: start afresh */ }
  }
  /** The edge under the player. Edges without a name of their own are told apart by where they are. */
  begin(p) { const near = nearestPlace(p.pos.x, p.pos.z); this.exit = { id: near?.id || `${Math.round(p.pos.x / 300)}-${Math.round(p.pos.z / 300)}`, name: near?.name || 'Unnamed edge' }; this.score = this.markT = 0; this.kept = this.exit; this.marks.length = 0; }
  drop() { this.exit = null; this.score = 0; }
  /** After a rewind: the score as it was then, even if the flight had already ended. */
  back(seconds, flying) { if (!this.kept || !flying) return; this.exit = this.kept; this.marks.length = Math.max(0, this.marks.length - Math.round(seconds / MARK)); this.score = this.marks[this.marks.length - 1] || 0; }
  step(p, dt) { if (!this.exit || p.mode !== 'fly') return; if ((this.markT += dt) >= MARK) { this.markT = 0; this.marks.push(this.score); } if (!(p.prox > 0)) return; const v = Math.max(0, p.vel.length() - FAST); this.score += p.prox * p.prox * v * dt * 4; }
  /** A landing. Returns { score, best, name } when there was something to count, `best` telling whether it is a new one. */
  land(clean) {
    const { exit, score } = this; this.drop(); if (!exit || score < 20) return null; if (!clean) return { score: 0, best: false, name: exit.name };
    const was = this.best[exit.id]?.score || 0, now = Math.round(score); if (now > was) { this.best[exit.id] = { name: exit.name, score: now }; save('skims', JSON.stringify(this.best)); } return { score: now, best: now > was, was, name: exit.name };
  }
}
