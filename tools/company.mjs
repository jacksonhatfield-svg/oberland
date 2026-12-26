// Company for a room: scripted riders who ride the timed lines over and over, on the real terrain with the real handling, and tell the
// room where they are exactly as a browser would. For trying riding together alone, and for filling a room in a test.
//   node tools/company.mjs [server] [room] [riders] [line ids, comma separated]
//   node tools/company.mjs ws://127.0.0.1:8787 test 6 murren,wall
// A server that lists its allowed sites (ALLOWED_ORIGINS) turns these riders away: they come from no site.
process.removeAllListeners('warning');
import { decode, valley } from './valley.mjs';
import { person, steer } from './lines.mjs';
import { BYTES, VERSION, gather, pack, snapshot } from '../game/net/wire.js';
const { LineRun } = await import('../game/explore/run.js'), { LINES } = await import('../game/explore/lines.js');

const [server = 'ws://127.0.0.1:8787', room = 'test', count = '6', only = ''] = process.argv.slice(2), STEP = 1 / 120, EVERY = 125, REST = 4; // ms between states; seconds at the bottom before the next run
const NAMES = ['Anna', 'Beat', 'Corinne', 'Dario', 'Elsa', 'Fritz', 'Greta', 'Hans', 'Ida', 'Jonas', 'Klara', 'Luca', 'Mia', 'Noah', 'Olga'];
const JACKETS = ['clay', 'ochre', 'pine', 'spruce', 'oat', 'glacier', 'plum', 'snow', 'coal', 'heather', 'ember', 'signal'], TROUSERS = ['tar', 'ink', 'dune', 'slate', 'olive', 'moss', 'stone', 'sand', 'brick', 'night', 'chalk'], HELMETS = ['soot', 'bone', 'mustard', 'coal', 'rust', 'red', 'fjord', 'yellow', 'ice', 'green'];
const lines = LINES.filter((l) => !only || only.split(',').includes(l.id)); if (!lines.length) { console.log(`No such line. There are: ${LINES.map((l) => l.id).join(', ')}`); process.exit(1); }
const V = await valley(decode()), n = Math.max(1, Math.min(15, +count || 6));

function rider(k) {
  const g = V.G(), name = NAMES[k % NAMES.length], state = snapshot(), bytes = new ArrayBuffer(BYTES), t0 = performance.now(); let line, run, who, rest = k * 2.5, ws = null, said = 0, runs = 0;
  const start = () => { line = lines[(k + runs++) % lines.length]; run = new LineRun(line, (x, z) => V.terrain.height(x, z)); who = person(0.5 + ((k * 37) % 50) / 100, k * 13 + runs); const s = line.start; g.at(s.x, s.z, s.yaw); g.set(line.sport); };
  const dial = () => {
    ws = new WebSocket(`${server}/room/${room}`); ws.binaryType = 'arraybuffer';
    ws.addEventListener('open', () => ws.send(JSON.stringify({ t: 'hello', v: VERSION, name, look: `${JACKETS[k % JACKETS.length]}.${TROUSERS[(k * 3) % TROUSERS.length]}.${HELMETS[(k * 5) % HELMETS.length]}` })));
    ws.addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data.includes('"welcome"')) console.log(`${name} is in ${room}`); });
    ws.addEventListener('close', (e) => { if (e.code === 4001) console.log(`${name}: the room is full`); else setTimeout(dial, 3000); }); ws.addEventListener('error', () => {});
  };
  start(); dial();
  return {
    /** Ride on by `dt` seconds of real time. */
    step(dt) {
      for (let left = Math.min(dt, 0.25); left > 0; left -= STEP) {
        if (rest > 0) { rest -= STEP; if (rest <= 0 && run.done) start(); continue; }
        const inp = steer(g, run, line, { who }); if (!inp) { rest = REST; g.p.vel.set(0, 0, 0); continue; }
        g.step(STEP, inp); run.step(g.p.pos, STEP, g.p.onGround); if (run.time > (line.limit || 240) + 30) rest = 0.5, run.done = true; // lost: start again
      }
      const now = performance.now(); if (ws?.readyState !== 1 || now - said < (rest > 0 ? 2000 : EVERY)) return; said = now;
      g.p.sport = g.sport.id; ws.send(pack(gather(g.p, now - t0, null, false, state), bytes));
    },
  };
}

const riders = Array.from({ length: n }, (_, k) => rider(k)); let last = performance.now();
console.log(`${n} riders for room ${room} at ${server}, on ${lines.map((l) => l.id).join(', ')}. Ctrl+C sends them home.`);
setInterval(() => { const now = performance.now(), dt = (now - last) / 1000; last = now; for (const r of riders) r.step(dt); }, 25);
