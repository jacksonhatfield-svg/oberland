// Air tricks for skis, board and pogo. Rotations start only from a fresh press in the air, never from a key that was
// already held at take-off, and are timed to finish before the predicted landing.
import { clamp, damp } from './common.js';

const TAU = Math.PI * 2, MIN_FLIP = 0.62, MIN_SPIN = 0.45, QUICK = 9; // seconds a flip or half a turn needs; how fast another half turn may be added, in radians a second
const SURE = 0.3, REAL = 0.9; // seconds: flying off a bump, a key counts as asking for a trick once it has been held this long since it was pressed in the air, in a jump that lasts at least so long

export function startAir(p) {
  p.air = 0; p.flipReady = p.spinReady = p.flipOn = p.spinOn = p.grabbing = false;
  p.stale = p.moreFlip = 0; p.late = false; p.flipT = 1; p.flipDir = 1; p.flipA = 0; p.flips = 0; p.spinA = p.spinTo = p.spinV = p.flipAsk = p.spinAsk = p.sideX = p.sideY = 0; p.grabT = 0; p.grab ||= 0;
}

/** Advance flips (W/S), spins (A/D) and grabs (E). p.landIn is the time left before touch-down; `rate` is the spin in radians a second, `flip` how much quicker than usual it goes over.
 *  `bump`: nobody jumped, the ground fell away. Then the keys mostly still mean steer and brake, so it takes real air and a press that lasts to make them a trick. */
export function airTricks(p, inp, dt, rate, flip = 1, bump = false) {
  const mx = inp.moveX, my = inp.moveY, left = p.landIn, real = p.air + left >= REAL;
  p.flipAsk = Math.abs(my) > 0.5 && p.flipReady ? p.flipAsk + dt : 0; p.spinAsk = Math.abs(mx) > 0.5 && p.spinReady ? p.spinAsk + dt : 0; const flips = !bump || real && p.flipAsk > SURE, spins = !bump || real && p.spinAsk > SURE;
  if (Math.abs(my) < 0.3) { p.flipReady = true; p.flipOn = false; }
  if (Math.abs(mx) < 0.3) { p.spinReady = true; p.spinOn = false; }

  const sx = Math.abs(mx) > 0.5 ? Math.sign(mx) : 0, sy = Math.abs(my) > 0.5 ? Math.sign(my) : 0; // straight from one key to the other is a press of its own
  if (p.sideX && sx === -p.sideX) { p.spinReady = true; p.spinOn = false; } if (p.sideY && sy === -p.sideY) { p.flipReady = true; p.flipOn = false; } const tapX = !bump && sx && sx !== p.sideX, tapY = !bump && sy && sy !== p.sideY; p.sideX = sx; p.sideY = sy;
  if ((tapX && p.spinReady && left < MIN_SPIN || tapY && p.flipReady && left < MIN_FLIP / flip) && p.air > 0.25) p.late = true; // the key was right, only the ground is too near: the rider is told

  p.stale = !bump && left > MIN_SPIN && (Math.abs(mx) > 0.5 && !p.spinReady && !p.spinOn || Math.abs(my) > 0.5 && !p.flipReady && !p.flipOn) ? p.stale + dt : 0; if (p.stale) p.stuck = Math.abs(mx) > 0.5 && !p.spinReady && !p.spinOn ? (mx > 0 ? 'D' : 'A') : my > 0 ? 'W' : 'S'; // held since the snow, and he may well be waiting for something to happen

  if (tapY && p.flipT < 1 && p.flipReady) { p.moreFlip = sy; p.flipReady = false; p.flipOn = true; } // a second tap in the middle of a flip asks for another
  const more = p.moreFlip; if (p.flipT >= 1 && (more || Math.abs(my) > 0.5 && (p.flipReady && flips || p.flipOn)) && left >= MIN_FLIP / flip) {
    p.flipT = 0; p.flipDir = more || Math.sign(my); p.moreFlip = 0; p.flipDur = clamp(left - 0.12, 0.6 / flip, 0.9 / flip); p.flipOn = true; p.flipReady = false;
  }
  if (p.flipT < 1) {
    // if the ground comes up sooner than expected, turn faster rather than land short
    p.flipT = Math.min(1, p.flipT + dt * Math.max(1 / p.flipDur, (1 - p.flipT) / Math.max(left - 0.06, 0.08)));
    p.flipA = p.flipDir * (TAU * p.flipT - 0.45 * Math.sin(TAU * p.flipT)); if (p.flipT >= 1) { p.flipA = 0; p.flips += p.flipDir; }
  }

  const sgn = -Math.sign(mx); if (tapX && p.spinReady && p.spinTo && Math.abs(p.spinTo - p.spinA) >= 0.7) { const to = p.spinTo + sgn * Math.PI; if (Math.abs(to - p.spinA) / QUICK < left - 0.1) { p.spinTo = to; p.spinOn = true; p.spinReady = false; } else p.late = true; } // and another tap in the middle of a spin another half turn
  if (Math.abs(mx) > 0.5 && (p.spinReady && spins || p.spinOn) && left >= MIN_SPIN && Math.abs(p.spinTo - p.spinA) < 0.7) { p.spinTo += sgn * Math.PI; p.spinOn = true; p.spinReady = false; }
  const go = p.spinTo - p.spinA, top = clamp(Math.abs(go) / Math.max(left - 0.1, 0.05), rate, 11);
  p.spinV += (clamp(go * 9, -top, top) - p.spinV) * damp(16, dt); p.spinA += p.spinV * dt;

  if (inp.pressed.has('action') && left > 0.3) p.grabbing = true;
  if (inp.released.has('action') || left < 0.18) p.grabbing = false;
  p.grab += ((p.grabbing ? 1 : 0) - p.grab) * damp(12, dt); if (p.grabbing) p.grabT += dt;
}

/** Name and score the jump that just ended; null if there is nothing worth naming. */
export function scoreAir(p, clean, wasSwitch) {
  const spin = Math.round(Math.abs(p.spinA) / Math.PI) * 180, flips = Math.abs(p.flips), grab = p.grabT > 0.25 ? p.grabT : 0;
  if (p.air < 0.9 && !spin && !flips && !grab) return null;
  const bits = []; if (wasSwitch && (spin || flips)) bits.push('Switch');
  if (spin) bits.push(spin); if (flips) bits.push((flips > 1 ? ['', '', 'Double ', 'Triple '][flips] || flips + 'x ' : '') + (p.flips > 0 ? 'Frontflip' : 'Backflip')); if (grab) bits.push('Grab');
  const fair = clean ? 1 : 0.5, plain = p.air * 60 + (spin / 180) * 120 + flips * 300 + grab * 150, points = Math.round((plain + 260 * Math.max(0, p.air - 0.7)) * fair); // a long flight is worth more points, but no more Flow
  return { air: p.air, spin, flips, grab, clean, switch: wasSwitch, name: bits.join(' ') || 'Big air', points, flow: Math.min(30, (plain * fair) / 20) };
}
