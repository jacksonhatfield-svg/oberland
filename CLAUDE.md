# Oberland — project context for agents

Read this before changing anything. Keep the **Status** section current and commit it with each milestone.

## What this is

An open-world extreme-sports game set in a 1:1 Lauterbrunnen valley (8.19 × 8.19 km), running in the browser.
Next.js (App Router, `output: 'export'`) is only the shell; the game is three.js. All game code is plain
JavaScript in `/game` and is loaded client-side only, by dynamic import from `components/Game.tsx`
(`start(host)` in `game/main.js` returns `{ dispose }`). The HUD is plain DOM built in `game/hud.js`, styled by
`app/globals.css`. There is no backend; settings live in `localStorage` (`oberland.*`).

Branch: `claude/lauterbrunnen-game`. `main` holds only the initial README.

## Owner's standing preferences

- Reuse open-source code wherever it saves work, rather than writing systems from scratch.
- Realism and lighting matter most ("as realistic as you can go without the graphics looking awful").
- Leave room for achievements, new sports and multiplayer; do not build them yet.
- Commit and push at each working milestone, updating Status in the same commit.

## World frame

- Coordinates are LV95 (EPSG:2056) metres relative to the map's **north-west corner**:
  `x = E − e0` (east), `z = n0 − N` (south), `y` = height above sea level (up). `e0`, `n0` are in `meta.json`.
- The height grid is `n × n` samples (4096) of `cell` metres (2), sample `(col, row)` centred at
  `((col + 0.5)·cell, (row + 0.5)·cell)`. Height at world `(x, z)` is **bilinear at
  `(x/cell − 0.5, z/cell − 0.5)`**, clamped. `Terrain.height()` (CPU), the terrain vertex shader (`hAt`) and the
  bake (`hsample`) all use this one formula — keep them identical or buildings and trees float.
- Headings: `yaw = 0` faces +z (south), increasing towards +x (east). Forward is `(sin yaw, 0, cos yaw)`; the
  rider's right is `(−cos yaw, 0, sin yaw)`, so turning right *decreases* yaw. The character model faces +Z
  with +X as its left.

## Data pipeline (`npm run bake`)

Python, run in this order. Rasters are cached in `.cache/`, which is **gitignored**: a fresh clone has the
baked outputs in `public/data` (committed) but must re-download sources to re-bake.

1. `tools/bake_swiss.py` — swisstopo STAC (`data.geo.admin.ch`, which **must be on the network allowlist**).
   Mosaics 1 km tiles to 2 m grids in `.cache`: `dtm.npy` (swissALTI3D 2 m), `dsm.npy` (swissSURFACE3D Raster,
   0.5 m COGs read at 2 m), `ortho.npy` (SWISSIMAGE 2 m RGB). The swissBUILDINGS3D 2.0 DXF sheets
   (release 2020-03) are expected in `.cache/b3d/<sheet>.dxf`; they were fetched by an ad-hoc snippet, not by
   this script (see Known issues).
2. `tools/bake_overture.py` — Overture Maps release on `overturemaps-us-west-2.s3.amazonaws.com` (OSM-derived):
   water lines/polygons, road and rail segments, aerialways → `.cache/lines.json`.
3. `tools/bake_world.py` — writes everything in `public/data`. The far backdrop comes from AWS Terrain Tiles
   (terrarium, zoom 11) via `tools/bake_terrain.py`.

`tools/common.py` holds the map centre, grid size and projection helpers. Python deps are listed in the README.

## Baked files in `public/data`

- `meta.json` — `n`, `cell`, `size`, `min`, `max`, `step` (0.1 m), `farN` (512), `farCell` (64), `farMin`,
  `farMax`, `e0`, `n0`, `treeChunks` (32), counts, source string.
- `height.bin.gz`, `far.bin.gz` — gzip of two byte planes: all low bytes, then all high bytes, of `n·n` u16
  residuals. Decode `q[r][c] = (resid + q[r][c−1] + q[r−1][c] − q[r−1][c−1]) & 0xFFFF` (missing neighbours = 0),
  height = `min + q·step`. `far` is 512² at 64 m, centred on the same centre (32.8 km), smoothed, and lowered
  6 m inside the play area so it hides under the real terrain. The loader checks for the gzip magic because
  some hosts decompress `.gz` themselves.
- `buildings.bin.gz` — u32 vertex count `nv`, then `nv×3` f32 positions (world), `nv×3` i8 normals (×127),
  `nv×4` f32 info. Non-indexed triangles. Info = `(u, v, kind + seed, height)`: for walls `u` is metres along
  the wall and `v` metres above ground; for roofs `u, v` are world x, z. `kind` is a bit sum: 2 roof, 4 church,
  8 open structure; `seed` in [0, 1) is the per-building random.
- `trees.bin.gz` — `treeChunks²` u32 counts (row-major, 256 m chunks), then 6-byte records sorted by chunk:
  u16 x, u16 z (× size/65535), u8 height × 4, u8 type (0 conifer, 1 broadleaf).
- `lines.png` (4096², 2 m) — R roads/paths (rail at 60%), G water, B rail.
- `cover.png` (1024², 8 m) — R canopy cover, G built-up, B canopy height / 40 m.
- `albedo.jpg` (4096²) — orthophoto with baked shadows partly lifted; used as ground colour.
- `features.json` — `obbs` (per building `[cx, cz, ax, az, halfA, halfB, base, top, open]`, for collision),
  `water` (`{c: class, n: name, poly, p: [[x, z]…]}`), `rail`, `aerial` (`{c, n, p}`).
- `public/models/Xbot.glb` — three.js example character (Mixamo skeleton, clips idle/walk/run).

## Rendering conventions

- **Lightmap** (`Terrain.bakeLight`, 2048² over the play area): R = terrain sun shadow (soft, ray-marched on
  the GPU through near + far heights), G = sky visibility (valley ambient occlusion). Re-baked whenever the
  time of day changes. Terrain does **not** render into the shadow map; the DirectionalLight shadow only covers
  ~60–120 m around the player for trees, buildings and the rider.
- **`patchLit(material, extra)`** in `game/lighting.js` must wrap every lit `MeshStandardMaterial`. It injects
  `vWPos` / `vWNrm`, samples the lightmap (`lmSun` multiplies the directional light, `lmSky` the ambient and
  IBL, via a one-off patch of three's `lights_fragment_*` chunks) and exposes the `shared` uniforms. Give each
  variant a distinct `key`. The far backdrop mesh is the one deliberate exception.
- **Snow line**: `shared.uSnowLine` drives terrain, roofs and trees. `Terrain.snowAt()` is its noise-free CPU
  mirror for physics and particles; `game.setSnowLine()` updates both. Change them together.
- **Exposure** is applied inside the `AerialPerspective` effect in `game/post.js` (`uExposure`, raised at
  dusk), before tone mapping (ACES). Scene lighting is therefore in un-exposed HDR units: sun ≈ 5, and the
  bloom threshold (6.5) is in those units too.
- **three is pinned to 0.187**: `postprocessing` declares `three < 0.188`, and the `Sky` shader's cloud
  uniforms only exist from ~0.186. Do not bump either without checking both.
- Terrain is 64×64 chunks of 128 m, five LODs chosen per frame on the CPU, drawn as instanced grids displaced
  in the vertex shader from an R32F height texture (`texelFetch`, manual bilinear); skirts hide LOD cracks.
- Trees: per-256 m-chunk `InstancedMesh`, low detail out to `treeFar`, high detail within `treeHi`; beyond
  that the terrain shader tints canopy from `cover.png`. Trees on the camera→rider sightline are collapsed
  (`shared.uFocus`).

## Gameplay architecture

- `game/sports/index.js` is the registry. A sport exports `{ id, name, key, hint, camera, enter(p, world),
  update(p, input, dt, world), stat(p, world) }`. `update` owns physics and fills `p.vis` (`pose`, `params`,
  `anchor`, `gear`, `anim`) and `p.quat`. Shared helpers are in `sports/common.js` (`groundAt`, `walkStep`,
  `frameQuat`, `axesQuat`). Built: walk, ski and snowboard (`slide.js`), wingsuit (+ parachute), superman, pogo.
- `game/character.js`: Xbot. Walk/run use the clips; sport poses are **direction vectors per limb in character
  space**, solved by swinging each bone from its bind direction (`POSES`, `CHAIN`), then the model is anchored
  by its feet or hips. Gear (skis, poles, board, wingsuit membranes, cape, pogo stick, canopy) lives there too.
- `game.events` (emit/on) carries `trick`, `land`, `crash`, `bounce`, `chute`, `exit`, `sport`; the HUD and
  audio only listen. This is the intended hook for achievements and networking.
- `game/input.js` (keyboard, mouse, standard gamepad), `camera.js` (chase camera), `hud.js` (HUD, start
  screen, map with fast travel, time/snow/graphics settings), `audio.js` (procedural WebAudio),
  `particles.js`, `places.js` (spawn points; `edge: true` snaps to the lip of a cliff).

## Run and verify

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # static export in ./out
```

The sandbox has no GPU: Playwright runs Chromium on **SwiftShader**, about 2 fps at 1280×720, so each
screenshot takes 30–60 s and real-time play cannot be tested here. Tools (all need the dev server on :3000):

- `node tools/sim.cjs` — headless physics checks for every sport via `window.__game.sim(seconds, held, pressed)`.
  Run this after touching anything in `game/sports`.
- `node tools/tour.cjs <outdir> [names]` — set-piece screenshots (`overview, ski, board, wingsuit, fly, pogo,
  falls, murren, night, start, map`). Env: `Q=low|medium|high`, `WAIT=ms`, `DSF`.
- `node tools/poses.cjs <outdir>` — close-ups of the rider in each sport.
- `node tools/shot.cjs "<query>" out.png [waitMs] [w] [h]` — one screenshot; `EVAL='js'` prints a value.

URL parameters: `auto=1` (skip the start screen, no pointer lock), `q=` quality, `t=` hour (5.5–19.25),
`spawn=` place id, `sport=` sport id, `snow=` snow line in metres, `photo=1` (hide HUD). The early `cam=`
debug parameter no longer exists; position the camera through `window.__game` (`travel`, `travelTo`,
`setSport`, `chase.yaw/pitch/zoom`, `sim`).

## Status

_Last updated: 23 Dec 2026._

**Works** (verified by `tools/sim.cjs` and software-rendered screenshots):
- World: terrain with snow/rock/grass/forest shading, baked sun and sky shadowing, sky with clouds, haze,
  bloom; 3,988 buildings; 444k trees; streams, named waterfalls with mist; cable cars with moving cabins.
- All six modes: walk, ski, snowboard, wingsuit with parachute landing, free flight, pogo.
- HUD, start screen, map and fast travel (13 places), time of day, snow line, three quality presets, gamepad
  mapping, procedural audio, snow spray.
- `next build` static export succeeds.

**Not built**: touch controls, achievements/scoring, multiplayer, tree collision, lift riding, a proper
night sky, tests in CI.

**Known issues**
- Never run on a real GPU: frame rate, shadow quality and real-time feel are unverified.
- `tools/bake_swiss.py` does not download the swissBUILDINGS3D DXF sheets; `.cache/b3d` must be filled by hand
  (sheets 1228-41…44, 1229-31/33, 1248-21/22, 1249-11 from the STAC collection `ch.swisstopo.swissbuildings3d_2`).
- Building collision uses oriented boxes with flat tops; pitched roofs are not walkable surfaces.
- The default ski start runs through forest; trees are see-through to the camera but still clutter the line.
- Sky is black after sunset (time is clamped to 19:15); the rider is an untextured mannequin.

**Deploy**: not on Vercel yet. Linking the repo to the `madebymany` Vercel team failed because Vercel's GitHub
app is not installed on the `jacksonhatfield-svg` account (details in `.mxa/stack.json`). Once the owner installs it
(or moves the repo to `madebysandbox`), create the project with the Vercel MCP `create_git_project`
(`deploy: false` while `main` is empty); every pushed branch then gets a preview URL. Put the branch URL in the PR.

**Next three steps**
1. Get the Vercel preview connected (blocked on the owner, above), then play on a real GPU and fix whatever shows
   up in frame rate, shadows and controls feel.
2. Fold the building-sheet download into `bake_swiss.py` so `npm run bake` is complete from a fresh clone.
3. Surface detail pass at ground level: cliff and snow close-ups, village streets, stream banks.
