# Caving

Caves are entered on foot with E at a mouth in the valley. Inside, the valley is not drawn: the cave has its own scene, its own body physics and its own sound, and gives the frame loop back on the way out. Leaving is always possible from the pause menu.

## The caves

| Cave | Where | What it is |
|---|---|---|
| Trümmelloch | beside the Trümmelbach, valley floor | The long one. Crawl, squeeze, a leaning rift, a tube that winds down, a drop taken feet first, a flooded canal, the hall with the fall inside the mountain, a way behind the fall, and a chimney out to a hole high in the cliff. |
| Stoubloch | the wall north of the Staubbach | The easy one. A walk in, one long flat-out crawl, and a chamber with a hole in its roof. |
| Wyssbrunnen | above Stechelberg | Up a stream, under three low roofs with less air each time, to where the water rises. |
| Schwarzloch | foot of the Mürrenfluh | The hard one. Four places that pass only with the breath out, a long rift, and a chamber where nothing drips. |

A cave is not on the map until it has been entered once. `?cave=<id>` starts at its mouth.

## Where things are

- `game/caves/index.js`: the only part that loads with the game. Mouth positions, the E prompt, the map pin, the pause-menu arm, and the hook lines in `game/main.js`. Everything else is fetched on entry.
- `game/caves/sites.js`: the list of caves. `game/caves/sites/<id>.js`: one cave each.
- `game/caves/passage.js`, `body.js`: the passages and the caver. No page and no graphics, so `tools/caves.mjs` runs them in plain Node.
- `game/caves/rock.js`, `air.js`, `lens.js`, `hands.js`, `props.js`, `water.js`, `sound.js`, `mouth.js`, `runtime.js`: what is drawn and heard.
- `public/caves/audio/`: recordings, fetched on entry. `SOURCES.md` beside them says where each came from.

## How a cave is described

A cave is a set of passages. A passage is a list of stations: a point on the floor line, the clear width and height there, how square the section is (`n`, and `nf` for the floor alone), how far it leans (`roll`), how broken the walls are (`rough`), mud and wetness. The rock drawn is never nearer than those sections, and the body is measured against the same sections, so what looks too tight is too tight.

- `links`: a side passage leaves through one wall (`{ from, s, side, to }`), or one passage carries on into the next (`{ from, to }`).
- `water`: water lying level in a passage. `falls`: water coming down.
- `blocks`: fallen rock on the floor, which the body walks round. `props`: bones, a lamp, a door. `eyes`: where the beam is sometimes given back.
- `exits`, `daylight`, `beams`: the ways out, where day reaches in, and where it comes down a hole in the roof.
- A passage with `opens: '<other passage>'` is a pot: a shaft out of that passage's roof that nobody can get into. The roof is cut open where the two meet. A `daylight` entry at its far end puts the sky there; `glow` makes that a small coin of sky that stays as bright whatever the eye has opened to, and `power` says how much day reaches the rock round it.
- `route`, `far`: the way the scripted caver is sent.

## How fit works

The caver has a posture (stand, stoop, crawl, flat, or climbing where a passage stands on end), may be turned sideways, and has lungs that fill and empty. Each combination needs a clear width and height. Chest depth runs from 20 cm breathed out to 26 cm full. A passage narrower than the chest as it is now holds the body until the breath goes out; pushing against it jams the body tighter, and letting go frees it. A drop too steep to go down head first has to be backed down. Over water there must be air for a face.

## Keys

W S move, A D shift (and push into a side passage), mouse looks. C lower, Space rise, Q turn sideways, Shift breathe out and hold, F lamp. Gamepad: B, A, left trigger, right trigger. A hint appears only after a few seconds held up by the same thing.

## Adding a cave

Write `game/caves/sites/<id>.js` and add one line to `game/caves/sites.js`. No other file changes. Run `node tools/caves.mjs`.

## Checks

- `node tools/caves.mjs [id] [-v]`: a scripted caver goes down every passage of every cave and out again, and from the far end back to the mouth; a clumsy one that leans on the keys must not be trapped; nothing may be tighter than a chest breathed out; there must be air over all water.
- In the browser, `?stats=1` works inside a cave as it does outside.
