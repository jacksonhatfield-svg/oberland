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

Needs a WebGL2 browser. A laptop with a dedicated GPU is recommended; the Graphics setting (press M) has a
Low mode for integrated graphics. First load downloads about 25 MB of world data.

## Controls

| | |
| --- | --- |
| WASD / arrows | move, steer, lean |
| Mouse | look (click the view to capture the pointer, Esc to release) |
| Space | jump · hold and release to pop on skis/board · wind up the pogo · wingsuit: jump, then parachute |
| Shift | run · tuck · boost |
| C | descend (flying) |
| 1–6 | on foot, ski, snowboard, wingsuit, fly, pogo |
| M | map, fast travel, time of day, snow line, graphics |
| T, [ ] | step / scrub the time of day |
| R | back to the last spawn · P photo mode · N mute |
| Gamepad | sticks move/look, A jump, B descend, X action, RT boost, LT brake, LB/RB change sport, Y map |

URL parameters for sharing a moment: `?spawn=murren-edge&sport=wingsuit&t=17.5&q=high`.

## How it is put together

```
app/, components/     Next.js shell (static export); the game is one client component
game/
  main.js             boot, main loop, event bus, quality presets
  data.js             loads and decodes the baked world in public/data
  terrain.js          heightfield queries + chunked-LOD terrain, snow/rock/grass/forest shading,
                      GPU-baked sun-shadow and sky-visibility map for the whole valley
  lighting.js         shared material hooks (every lit object reads the same terrain shadows)
  sky.js, post.js     sun position by time of day, sky and clouds, image-based light, haze, bloom, tone mapping
  trees.js            instanced forests streamed in chunks, two detail levels
  buildings.js        buildings (procedural timber, plaster, windows, shutters, snow) and cable cars
  water.js            streams, waterfalls and mist
  character.js        rigged rider, procedural pose solver, all the gear
  sports/             one module per sport + shared helpers; sports/index.js is the registry
  camera.js, input.js, hud.js, audio.js, particles.js, places.js
tools/                data pipeline (Python) and scripted play-tests (Playwright)
```

### Extending it

- **A new sport** is one file in `game/sports/` exporting `{ id, name, key, hint, camera, enter, update, stat }`,
  added to the list in `sports/index.js`. `update(player, input, dt, world)` owns the physics and sets
  `player.vis` (pose, gear) for the character.
- **Achievements, scoring, missions**: subscribe to `game.events` (`trick`, `land`, `crash`, `bounce`, `chute`,
  `sport`, or `*` for everything). Nothing in the sports knows about the HUD.
- **Multiplayer**: a player is `{ pos, vel, quat, yaw, vis }` plus a sport id — all plain data, and `Character`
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
- The rider is three.js's example `Xbot` model (Mixamo skeleton) for walk/run; sport poses are solved procedurally
- [Next.js](https://nextjs.org) — app shell and static export

## Data and credits

- Terrain (swissALTI3D), surface model (swissSURFACE3D Raster), aerial imagery (SWISSIMAGE) and buildings
  (swissBUILDINGS3D 2.0): © swisstopo, free geodata — source: Federal Office of Topography swisstopo
- Streams, roads, railways and lifts: © OpenStreetMap contributors (ODbL), via Overture Maps
- Distant backdrop terrain: Mapzen / AWS Terrain Tiles

## Known limits

- Tested here only with scripted physics runs and software-rendered screenshots, not on a real GPU at speed.
- Trees do not collide; buildings collide as oriented boxes, so steep roofs are walkable flat tops.
- Keyboard, mouse and gamepad only — no touch controls yet.
