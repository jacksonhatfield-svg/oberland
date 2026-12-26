# Oberland

An open-world extreme-sports sandbox set in the Lauterbrunnen valley, at 1:1 scale, running in the browser.
Ski, snowboard, wingsuit (with a parachute to land), fly, go supersonic, or bounce through the valley on a
ridiculous pogo stick. Switch sport at any moment with keys 1 to 7.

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
to hold 60 fps. Low, Medium and High can be switched while playing, in Settings. The first visit downloads about 18 MB; every file is addressed by its content hash, so later visits come from the browser cache.

## Controls

| Does | Keys | Gamepad |
| --- | --- | --- |
| Move, steer, lean; flip and spin in the air | WASD or arrows | left stick |
| Look (click the view first, or drag); zoom | mouse, wheel | right stick |
| Jump: hold, then let go on skis and board; parachute | Space | A |
| Run, tuck, boost | Shift | RT |
| Lifts, trains, seats, shops, start posts; grab in the air | E | X |
| Drift on a snowboard, brake | Q | LT |
| Barrel roll when flying | Q, E | LB, RB |
| Open the wingsuit in a long fall | F | B |
| Down when flying | C | B |
| Backflip in the wingsuit; with forward a front flip, with left or right a barrel roll; hold for a second turn | C | B |
| Rewind 3 seconds; hold to start the run again | R | View |
| On foot, ski, snowboard, wingsuit, fly, pogo, supersonic | 1 to 7 | LB, RB or d-pad left, right |
| The ski shop | 8 | Menu, then Change sport |
| Through your own eyes; hold for a glance | P | d-pad up |
| Look back at yourself; hold for a glance | K | d-pad down |
| Photo: look round, save the picture, leave | O, Enter, O | press the right stick, A, B |
| Map and travel | M | Y |
| Stamps | J | Menu, then Stamps |
| Pause | Esc | Menu |
| Later in the day; scrub the time | T; [ ] | |
| Sound on or off | N | |

The labels in the game change to the gamepad's own, Xbox or PlayStation, as soon as one is used. Phones and tablets are shown a page
that sends the link to a computer (`game/ui/computer.js`), before any of the game is fetched.

## Riding together

Up to sixteen riders share the valley in a room. **Ride together**, on the title post and in the pause menu, joins one by name or
starts a new one; `?room=eiger-42` in the address joins straight away, and the page offers that link to copy. Riders near you are
drawn in full, in their own clothes; everyone has a name over their head, a dot on the minimap and a pin on the map, and **Go to** puts you beside them
doing what they do. The room has one time of day, one weather and one snow line: whoever changes them changes them for everyone.
The run can be ridden in a room like anything else, in the room's light and snow; its own morning and its lower snow line are for riding alone.

It needs the room server in `server/`, which runs on Cloudflare's free plan: `server/README.md` has the steps. The site learns its
address from `OBERLAND_ROOMS` at build time, and shows nothing about rooms without it. To try it alone, `node tools/company.mjs <server> <room> 6`
sends six scripted riders down the timed lines in that room.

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
  views.js            title view and the glide into play
  pov.js              through the rider's eyes, and looking back at him
  photo.js            photo mode: a free camera, light, lens and frame, and the picture it saves
  data.js             fetches the baked world in public/data; data.worker.js unpacks it (codec.js), progress.js times the load
  terrain.js          heightfield queries + chunked-LOD terrain, snow/rock/grass/forest shading,
                      GPU-baked sun-shadow and sky-visibility map for the whole valley
  earth.js, earth/    the ground as people have shaped it, once at load: groomed pistes from the real map data, the jumps of the run, the landing
  pistes.js           poles, number discs, arrow boards and nets along the pistes
  ways.js             roads and streams laid level or always downhill, with a bridge where they cross; tools/bake_ways.mjs paints them
  lighting.js         shared material hooks (every lit object reads the same terrain shadows)
  sky.js, post.js     sun position by time of day, sky and clouds, image-based light, haze, bloom, tone mapping
  trees.js            instanced forests streamed in chunks, four detail levels
  atmosphere.js       the scattering model behind sun, sky and haze colours
  detail.js, grass.js rock, snow and turf textures made at load; grass and flowers near the rider
  meadow.js           what grows where: hay, mown strips, pasture; hedges.js adds hedgerows and fruit trees
  buildings.js        houses (timber, plaster, windows, eaves, roof snow)
  town/               fronts, stations, bus stops, roads and street furniture; crossings.js builds the bridges
  art.js              printed faces for signs, posters, skis and shop fronts, drawn in Figma
  props.js, kit.js    balconies, signs, lamps, fences, benches; the mesh builder and material they share
  lifts.js            cable cars and chairlifts, with a path to follow for each cabin
  water.js            river, streams, waterfalls and spray
  surface.js          the smoothed ground the physics rides on
  collision.js        walls, roofs and trunks, for the sports and the camera
  flow.js, rewind.js  flow meter and combo chain; the last 30 seconds, to step back into
  character.js        the rider: springs and IK (poses.js), gear (gear.js), wipeouts (ragdoll.js)
  dress.js            what the rider wears: garments as parts of one mesh, dyes, weave, goggles, blinking and loose ends
  fx.js, particles.js tracks, spray, contact shadow, wing-tip trails; the snow particle pool
  sports/             one module per sport + shared helpers; sports/index.js is the registry
  hero.js             what Supersonic looks and sounds like: cape, blast, camera
  horizon.js          hides what lies behind a ridge; batches what is left into few draws
  transit.js          riding: cable cars, chairs and trains (transit/: track, coaches, stations)
  village.js          the bar and its balcony, the band, the punch stall, the ski shops and what you wear (village/)
  pairs.js            the five pairs of skis and three boards in the shops
  life.js             people, skiers, animals, birds and flyers (life/), all from one pose table
  explore.js          stamps, checkpoints, timed lines with a ghost, The Descent (explore/)
  together.js         riding together: sends your rider, keeps the others, one valley for the room (net/: the format, the line to
                      the room, the smoothing between messages, the riders and their name tags)
  stand.js            puts a rider model where its player is: yours and everyone else's
  weather.js          snow, fog and wind; daylight.js and lightmaps.js move the light with the clock
  audio.js            sounds, and soundscape.js for the villages, lifts and animals
  ui/                 loading sheet, title, map, minimap, stamp book, shop, result and settings; hud.js is the plates in play
  run.js, run/        the run that Start begins: its line, moments and hours, what marks the way, cues
  camera.js, input.js, places.js
server/               the room server: a Cloudflare Worker with one Durable Object per room
tools/                data pipeline (Python) and scripted play-tests (Playwright);
                      tools/accept.mjs checks the handling in plain Node, lines.mjs rides the timed
                      lines (`people` sets the medals), transit.mjs rides every lift and train, earth.mjs looks for steps in the ground,
                      run.mjs takes riders of several kinds down the run, hero.mjs flies Supersonic; pack_art.mjs packs the faces exported from Figma;
                      rooms.mjs checks the room server and the format, together.cjs puts two browsers in a room,
                      company.mjs fills a room with scripted riders on the timed lines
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
- **Riding together**: a player is `{ pos, vel, quat, yaw, vis }` plus a sport id, all plain data. `net/wire.js` packs it into 64
  bytes; a new pose, gear or sport goes at the end of its lists there, and a field that changes meaning raises `VERSION`. Other riders
  are `twin()`s of the rider model fed from the network. Nobody's physics depends on anybody else's.
- **Another valley**: change the centre in `tools/common.py` and re-run the bake.

### Rebuilding the world data

```bash
pip install numpy scipy pillow pyproj rasterio ezdxf pyarrow fsspec aiohttp requests shapely
npm run bake
```

`bake_swiss.py` mosaics swisstopo rasters, `bake_overture.py` pulls lines from Overture Maps, and
`bake_world.py` writes the heights, building meshes, tree list, masks and imagery to `.cache/world`. `bake_pack.mjs` and
`bake_pictures.py` pack them into `public/data`.

## Credits and licences

The same list is in the game, under Settings and on the title page.

- Terrain (swissALTI3D), surface model (swissSURFACE3D Raster), aerial imagery (SWISSIMAGE) and buildings
  (swissBUILDINGS3D 2.0): open data, source: Federal Office of Topography swisstopo
- Streams, roads, railways and lifts: © OpenStreetMap contributors, Open Database Licence, via the Overture Maps Foundation
- Mountains beyond the edge of the map: [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) by Mapzen on
  AWS. EU-DEM was produced using Copernicus data and information funded by the European Union; SRTM and GMTED2010 courtesy of the
  U.S. Geological Survey
- The rider, the people and the animals: adapted from the Microsoft Rocketbox avatar library, © 2020 Microsoft, MIT licence (notices in
  `public/models` and `public/life`). `tools/build_rider.mjs` and `tools/build_life.mjs` rebuild them. Poses, gear and crashes are
  procedural; birds, paragliders and wingsuits are modelled in code
- Fonts: Old Standard, © 2011 The Old Standard Project Authors, and Istok Web, © 2008 to 2014 Andrey V. Panov, both SIL Open Font
  Licence 1.1 (in `public/fonts`)
- [three.js](https://threejs.org) (MIT), [postprocessing](https://github.com/pmndrs/postprocessing) (Zlib),
  [n8ao](https://github.com/N8python/n8ao) (CC0 1.0), [Next.js](https://nextjs.org) and [React](https://react.dev) (MIT)

Places, lifts and railways are real. The shops, bars, brands and operators are invented, and the game has no connection with the
companies that run the real lifts and trains.

## Known limits

- Checked with scripted runs and software-rendered pictures. Sound and gamepads have had little testing on real hardware.
- Buildings collide as oriented boxes, so steep roofs are walkable flat tops.
- Keyboard, mouse and gamepad only: no touch controls.
- Riding together: each rider reports their own position, so nothing stops a modified game from lying about it. Lifts and trains run
  on each rider's own timetable, so a friend on a train is seen moving along the line without it. Other riders leave no tracks or
  spray and wear no cape. Checked with two software-rendered browsers and a local room server; not yet on Cloudflare or on real hardware.
