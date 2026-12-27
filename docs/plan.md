# Plan (approved)

**Decisions:** realistic world with game-like movement. Menus based on Swiss maps and yellow hiking signs, with small plates while riding. Everything open from the start; stamps and times are the reward. Target: steady 60 fps on an M3 MacBook Air (16 GB, built-in display) at the default setting.

**Status:** all ten steps are live on `main`, including the opening film and the Bietenhorn start. **The run** (below) is live too: the opening descent on the real Mürren pistes, off the cliff, along the wall and onto the meadow. After it comes version 2 in `docs/backlog.md`. Confirmed on real hardware for steps 1 to 9: 60 fps. Not yet confirmed: heat, sound, gamepad, and the frame rate with step 10. Checks: `node tools/accept.mjs` (handling), `node tools/lines.mjs` (timed lines), `node tools/transit.mjs` (lifts and trains), `node tools/hero.mjs` (Supersonic); `?stats=1` shows frame time and draw calls.

Working order. Detail for each step is in the phase notes below and in `audit-findings.md` and `physics-design.md`.

1. Foundations: input, pause, camera, cable cars, fixed physics step, adaptive resolution, error screens, dark flashes from the camera entering tree crowns, credits and hosting settings
2. Light: sun and sky balance, rock pattern, tree snow
3. Handling: skis, board, wingsuit, pogo, walking, collisions, Flow meter, rewind
4. Rider: clothed character, poses, crashes, tracks and spray, cameras
5. Menus, HUD and map (designed in Figma alongside steps 1 to 4)
6. Cliffs, peaks and sky (moved ahead of the moving clock, which depends on its shadow work)
7. Reasons to explore: discoveries, timed lines, proximity scoring, The Descent
8. Forest, water and villages up close
9. Living valley: rideable lifts and trains, people, animals, weather, clock, sound
10. Polish: download size, photo mode, sharing

### The run (in progress)

One three-minute descent made extraordinary, as the opening of the game: from the summit, over the Mürren cliff, past Staubbach and down to the valley floor. What works there is then spread over the rest of the map.

- Terrain worth riding, and light that changes with the drama
- Real pistes, wide and groomed, with markers and joined to the real chairlifts; the Mürren side first
- Wingsuit: better arms, and backflips
- Rider: a better face. The hoodies, baggy trousers and beanies built for this did not look better than the first rider and are gone again: he is back in his jacket, trousers and helmet, with a head of his own under it
- Supersonic on 7, ski shop on 8
- Only where the run lands: a flat road, a stream in its bed below Staubbach, and a bridge where they cross

A first playable version of all of this is built. It leaves the wall at Winteregg, 1.2 km north of Mürren: from the village cliff a wingsuit does not reach Staubbach. The owner still has to agree to that. On the way down the suit glides to Staubbach by itself, so that steering is enough to reach the meadow; a fall down the wall is not a finish, and R goes back to the edge. `node tools/run.mjs` rides it.

The run follows the real pistes from the lift on the Bietenhorn (piste 6): Kanonenrohr (9) to its first hairpin, piste 25, Dreistern (19) and the forest road of 33. The middle of 2,030 m of its 3,370 m lies on them, and of 330 m more within 6 m of their edge: above the last forest it cuts across a dog-leg of the road, 12 m beside it, because two bends hid each other there. Two parts do not: 720 m in the middle, where the real way (4) is a road that climbs 34 m, so the run falls across the hillside above it, and the last 180 m to the lip. `game/run/course.js` holds the line with its heights and widths, `game/earth/run.js` the ground, `_race` in `game/pistes.js` the poles, nets and boards; the blue lines are painted by the ground shader from `groom.race`.

What a rider is told on the way: two bends' boards are never in sight together (`seen` in `game/pistes.js`); gates of a race on the long even slopes and lights along the wall in the air (`GATES` and `LIGHTS` in `game/run/course.js`), each in a row worth more than the last; under the canopy one hint only, because left alone it flies to the target (`homing` in `game/sports/wingsuit.js`). The gates stand on the inside of bends, away from the jumps, and a line that all but goes through one is bent into it (`lure` in `game/run/tracker.js`); a missed one is said. From 480 m before the lip the screen says that a cliff comes, and the way there. The camera follows the tips of the skis closely: when it came round late, a turn seemed to go on after the key was let go. Space held as far as a lip jumps there by itself, and a flip off the cliff counts although the wingsuit ends it. Points count the moment they are shown and are never lost; a combo sets only the multiplier (`game/flow.js`). A jump that would come down beside the piste is bent back over it (`keep` in `game/run/tracker.js`).

### Owner's notes for step 10

The owner plays at a steady 60 fps on an M3 MacBook Air (steps 1 to 9), so there is room for more detail.

- Better bar and buildings in general, including train stops and bus stops
- Design more of the graphics that go on 3D models (signs, posters, shop fronts, liveries) in Figma first
- Review the bottom 50 m of the valley floor: odd buildings, ground, edges
- Stamps: choose one as a checkpoint and see it on a minimap
- The beer on the balcony: cosier, with music, warm light and better graphics than the rest of the game
- Superman mode, separate from the jet wing: huge sonic-boom acceleration
- Different types of ski in the shop, with a menu designed in Figma
- More detailed grass, with flowers
- First person: looking round must not cut into shoulders or clothes
- Loading screen on first open: design audit and redesign

What was built for them:

- Bar, houses, stations and bus stops rebuilt, with printed faces drawn in Figma (`game/art.js`, `game/town/`, `game/village/`)
- Valley floor: fields, hedges, roads and bridges (`game/meadow.js`, `game/hedges.js`, `game/crossings.js`)
- Checkpoints: chosen in the stamp book or on the map, shown on the minimap and by a signpost where they stand
- The beer: a band that plays at every hour, candles and lamps, guests, and a closer camera
- Supersonic on key 7, beside the jet wing on key 5
- Five pairs of skis and three boards that ride differently, chosen in a new shop
- First person keeps clear of the rider's own shoulders and never looks straight down his back
- The first visit downloads 16 MB instead of 25, behind a map sheet that draws itself as the data arrives

Limits kept against steps 1 to 9 at Medium, in twelve usual views: at most 25 more draw calls and 30% more triangles. Measured: 18 and 25%.

---

### Riding together: on `main`

**Merged into `main` on 26 December 2026.** Rooms of up to sixteen riders in one valley, asked for by the owner after step 10. How it works is in `README.md`; putting the server online is in `server/README.md`.

- **Harmless until the server is online.** Without `OBERLAND_ROOMS` at build time nothing about rooms is shown.
- **Passed on the code that was merged:** `accept`, `lines`, `transit`, `hero` and `rooms` (`node tools/<name>.mjs`), and `node tools/together.cjs` with two browsers and a local room server.
- **Not yet checked:** the server on Cloudflare itself, and the frame rate on real hardware with friends close by. A friend drawn in full costs 18 draw calls and a distant one 2, measured at medium, where at most three are drawn in full.
- **Left for the owner:** deploy `server/` to Cloudflare, then set `OBERLAND_ROOMS` in Vercel and redeploy.

For whoever merges next, places where other branches are likely to meet it:

- `game/main.js`: the code that stands the rider on the snow (`drawRider`) moved to `game/stand.js`, which other riders use too. Change it there.
- `game/net/wire.js`: a new sport, pose or gear name goes at the end of its list there, or friends are seen without it. A new field goes behind the last byte, where a game that does not know it yet leaves it unread. Raise `VERSION` when a field changes meaning.
- `game/village/wardrobe.js`: new pieces of clothing need nothing more. A whole new kind (a new entry in `PARTS`) shifts the order in which outfits are sent, so raise `VERSION` for that as well.
- `game/character.js`: `twin()` makes the other riders from the same model. Each has the picture its clothes are dyed in, and a range of triangles of its own for helmet on or off. After changing the model or its materials, run `together.cjs`.
- `game/run.js`: whatever moves the clock or the snow line by itself asks `together.shares` first, and leaves both alone while it is true.
- `game/ui/screens.js`: the title and pause posts have a new arm, Ride together.

Joined with the run on the branch `w4-together`, 26 December 2026:

- A friend is seen in the new wingsuit, and folded the right way in its flips and rolls. A state grew from 61 to 64 bytes for that; `VERSION` stays 1, since either game reads the other's.
- The room server needs no new deployment: it passes on up to 160 bytes unread.
- In a room the run keeps the room's hour, weather and snow line. Joining in the middle of it gives them back. A room begun during the run gets the snow line the player had set, and the hour they see.

Left out of this version, roughly in order of worth:

- Lifts and trains on the room's clock. Until then a friend on a train is seen moving along the line without it
- Races on the timed lines, with a countdown from the room and everyone's time at the end
- Tracks, spray and the Supersonic cape for other riders
- A checkpoint that follows a friend
- Leaderboards across rooms, which need accounts and the server checking times, because riders report their own positions

# Phase notes from the audit

# Oberland: proposal for approval

The survey data underneath the game is excellent. The problems are lighting, the mannequin rider, a default-looking interface, skiing that punishes turning, and nothing to do after five minutes.

The audit confirmed 107 entries, or about 90 separate problems once duplicates are merged. I propose seven phases, each ending in a preview link you can play.

**What we don't know:** nobody has measured this on a real Apple GPU. All frame-cost figures below are estimates from counting work, so your Mac is the real test at each phase.

## 1. The bugs that matter most

**You see these straight away**
- **Black flashes.** There were two causes.
  - Invalid pixels were being spread across the screen by the glow effect. This is fixed in the source (commit 2be07bf), but the audited build predates it, so the audit did not re-check it.
  - The camera also passes inside dark tree crowns. In simulation this happened six times in the first minute of skiing. It is not fixed.
- **The light is the wrong way round.** Blue sky light is stronger than the sun, so everything looks flat and teal and shadows barely show.
- **Cliffs look like woven cloth.** The rock pattern is literally horizontal bands crossed with vertical streaks. Everything else on the cliff is stretched from a photo taken from above.
- **The Jungfrau, Eiger and Mönch are blurred shapes.** They sit outside the detailed area.
- **Trees never turn white, and are about twice as wide as they should be.**
- **White text on snow is almost unreadable.** Contrast is about 1.25:1, against a 4.5:1 guideline.

**You feel these when playing**
- **Turning is a brake.** On a 25° slope, going straight averages 129 km/h. Linked 30° turns average 39 km/h.
- **Too many left turns make you spin wildly.** This affects the wingsuit, running, ski landings and the camera.
- **The default run goes straight into Mürren.** With no steering it gives five wipeouts in 48 seconds.
- **Holding W, the push key, turns an ordinary jump into a crash.**
- **There are few consequences.** You can ski through trees and run up cliffs. Hitting a wall at 148 km/h in the wingsuit leaves you standing calmly.
- **Cable cars travel through the mountain.** All five do it, and the 13 chairlifts have no chairs.

**These make it feel unfinished**
- Esc can stop working if Chrome refuses to recapture the mouse.
- Cmd+R respawns you instead of reloading.
- Wind roars while the game is paused.
- Changing graphics quality restarts you above Mürren.
- If graphics fail to start, the page is blank with no message.

## 2. The plan, in order

**Checks that run in every phase**
- Scripted physics runs with pass or fail numbers.
- Before and after pictures from the same fixed viewpoints.
- Triangle, draw-call and download counts against the previous phase.
- About five minutes of play on your Mac with an on-screen frame-time readout.

A phase that misses the frame target gets cut back before the next one starts.

### Phase 1: Repair and relight (medium)
**On screen**
- Warm sun, real shadows and snow with shape.
- White, narrower trees.
- No black flashes and no wild spinning.
- An opening run on clear snow.
- Pause, Esc and Cmd shortcuts that behave, and readable speed and altitude.

**Underneath**
- Resolution that adjusts itself to hold frame rate.
- Hidden mountains and buildings no longer drawn.
- Clear error screens.
- Your position and sport remembered.
- Data credits and Vercel settings.

**Files:** `sky.js`, `lighting.js`, `post.js`, `trees.js`, `camera.js`, `input.js`, `main.js`, `hud.js`, `audio.js`, `buildings.js`, `terrain.js`, `Game.tsx`, new `vercel.json`.

**Risk:** Everything was coloured to suit the wrong light. In our quick relighting test the rider went too dark and the snow burnt out, so materials need a second pass.

**Check**
- No black frames in at least 200 sampled.
- Holding a left turn for 60 seconds never spins.
- The opening run finishes with no crashes.
- Every pause route is tested, including a refused mouse capture.

### Phase 2: The ride and the rider (large)
**On screen**
- A clothed person in ski kit replaces the orange mannequin.
- Boots sit on the skis, flips turn around the body, and crashes tumble and slide.
- Carved tracks stay in the snow, and spray comes off the ski edge.

**In the hands**
- Turns keep their speed, and rollers launch you.
- Tricks have their own key, and landing backwards works.
- Trees, walls and cliffs are solid.
- The camera frames each sport, including the parachute, which is currently out of shot.

**Files:** `sports/*`, `character.js`, `camera.js`, `particles.js`, `buildings.js`, `trees.js`, a new shared collision file, a new rider build tool.

**Risk**
- Feel is taste and needs your hands on it.
- The rider prototype worked for skiing and snowboarding, but its helmet looks like a hard hat. Wingsuit and pogo poses are untested.

**Check**
- Linked 30° turns average at least 100 km/h on the same slope. A rough prototype reached 108.
- Results match at 30, 60 and 120 frames per second.
- Walking cannot climb the Staubbach wall.
- A pose sheet covers every sport.

### Phase 3: A new face (medium)
**On screen**
- The frosted card, orange button, pill bar and round radar go.
- Full screens become a Swiss-style paper map drawn live from the game's own terrain. Anything you can press looks like a yellow hiking signpost.
- The title is the map lying on the real valley, melting into snow when you press Start.
- There are proper pause, map, settings and photo screens, all usable by keyboard and gamepad.
- The browser tab gets an icon, and shared links get a picture.

**Files:** `hud.js` (rewritten in parts), `globals.css`, `layout.tsx`, `page.tsx`, a new map drawing file, two open-licence fonts (about 99 KB).

**Risk:** It could tip into retro pastiche. I will cap it at three plates on screen while riding, and show you still designs before building.

**Check**
- Layouts at five window sizes and at 200% zoom.
- Text contrast measured.
- A full session without a mouse.
- No download added beyond the fonts and small images.

### Phase 4: Mountains and sky (large)
**On screen**
- Rock with ledges, stains and snow on shelves.
- Sharp, properly detailed Jungfrau, Eiger and Mönch.
- Twilight, pink evening peaks, stars and moonlight.
- Shadows that climb the walls correctly.

**Files:** `terrain.js`, `lighting.js`, `sky.js`, `post.js`, `tools/bake_world.py`, `public/data`.

**Risk**
- This is the biggest technical risk in the plan.
- The peaks need the source survey data downloaded again. The servers answered a basic request, but the full process has not been tried here. If it fails, the fallback is the existing shapes with much better surfacing.

**Check**
- The new rock must cost no more per pixel than today's, which makes about 62 texture reads.
- Paired pictures of six cliffs and three peaks.
- No visible step at the map edge.

### Phase 5: Reasons to play (large)
**What you do**
- Fly close to rock to build a score that only counts if you land.
- Collect stamps for real waterfalls, summits and stations.
- Race eight or so timed routes against your own ghost.
- Link sports in one unbroken descent from 2,600 m to the valley floor.
- Learn it all in a guided first five minutes with no wall of controls.
- Hear waterfalls, bells and wind that change with where you are.

**Files:** new `proximity.js`, `journal.js`, `lines.js`, `chain.js`, `intro.js`; changes to `audio.js`, `hud.js`, `places.js`.

**Risk**
- Scoring needs play-testing.
- Facts about real places must be checked, not invented.
- Synthesised sound can be cheap, so water, wind and bells come first.

**Check**
- A scripted rider completes every snow route.
- Saves survive an update.
- You try the opening without instructions.

### Phase 6: Up close (large)
**On screen**
- Textured spruce nearby and lightweight tree images far away.
- Staubbach falling as a drifting veil instead of a white strip.
- Rivers with real banks, plus grass, stones and crisp roads.
- Chalets with roof thickness, balconies, chimneys and lamps.

**Files:** `trees.js`, `water.js`, `buildings.js`, `terrain.js`, a new props file, the building and road bake tools.

**Risk:** Grass, leaves and spray are the likeliest things to hurt frame rate on a Retina screen. Each gets its own on/off switch and is tested on your Mac alone.

**Check**
- Fewer tree draw calls than today.
- Frame time measured in Wengen, the densest village, and at the foot of Staubbach.

### Phase 7: A living valley (large)
**On screen**
- Cable cars and chairlifts you can ride, then trains.
- Birds, cows and paragliders.
- A moving day, valley fog and snowfall.
- Distant skiers, with villagers only if they look good enough.

**Files:** new `transport.js`, `life.js`, `conditions.js`; `buildings.js`, `sky.js`, `audio.js`.

**Risk**
- The railway data is wrong at tunnels and gorges and needs hand correction.
- Moving the sun smoothly depends on Phase 4's shadow work.

**Check**
- Every lift and train is tested for ground clearance along its whole route.
- Cabins never touch each other or a pylon.
- Moving things have a hard limit on numbers.

**If you want to stop early:** Phases 1 to 3 give a clean, good-looking, enjoyable game. Phase 5 has the most replay value. Phase 7 is the easiest to trim.

## 3. What I recommend not doing

- **Crowds of people early.** Cheap-looking villagers would undo the good work around them.
- **Full 3D clouds by default.** They could take 3 to 5 ms of a 16.7 ms frame. Layered fog gives most of the mood.
- **Mirror reflections, motion blur, heavy bloom or lens effects.** They cost frame rate and tend to read as cheap.
- **Glowing rings, floating markers and constant pop-ups.** Real gates and signposts suit this place better.
- **Phone controls now.** A phone would download about 26 MB for a game it cannot control. Show a "best on a computer" screen instead.
- **Online leaderboards or multiplayer.** They need servers and moderation, and scores would be easy to fake.
- **Rewriting in another engine.** Nothing found here needs it.
- **Real operator logos, race names or the red Superman cape.** Fly mode should get its own look.
- **Growing the download.** A first visit is 26.4 MB, and Vercel Hobby's monthly 100 GB covers about 3,800 of those. Known savings of about 6 MB should pay for the new peaks, so I would cap it at 28 MB.

## 4. Four decisions for you

1. **Is the paper map and yellow signpost direction right?**
   I recommend yes. It belongs to this place and nowhere else. You would see still designs before I build it.

2. **Can I replace the mannequin with the clothed rider, and does the repo stay public?**
   I recommend yes to both. The new body comes from Microsoft Rocketbox (MIT licence), and is lighter than the current one. The current file is a Mixamo character published raw in a public repo, which is a licensing grey area, and it would remain in the history. Making the repo private is the cautious choice, but Vercel Hobby may then refuse to deploy commits I author.

3. **Is everything open from the start, or do you unlock places by finding them?**
   I recommend everything open. Stamps, times and routes give the reward without blocking anyone who opens your link for two minutes.

4. **Which Mac sets the performance target?**
   I recommend 60 frames per second at default settings on your own machine, lowering resolution slightly before removing detail. Please tell me the model and whether you use an external display.

**Next step:** once you approve this and answer the four questions, I start Phase 1. Nothing in the game changes before then.

