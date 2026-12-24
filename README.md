# Oberland

An open-world extreme-sports sandbox set in the Lauterbrunnen valley, at 1:1 scale, running in the browser.
Ski, snowboard, wingsuit (with a parachute to land), fly Superman-style, or bounce through the valley on a
ridiculous pogo stick. Switch sport at any moment with keys 1–6.

The world is 8.2 × 8.2 km around Lauterbrunnen, Mürren, Wengen, Gimmelwald and Stechelberg, built from Swiss
open survey data: 2 m terrain, 3,988 buildings with their real roof shapes, 444,000 trees placed where the
surface model shows a real crown (at its measured height), 300+ streams including the Staubbach and Mürrenbach
falls, roads, railways and working cable cars.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # static site in ./out — host it anywhere
```

Needs a WebGL2 browser. Medium graphics are tuned for a MacBook Air: the render resolution eases up and down by itself
to hold 60 fps. Low, Medium and High can be switched while playing (press M). First load downloads about 25 MB of world
data; every file is addressed by its content hash, so later visits come from the browser cache.

## Controls

| | |
| --- | --- |
| WASD / arrows | move, steer, lean |
| Mouse | look (click the view to capture the pointer, or hold a button and drag) · scroll to zoom |
| Space | jump · hold and release to pop on skis/board · wind up the pogo · wingsuit: jump, then parachute |
| F | in a long fall: open the wingsuit |
| Shift | run · tuck · boost |
| E · Q | get on a lift or train, sit down, start a line · grab or parachute · brake |
| Esc | pause |
| C | descend (flying) |
| 1–6 | on foot, ski, snowboard, wingsuit, fly, pogo |
| 7 | the ski shop in Mürren, beside the bar |
| J | stamp book |
| M | map, travel, time of day, snow line, graphics |
| T, [ ] | step / scrub the time of day |
| R | rewind 3 seconds · hold to go back to the start of the run |
| P | through your own eyes (hold for a glance) |
| K | look back at yourself (hold for a glance) |
| Q, E on the jet wing | barrel roll |
| O | photo mode (drag to look, Enter saves the picture) |
| N | sound on or off |
| Gamepad | sticks move/look, A jump, B descend, X action, RT boost, LT brake, LB/RB change sport, Y map, Back rewind, Start pause |

URL parameters for sharing a moment: `?spawn=murren-edge&sport=wingsuit&t=17.5&q=high`. `?stats=1` shows frame rate, draw
calls, triangles and render resolution. `?auto=1` skips the title for scripted runs. The game remembers where you were.

## How it is put together

```
app/, components/     Next.js shell (static export); the game is one client component
game/
  main.js             boot, game states, main loop, event bus, quality presets
  clock.js            fixed 1/120 s physics steps with interpolated drawing
  resolution.js       adaptive render resolution
  settings.js         stored and URL values, validated
  views.js            title view, photo mode, the glide into play
  data.js             loads and decodes the baked world in public/data
  terrain.js          heightfield queries + chunked-LOD terrain, snow/rock/grass/forest shading,
                      GPU-baked sun-shadow and sky-visibility map for the whole valley
  lighting.js         shared material hooks (every lit object reads the same terrain shadows)
  sky.js, post.js     sun position by time of day, sky and clouds, image-based light, haze, bloom, tone mapping
  trees.js            instanced forests streamed in chunks, four detail levels
  atmosphere.js       the scattering model behind sun, sky and haze colours
  detail.js, grass.js rock, snow and turf textures made at load; grass blades near the rider
  buildings.js        houses (timber, plaster, windows, eaves, roof snow)
  props.js, kit.js    balconies, signs, lamps, fences, benches; the mesh builder and material they share
  lifts.js            cable cars and chairlifts, with a path to follow for each cabin
  water.js            river, streams, waterfalls and spray
  surface.js          the smoothed ground the physics rides on
  collision.js        walls, roofs and trunks, for the sports and the camera
  flow.js, rewind.js  flow meter and combo chain; the last 30 seconds, to step back into
  character.js        the rider: springs and IK (poses.js), gear (gear.js), wipeouts (ragdoll.js)
  fx.js, particles.js tracks, spray, contact shadow, wing-tip trails; the snow particle pool
  sports/             one module per sport + shared helpers; sports/index.js is the registry
  horizon.js          hides what lies behind a ridge; batches what is left into few draws
  transit.js          riding: cable cars, chairs and trains (transit/: track, coaches, stations)
  village.js          the bar and its balcony, the punch stall, the ski shops and what you wear (village/)
  life.js             people, skiers, animals, birds and flyers (life/), all from one pose table
  explore.js          stamps, timed lines with a ghost, The Descent (explore/)
  weather.js          snow, fog and wind; daylight.js and lightmaps.js move the light with the clock
  audio.js            sounds, and soundscape.js for the villages, lifts and animals
  ui/                 title, map, stamp book, shop, result and settings; hud.js is the plates in play
  camera.js, input.js, places.js
tools/                data pipeline (Python) and scripted play-tests (Playwright);
                      tools/accept.mjs checks the handling in plain Node, lines.mjs rides the timed
                      lines, transit.mjs rides every lift and train
```

### Extending it

- **Input reaches the physics in fixed steps.** `input.nextStep()` replays queued presses and releases, so each one lands in
  exactly one step. Triggers are analogue: `boostAmount` and `brakeAmount` run from 0 to 1.
- **Anything rendered on the GPU once** (a baked map, a trail texture) must be made again on the `restored` event, which
  follows a lost graphics context.
- **A new sport** is one file in `game/sports/` exporting `{ id, name, key, hint, camera, enter, update, stat }`,
  added to the list in `sports/index.js`. `update(player, input, dt, world)` owns the physics and sets
  `player.vis` (pose, gear) for the character.
- **Achievements, scoring, missions**: subscribe to `game.events` (`trick`, `land`, `crash`, `bounce`, `chute`,
  `sport`, or `*` for everything). Nothing in the sports knows about the HUD.
- **Multiplayer**: a player is `{ pos, vel, quat, yaw, vis }` plus a sport id, all plain data, and `Character`
  renders any such state, so remote players are extra `Character` instances fed from the network.
- **Another valley**: change the centre in `tools/common.py` and re-run the bake.

### Rebuilding the world data

```bash
pip install numpy scipy pillow pyproj rasterio ezdxf pyarrow fsspec aiohttp requests shapely
npm run bake
```

`bake_swiss.py` mosaics swisstopo rasters, `bake_overture.py` pulls lines from Overture Maps, and
`bake_world.py` writes `public/data` (heights, building meshes, tree list, masks, imagery).

## Open-source building blocks

- [three.js](https://threejs.org) — renderer, sky and cloud shader, glTF loader, PMREM image-based lighting
- [postprocessing](https://github.com/pmndrs/postprocessing) and [n8ao](https://github.com/N8python/n8ao) — bloom, tone mapping, SMAA, ambient occlusion
- The rider is adapted from the Microsoft Rocketbox avatar library (MIT, notice in `public/models/LICENSE-Microsoft-Rocketbox.txt`);
  `tools/build_rider.mjs` rebuilds `public/models/rider.glb`. Sport poses, gear and crashes are procedural
- The people, cows, sheep, ibex and dog are adapted from the same library (notice in
  `public/life/LICENSE-Microsoft-Rocketbox.txt`); `tools/build_life.mjs` rebuilds `public/life`. Birds, paragliders and
  wingsuits are modelled in code
- [Next.js](https://nextjs.org) — app shell and static export

## Data and credits

- Terrain (swissALTI3D), surface model (swissSURFACE3D Raster), aerial imagery (SWISSIMAGE) and buildings
  (swissBUILDINGS3D 2.0): © swisstopo, free geodata — source: Federal Office of Topography swisstopo
- Streams, roads, railways and lifts: © OpenStreetMap contributors (ODbL), via Overture Maps
- Distant backdrop terrain: Mapzen / AWS Terrain Tiles

## Known limits

- Tested here only with scripted physics runs and software-rendered screenshots, not on a real GPU at speed.
- Buildings collide as oriented boxes, so steep roofs are walkable flat tops.
- Keyboard, mouse and gamepad only — no touch controls yet.
