# Caving

Caves are entered on foot with E at a mouth in the valley. Inside, the valley is not drawn: the cave has its own scene, its own body physics and its own sound, and gives the frame loop back on the way out.

## Where things are

- `game/caves/index.js`: the only part that loads with the game. Mouth positions, the E prompt, the map pin, the pause-menu arm, and five hook lines in `game/main.js`. Everything else is fetched on entry.
- `game/caves/sites.js`: the list of caves. `game/caves/sites/<id>.js`: one cave each, as stations along a thread (floor point, clear width, clear height).
- `game/caves/passage.js`, `body.js`: the passage and the caver. No page and no graphics, so `tools/caves.mjs` runs them in plain Node.
- `game/caves/rock.js`, `air.js`, `lens.js`, `hands.js`, `sound.js`, `mouth.js`, `runtime.js`: what is drawn and heard.

## How fit works

The caver has a posture (stand, stoop, crawl, flat), may be turned sideways, and has lungs that fill and empty. Each combination needs a clear width and height. Chest depth runs from 20 cm breathed out to 26 cm full. A passage narrower than the chest as it is now holds the body until the breath goes out; pushing against it jams the body tighter, and letting go frees it. The rock drawn is never nearer than the section the body is measured against.

## Keys

W S move, A D shift, mouse looks. C lower, Space rise, Q turn sideways, Shift breathe out and hold, F lamp. Gamepad: B, A, left trigger, right trigger. Leaving is always possible from the pause menu.

## Adding a cave

Write `game/caves/sites/<id>.js` and add one line to `game/caves/sites.js`. No other file changes. Run `node tools/caves.mjs`: a scripted caver must get to the far end and back out, and a clumsy one must not be trapped.

## Checks

- `node tools/caves.mjs [id] [-v]`
- In the browser, `?stats=1` works inside a cave as it does outside.
