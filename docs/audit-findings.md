# Audit findings

Made from a read-only review of the first version. Every defect was traced a second time by one reviewer, not by a person playing, so re-test each when fixing it. Several entries describe the same defect.


## High

### ui-5: White HUD text is close to unreadable on snow

- Where: app/globals.css:25-38; ski.png
- Evidence: Sampled from ski.png: background beside the controls hint is about rgb(223,231,239), so white is 1.25:1 and the 82% opacity hint 1.2:1. Beside the speed it is 1.37:1, and by the 'M · map' label 1.68:1. The only aid is a soft text shadow.
- Impact: In the two snow sports, speed, altitude, hint and map label wash out. WCAG asks 4.5:1 for text and 3:1 for large text.
- Fix: Put readings on solid plates (black on white is 18.9:1, black on yellow 12.4:1), not white text with shadow.

### terrain-light-1: Sky ambient is several times brighter than the sun, so the world looks flat, teal and washed out

- Where: game/sky.js:54-55, 64-65; game/post.js:62
- Evidence: I read the lit-terrain light terms in linear float at Allmendhubel, on near-flat ground with direct sun. Direct/ambient: 08:00 0.385/2.22; 10:30 0.508/3.17; 13:00 0.852/3.23. Median ambient colour on flat ground is (2.24, 3.96, 6.63), three times bluer than red. Causes: environmentIntensity = 0.4 + 1.7*day = 2.1 on a sky dome scaled for display, plus a hemisphere light of 0.6 on top (ambient counted twice), against sun intensity 5.2. Also, three's Sky clamps downward directions to the horizon colour (acos(max(0, direction.y))), so the ground half of the environment is as bright as the horizon and lights cliffs from below. Runtime test with environment 0.30, fill 0, sun 13: strong shadows, warm rock, readable ridges (s5.png, right column).
- Impact: This is the main reason the image looks washed out and cheap. Shadows on snow barely show, sunlit and shaded cliffs look alike, grass turns teal, and snow sits on the shoulder of the tone curve with no relief.
- Fix: Separate the lighting environment from the visible sky. Set environmentIntensity to about 0.25-0.4, remove the hemisphere light or use it only as a dim warm ground bounce, raise the sun to about 13-18, then re-tune exposure so sunlit snow lands just below white. Give the lower half of the environment scene a ground albedo colour. Re-check trees and buildings, whose very dark albedos were tuned to the wrong light.

### terrain-light-2: Rock shader draws a woven cloth pattern of stripes

- Where: game/terrain.js:278-282
- Evidence: `strata` samples noise at 130 m across by 7 m high, about 19:1. `ledge` samples at 60 m by 2.2 m, about 27:1, then passes through smoothstep(0.42, 0.5), which makes it nearly on/off. `streak` is 2.2 m wide by 55 m tall. Multiplied together they form a warp and weft. I froze each term at Staubbach: freezing strata and ledge removes the horizontal bands (weave_2.png); freezing streak leaves them (weave_1.png). The banding uses the same fixed scales on every wall, and `ledge` repeats exactly every 563 m of height (256 texels x 2.2 m). The noise is plain bilinear value noise (lighting.js:35-52), so axis-aligned grid creases also show in the relief.
- Impact: Every cliff, the signature feature of this valley, reads as corduroy or linen. Clearly visible in tour_falls, tour_wingsuit, overview and murren.
- Fix: Remove the multiplied band terms. Use side-projected rock textures (albedo, normal, height) at two scales, with bedding as a few warped, irregular beds of 5-40 m that also move the geometry, and stains only below ledges. Use gradient noise instead of bilinear value noise.

### terrain-light-3: Cliffs are stretched because everything on them is sampled from above

- Where: game/terrain.js:109-110 (vertices), 252-258 and 303-308 (photo, normals, masks, snow), 199-216 (shadow bake); lighting.js:87-88
- Evidence: From the height data: 5.7% of the map is steeper than 60 degrees. There, one 2 m texel spans a median 5.2 m of wall and 19.6 m at the 95th percentile; 5,892 neighbouring east-west samples differ by more than 60 m. Debug views show vertical streaks in the normal (falls_6.png), sun shadow (falls_2.png) and masks (falls_4.png). Rock colour noise is side-projected, but `slope`, `nMid`, snow, forest and the photo are not, so snow becomes long white drips. The normal map is 8-bit with a derived y (line 66), so near-vertical faces have only a few possible tilt values.
- Impact: Comb-like vertical pleats, dripping snow and smeared shadows on every big wall. Staubbach and the Mürren wall look worst up close, exactly where wingsuit and walk players go.
- Fix: On steep ground, stop using the photo and masks from above, and compute snow from side-projected noise plus the smoothed large-scale slope. In the near LODs, push vertices horizontally along the wall normal by a ledge function of height, using the normal texture already on the GPU. Move the normal map to 16-bit or derive normals from height in the shader, and set its anisotropy (currently 1, against 8 on the photo).

### terrain-light-4: Backdrop mountains, including Jungfrau, Eiger and Mönch, are a blurred 64 m mesh with vertex colours

- Where: game/terrain.js:154-184; tools/bake_world.py (far section: gaussian_filter(far, 1.0)); game/places.js:3
- Evidence: Converted from summit coordinates, Jungfrau (x 8683, z 8228), Mönch (11335, 5786) and Eiger (11933, 3670) lie outside the 8,192 m play area. The nearest backdrop heights reach only 4009, 4027 and 3877 m against real 4158, 4107 and 3967 m. Rock colour needs slope above 0.25 (about 41 degrees), but only 11% of the blurred outer mesh reaches that, and 0.9% reaches full rock, so slopes stay green or white. Snow uses random noise of up to 120 m per vertex, which interpolates into zebra streaks. There is no texture. Schreckhorn and Finsteraarhorn are beyond the mesh edge at 16.4 km from centre.
- Impact: The green blur at both valley ends, and the smooth white blobs behind Mürren. The spawn advertised as 'Open snow, facing the Jungfrau' faces the lowest-quality geometry in the game.
- Fix: Short term: colour the backdrop per pixel with the main rock, snow and forest shader and drop the per-vertex noise. Properly: re-bake an 8 m ring covering about 16 km, plus a 32 m outer ring, without the blur (see opportunities).

### terrain-light-13: Ground close to the camera is a blurry 2 m photo

- Where: game/terrain.js:256, 266-269, 315-321
- Evidence: The photo and road mask are 4096 px over 8,192 m, or 2 m per texel. The only near detail is grey noise of about +/-28% and a bump built from screen-space derivatives of that noise, which gives 2x2-pixel blockiness. There is no grass, gravel or stone material and no ground geometry. See street.png and tour_falls.png.
- Impact: On foot and on the pogo stick the world looks like smooth clay or felt. Roads have soft, undefined edges.
- Fix: Blend tiled detail materials (grass, gravel, rock, asphalt, snow) by distance, with proper normal maps. Draw roads from the vector lines or a distance field instead of a 2 m mask. Add instanced grass and stones near the player.

### terrain-light-16: The start screen backdrop is unreliable, though not black

- Where: game/main.js:167-172, 181; game/camera.js:27-31; app/globals.css .hud-overlay
- Evidence: With a normal load on Low, the canvas behind the start card has mean brightness 171/255. On Medium it was 80-134 across six samples, with no invalid pixels. In tour_start.png the pixels under the overlay work out to exactly 0 across the frame, so that image is an empty canvas capture, not the scene. A real problem remains: the spawn is beside conifers, the camera avoids terrain but not trees, and later captures at the same spawn were taken from inside a crown. If paused while moving faster than 4 m/s, the follow camera also cancels the intended slow orbit: yaw settled at 0.81 instead of rotating.
- Impact: The first impression is a random camera angle on plain snow, sometimes inside a dark tree, under a dark overlay.
- Fix: Give the start screen its own authored camera path with chosen light, for example dawn over the Jungfrau, independent of the player. Skip follow-steering while paused, and add tree avoidance to the camera.

### world-models-1: Tree snow never shows: it is applied before the vertex colour multiply

- Where: game/trees.js:77-81 with game/lighting.js:81-85
- Evidence: The snow mix is injected at #include <map_fragment>. In three 0.187 meshphysical.glsl.js:182-183, <color_fragment> comes next and does diffuseColor *= vColor. Conifer vertex colours are about (0.034, 0.055, 0.03) times shade (trees.js:27), so snow white (0.86, 0.89, 0.93) is multiplied back to near black. Seen in shots/ski.png (1,724 m) and in audit/world/snowtree.png (above Mürren): near-black trees standing in full snow.
- Impact: Every tree above the snow line is dark green or black against white slopes. This hurts the ski and snowboard areas most.
- Fix: Add a hook in patchLit after #include <color_fragment> and move the tree snow and noise code there. Vary snow by branch-tip height and up-facing normal.

### world-models-2: Trees are bare stacked cones with crowns about twice real width

- Where: game/trees.js:14-34, 98-100
- Evidence: Near conifer is 7 open cones of 9 sides (about 75 triangles), far is 3 cones of 5 sides (15 triangles), with no texture or alpha. Crown radius is 0.2 x w, where w = 1.12 x height x (0.95 to 1.40). For the median surveyed tree (21.75 m) that gives a crown 9-14 m across; a valley spruce that tall is roughly 4-7 m (my estimate from general knowledge). DoubleSide also shows pale cone interiors. See ski.png and snowtree.png.
- Impact: This is the strongest prototype signal in the game. Up close the player sees giant flat triangles.
- Fix: Quick: cut the width factor to about 0.55-0.75 and add droop and edge noise. Proper: see the forest opportunity.

### world-models-5: Trees have no collision and some stand on tracks, roads and in rivers

- Where: game/sports/common.js:16-25; tools/bake_world.py:84-96
- Evidence: groundAt only checks terrain and buildings. The bake masks buildings but not lines: 129 trunks are within 1.8 m of a rail centreline, 790 are on road pixels and 402 are in water pixels. 464 crowns intersect building walls.
- Impact: You ski straight through forests at 100 km/h, so the trees carry no risk. Trees grow out of roads and rails.
- Fix: Build a small spatial grid from the tree records and test trunk capsules near the player (crash above a speed, brush slowdown for crowns). Remove line-overlapping trees at load using lines.png, or in the bake.

### world-models-6: Cables and cabins pass through the mountain because real pylon positions are ignored

- Where: game/buildings.js:126-143
- Evidence: The lines are resampled into towers every 520 m or 170 m. The original vertices are the real pylon sites (e.g. Schiltgrat has 13 interior nodes). Simulated result: Mürren-Birg cable is 386 m underground (45 m deep at worst) with cabin floors underground for 447 m; Stechelberg-Mürren 229 m and 327 m; Kandahar 188 m. 15 of 18 lines go under. audit/world/liftbirg.png shows a cable diving into the snow. With pylons at the real nodes and sag kept at 1.2-2%, all 17 lines with interior nodes clear, needing pylons of at most 7-31 m.
- Impact: This is the 'straight black lines' fault in the shots. Cabins vanish into hillsides on the best-known ropeways in the valley.
- Fix: Use the feature vertices as pylons. Raise each pylon until the sagging span clears the terrain by 4-8 m. The working solver is (scratch) audit/world/pyl.mjs.

### world-models-10: Staubbach is a solid white, saw-toothed strip stuck to the cliff

- Where: game/water.js:20-41
- Evidence: The ribbon is sampled every 2.5 m horizontally. The line falls from 1,100 m to 922 m in about 6-8 m of plan distance, so 178 m of free fall gets roughly 4 rows, each displaced along a different terrain normal. The largest single step in the data is 120 m. Foam drives colour to near-opaque white. See tour_falls.png and audit/world/falls.png.
- Impact: The landmark of the valley looks like a torn paper strip.
- Fix: Detect the lip and base and build a separate falling veil. See the waterfall opportunity.

### world-models-13: Collision boxes are often rotated away from the building

- Where: tools/bake_world.py:62-69; game/buildings.js:99-116
- Evidence: Box axes come from PCA of raw vertices, which is unstable for square or L-shaped plans. Comparing with dominant wall direction for 3,797 solid buildings: 967 are off by more than 10 degrees, 369 by more than 25. 459 boxes are over 1.5 x the roof area, 138 over 2 x. The biggest case is a 10,500 m2 box round a 5,300 m2 building at (3515, 5387).
- Impact: Invisible walls in village streets, and corners you can walk through.
- Fix: Use the area-weighted wall direction or a minimum-area rectangle. Better, collide against actual wall segments and roof triangles in the existing 32 m grid.

### character-1: lerpAngle breaks once yaw is more than 1.5 turns ahead of its target: the camera whirls and spin landings go sideways

- Where: game/camera.js:4 and game/sports/common.js:12 (same formula); used at camera.js:19 and game/sports/slide.js:81; yaw is never normalised (camera.js:16, slide.js:63, main.js:177)
- Evidence: JavaScript % keeps the sign, so (b-a+3PI)%2PI goes negative when a-b > 3PI. Run in Node with the real modules. ChaseCamera starting 4PI+0.1 from its target rotated 366 degrees in total (6 degrees expected), and 534 degrees from 5PI-0.1. Ski landing 46 degrees off travel: heading error after landing is 14 degrees with 0, 1 or -2 accumulated turns, but 122 degrees with 2 accumulated left turns, and speed then falls from 82 to 43 km/h in 0.5 s (81 km/h normally).
- Impact: After two net left spins, or simply carving left long enough, a good landing throws the skier sideways and kills their speed. After orbiting the camera the same way for two turns, auto-follow spins the view through a full circle. Leaving the start or pause screen open also accumulates yaw at 0.05 rad/s, so about 4 minutes idle is enough.
- Fix: Use one shared helper: d = b - a; d -= 2*PI*Math.round(d/(2*PI)); return a + d*t. Use it for the inline d at slide.js:81 and yawRate in superman.js as well, and wrap yaw to +/-PI after each update.

### character-2: Boots stand on their heels with toes 9 cm off the skis, board and pogo pegs

- Where: game/character.js:22 (default lFoot) and every pose lFoot, e.g. :36, :41-42, :58; solver at :177
- Evidence: The Foot to ToeBase bone in the rest pose points 39 degrees below horizontal because the ankle sits higher than the toe. The poses set that bone nearly horizontal ([0,-0.05,1]), which pitches the whole foot up by about 36 degrees. Skinned vertices in the ski pose: lowest heel 0.032 m, lowest toe 0.118 m. The snowboard (0.031 / 0.117) and pogo (0.421 / 0.508) match. Visible on all posed figures in proto.png.
- Impact: The rider never looks attached to the skis, board or pogo. The heel also floats 3 cm above the ski top. It would show even more on a clothed model with real boots.
- Fix: Express foot directions relative to the rest foot direction, so a flat sole means the rest pitch. Better, orient the foot bone from the ski's own frame and solve the leg by two-bone IK from hip to binding.

### character-3: Skis and snowboard jump to the rider's waist during a wipeout

- Where: game/character.js:204 and :206 (gear y hard-coded to 0.0), with slide.js:91 using anchor 'hips'
- Evidence: With anchor 'hips' the rider frame origin is the pelvis. Measured in the tumble pose: left foot at y -0.564 m, ski at y 0, hips at y 0. The board is the same.
- Impact: In every crash of 1.3 to 1.6 s the skis or board stick out through the stomach.
- Fix: Parent skis and board to the foot bones (or a binding frame between the feet) with a fixed offset. In a crash, release them as simple free bodies that slide away.

### character-6: Skis do not lie on the slope: tips in the air, tails buried

- Where: game/sports/slide.js:88 (normal blended 35% towards vertical)
- Evidence: Simulated on a 30 degree slope: ski tip 0.23 m above the snow, tail 0.14 m below it. Skis share the root orientation that was tilted for the body's sake. Rider orientation also has no smoothing, so it snaps with the terrain normal.
- Impact: Visible floating and clipping on exactly the steep terrain the game is about, and no feeling of contact.
- Fix: Give the skis their own frame: sample terrain height at tip and tail, and roll by edge angle. Let the body balance above it through IK. Low-pass the normal with a spring of about 0.1 s.

### character-7: Flips and spins pivot around the feet, so the head swings below the skis

- Where: game/main.js:168, character.js:195 (anchor 'feet'), slide.js:93-94, pogo.js:54
- Evidence: player.pos is the feet and the quaternion is applied there. When inverted, the top of the head computes to 1.43 m below player.pos, while the ground test only checks player.pos.
- Impact: Backflips look like a clock hand rather than a body rotating around its centre of mass. The head passes through the snow on low flips, and the rider lurches about 2 m on screen.
- Fix: When airborne, rotate about the centre of mass: offset root.position by c - q*c with c about (0, 0.95, 0), blended in over 0.1 s after take-off and out before landing.

### character-13: The chase camera only avoids terrain, so it goes through buildings and trees

- Where: game/camera.js:27-31 and :34
- Evidence: The occlusion loop and floor test call only terrain.height. Buildings has collide() but the camera has no access to it, and trees have no collision at all. Pull-in is instant (factor 1 at :32) with no smoothing.
- Impact: In Lauterbrunnen, Murren and Wengen the view clips inside chalets and walls hide the rider. On ridges the camera jumps in.
- Fix: Pass a world probe (terrain, building boxes on the existing grid, nearby trunks) and sphere-cast. Pull in over about 80 ms, dither-fade trees and walls closer than 3 m, and try yaw offsets before zooming.

### character-15: Under the parachute the canopy is out of frame, appears in one frame, and the wingsuit vanishes

- Where: game/sports/wingsuit.js:10, :33, :39 and :75; game/character.js:138, :207, :235 (gear is a single exclusive slot)
- Evidence: Projected with the real camera in steady canopy descent: y 1.8 m is at NDC 0.19, y 4 at 0.62, y 5.9 (canopy tips) at 1.09 and y 7.6 (canopy centre) at 1.64, so the canopy is above the top edge. Setting gear to 'chute' hides 'wing', and visibility is a plain on/off with no inflation.
- Impact: The payoff moment of the wingsuit is invisible: the player sees a person in a unitard descending on nothing.
- Fix: Give canopy mode its own camera (distance about 16, target height about 4.5). Make gear a set so suit and canopy coexist. Animate deployment over 1.2 s (pilot chute, streamer, cell-by-cell inflation, body swing).

### character-16: A wingsuit crash has no crash animation: the rider is standing the next frame

- Where: game/sports/wingsuit.js:67-72
- Evidence: On impact above 16 m/s it emits 'crash', sets mode 'ground', cuts velocity to 10% and returns. stun is never set, so walkStep supplies the upright idle on the next step.
- Impact: Hitting a cliff at 150 km/h ends with the rider standing calmly beside a 'Wipeout' message.
- Fix: Share one crash state across sports: tumble or ragdoll-lite with velocity along the slope, snow burst, camera hold, then a get-up.

### physics-1: Carving is a brake: every turn throws away sideways speed

- Where: game/sports/slide.js:40 (with :22 and :26-27)
- Evidence: Yaw rotates instantly, velocity is re-projected onto the skis, and the sideways part is deleted with exp(-grip*dt) and never turned into forward speed. Measured on a 25 degree snow plane, average speed was 128 km/h straight, 72 at +/-15 degree linked turns, 39 at +/-30, 29 at +/-45 and 24 at +/-60. On the flat, one second of full turn takes 20 m/s to 14.4 m/s, against 18.6 going straight.
- Impact: The best line is to point straight and never turn. Linked turns, the core pleasure of skiing, feel like wading.
- Fix: Rotate velocity towards the ski direction, conserving speed up to an edge-hold limit in g, and charge scrub only for slip beyond it. In a scratch prototype, returning most of the removed slip energy to forward speed gave 117/108/101/85 km/h for the same four turns. Keep a deliberate skid on hard steer plus brake.

### gameplay-1: Turning left about 1.5 net turns makes your heading spin uncontrollably (wingsuit, running, follow camera)

- Where: game/sports/common.js:11 and the duplicate in game/camera.js:4; used at wingsuit.js:45, common.js:72, camera.js:19, superman.js:32, pogo.js:43
- Evidence: lerpAngle uses JS %, which returns a negative result once a - b exceeds 3*pi. player.yaw and chase.yaw accumulate without wrapping, while the target comes from atan2 (-pi to pi). Measured with the real modules: lerpAngle(9.5, -3.07, 1) moves -6.287 rad when about 0 is expected. Wingsuit from the 3,900 m sky drop, holding A: normal at about 0.5 rad/s for 15 s, then at second 16 the peak yaw rate jumps to 36 rad/s and stays near 31 rad/s, and speed climbs from 137 to 266 km/h. Holding D is fine for the same period. Running in left circles: first spin at 17.4 s. Chase camera following steady left turns: first whip at 23.6 s, 15.6 rad/s.
- Impact: Any left spiral, carousel or long run that nets left turns makes the character and camera whirl, and in the wingsuit it destroys the flight. It would also break proximity flying, thermalling and ghosts.
- Fix: Use one shared helper: d = b - a; d -= 2*Math.PI*Math.round(d/(2*Math.PI)); return a + d*t. Import it in camera.js instead of duplicating it. Also wrap player.yaw once per step. superman.js:33 (yawRate) and slide.js:81 use the same % pattern and need the same change.

### gameplay-2: Every cable car travels through solid mountain

- Where: game/buildings.js:119-137 (Lifts constructor)
- Evidence: Towers are placed at fixed 520 m spacing regardless of terrain, and the cable is interpolated between them without a clearance test. I sampled the real curves at 1,500 points for the cabin floor (5.65 m below the cable) against terrain. Mürren-Birg: 51 m underground at worst, 15.6% of the route buried. Stechelberg-Mürren: 26 m, 27.3%. Stechelberg-Gimmelwald: 18 m, 7.5%. Gimmelwald-Mürren: 9 m, 32.8%. Mürrenbahn: 7 m, 13.4%.
- Impact: Cabins and cables visibly vanish into cliffs on the valley's signature transport, and riding them is impossible.
- Fix: Place supports from the terrain: sample ground plus clearance every 5 m, take the upper convex hull, put towers only at hull points, then re-check with sag and raise or add supports. In my test this gave 0, 2, 1, 0 and 0 intermediate towers, with spans up to about 2.5 km. Assert minimum clearance in a Node test.

### gameplay-4: Flying into a cliff at 150 km/h has no consequence

- Where: game/sports/wingsuit.js:61-65; game/main.js:118
- Evidence: Hands-off flights from all three cliff spawns cross the valley and hit the ground at about 41 m/s (147 km/h). The result was a 'crash' event with stun 0 and mode 'ground' on the same step, so the rider is simply standing and can walk on. Only slide.js sets stun on a crash.
- Impact: There are no stakes in the most dangerous sport, so skill, tension and any proximity score mean nothing.
- Fix: On sp2 > 16, set a tumble state for about 1.5 s, end the current run, show its result, and offer an instant retry (R) from the exit.

### gameplay-5: The opening run dead-ends in Mürren after 359 m

- Where: game/main.js:127; game/places.js:3
- Evidence: The default spawn 'allmendhubel' faces yaw 1.57 (east), towards the village. Simulated with no steering: 5 building crashes in 48.5 s, ending stuck at (3154, 5712) after 359 m. A crash repeats while the rider is still moving faster than 9 m/s against a wall.
- Impact: A new player who just points downhill gets a string of 'Wipeout' messages in the first minute instead of the big view.
- Fix: Start on an aimed, open line and guide it with the first course (see the first-five-minutes item). Emit one crash per impact by skipping the check while stun > 0.


## Medium

### ui-1: If mouse capture is refused, the game runs with no way to recapture the mouse or pause with Esc

- Where: game/input.js:25,30; game/main.js:109,136-137; README.md Controls table
- Evidence: resume() calls input.lock(), which swallows any rejection. Pause is triggered only by pointerlockchange, and no code handles Escape. In the live build I made requestPointerLock reject: paused=false, 1 lock call on resume, still 1 after clicking the canvas, and still unpaused after Escape. README says 'click the view to capture the pointer', but mousedown only sets dragging.
- Impact: The player has to hold a mouse button to look and cannot pause with Esc. The likely everyday trigger is pressing Esc then quickly clicking play, because Chrome refuses a re-lock for a short period after Esc. Pad players never need the lock, so Esc never pauses for them either.
- Fix: Add an explicit state machine (title, playing, paused, map) that owns pausing. Handle Escape directly, re-request the lock on canvas mousedown while playing, retry once after a rejection, and show 'Click to look around' while unlocked.

### ui-2: Keyboard users cannot move focus: Tab is bound to the map and swallowed

- Where: game/input.js:5,17-21; game/hud.js:75
- Evidence: KeyTab maps to 'map' and the window keydown handler calls preventDefault for every mapped key. Measured on the start screen: focus is on BODY, and after Tab it is still BODY with 'map' queued. Space on a focused Start button did nothing. Enter worked only after I focused the button by script. Arrow keys are swallowed too.
- Impact: The game cannot be started, travelled in or configured without a mouse. Fails WCAG 2.1.1. Enter or Space on the title, the most natural first key press, does nothing.
- Fix: Apply the game keymap only while playing. In menus leave Tab, arrows, Space and Enter native, and focus the primary action on open. Drop Tab as a map key or bind it only during play.

### ui-3: Browser shortcuts are hijacked, including Cmd+R

- Where: game/input.js:17-21
- Evidence: The handler matches e.code and ignores metaKey, ctrlKey and altKey. A synthetic Cmd+R was defaultPrevented and queued 'reset'. ControlLeft is also an undocumented 'sink' key.
- Impact: On a Mac, Cmd+R respawns the player instead of reloading. Cmd+P, Cmd+M and Cmd+[ also trigger game actions.
- Fix: Return early when metaKey, ctrlKey or altKey is held, remove ControlLeft, and clear held keys on Meta keyup.

### ui-4: M and Esc do not close the map after a slider or the graphics menu has been used

- Where: game/input.js:19; game/hud.js:50
- Evidence: Keydown returns early when the target is an input or select. After clicking the snow slider, M and Escape queued nothing and the map stayed open. Escape never closes the map, because no handler exists.
- Impact: The button says 'Back to the valley (M)', but M is dead as soon as you change the time or snow line. The most universal close key never works.
- Fix: Handle Escape and M at overlay level regardless of target, and blur sliders on change.

### ui-6: The sports bar covers the speed readout and stat line below about 1290px wide

- Where: app/globals.css:31,39; ski.png; overview.png
- Evidence: The bar is a fixed 730px and centred. With 157 km/h and a long wingsuit stat, the stat's right edge is 268px. It clears the bar by 7px at 1280 and overlaps by 83px at 1100, 121px at 1024 and 153px at 960. The speed number itself overlaps by 26px at 1024 and 58px at 960. ski.png shows '109' running under the bar and overview.png shows '923 m above g'. At 390px wide the bar is 484px and runs 47px off each side.
- Impact: The most important number in the game is clipped in a half-screen window, on an iPad-width view, or with the browser zoomed.
- Fix: Remove the permanent bar and show it only on sport change. Lay the bottom edge out as one grid with reserved columns.

### ui-7: Map panel overflows short windows and hides half the destinations with no scroll cue

- Where: app/globals.css:57-65; map.png
- Evidence: At 960x540 the panel is 597px tall with 97px of overflow and the close button's bottom is at 549. The place list is 245px visible of 337 at 1280x720, and 184 of 337 at 960x540, where only three full rows of seven show. At 640x360 (1280x720 at 200% zoom) overflow is 484px.
- Impact: Gimmelwald, Stechelberg and Sky drop are hidden at every size I measured, including 1728x995. Sky drop, the most exciting start, is last and not on the map either (hud.js:106 skips it).
- Fix: Make the map full screen, put places on the map itself, and move conditions and settings to their own screens.

### ui-8: Map labels collide and the player marker covers its own location

- Where: game/hud.js:104-114; map.png
- Evidence: Labels are drawn centred above each dot with no collision test. In map.png 'Mürren' and 'Mürren cliff edge' print over each other, 'Staubbach rim' runs into the 'Staubbach Falls' dot, and the arrow covers 'Above Mürren'. The 560px backing canvas is shown at up to 508 CSS px, so on a 2x Mac display it is stretched.
- Impact: The area around Mürren, where the game starts, is the least readable part of the map. Text and terrain look soft on Retina.
- Fix: Size canvases by devicePixelRatio, place labels by priority with four candidate positions, hide low ranks when zoomed out, and draw the marker last with an offset label.

### ui-9: Any click on the map teleports immediately

- Where: game/hud.js:76-79
- Evidence: The canvas click handler calls game.travelTo and closes the map. There is no selection, preview, confirmation, pan or zoom, although the cursor is a crosshair.
- Impact: Looking at the map by clicking it ends your run and drops you somewhere arbitrary, possibly on a cliff, with no way back because travelTo also overwrites the respawn point (main.js:94).
- Fix: Click selects, drag pans, wheel zooms, and a signpost card confirms with altitude and sport. Keep the previous spot as 'Back to where you were'.

### ui-12: Wind keeps roaring while the game is paused or the map is open

- Where: game/main.js:183; game/audio.js:22-26
- Evidence: audio.update(player.vel.length()) runs every frame outside the paused check, and pausing does not clear velocity. There is no visibilitychange handler anywhere in game/, components/ or app/.
- Impact: Pause at 157 km/h and the wind continues at that level for as long as the menu is up.
- Fix: Duck the master gain on pause, suspend the audio context when the tab is hidden, and pause on visibilitychange.

### ui-14: A device without WebGL2, or any boot error after download, gives a blank or stuck page

- Where: game/main.js:40,50,54-75; components/Game.tsx:11-15
- Evidence: The renderer is constructed before the HUD exists and outside the try block, and Game.tsx has no catch on the import or start. Terrain, trees and buildings are also built outside the try. No webglcontextlost handler exists.
- Impact: An unsupported browser shows an empty dark page with no message. A failure while building leaves the bar at 93% forever. A lost GPU context freezes the picture silently.
- Fix: Create the HUD first, wrap the whole boot, show a plain message with a Reload button, and handle context loss.

### ui-15: Pause is the start screen again, still saying 'Click to play'

- Where: game/main.js:136; game/hud.js:29-41
- Evidence: onLock calls showStart(true), so Esc returns the same panel with title, pitch paragraph and 'Click to play'. There is no Resume, Restart, Settings or Photo.
- Impact: It looks as though the run was lost. It is also the only screen listing controls, and it omits P photo, T and [ ] time, N mute, C descend and E parachute.
- Fix: Build a separate pause screen as described in the art direction.

### ui-16: The live HUD shows through behind the start card

- Where: game/hud.js:84; tour_start.png
- Evidence: ready() reveals .hud-play and .hud-start together. In tour_start.png the speed, dimmed sport bar, minimap and a hint clipped by the card's corner are all visible on a near-black background. The start screen is revealed before the first frame is rendered (main.js:130, loop at 192).
- Impact: First impression is a dialog over a clipped, dimmed interface, and briefly over black.
- Fix: Keep the HUD hidden until play and reveal the title only after the first frames have rendered.

### ui-17: Pad players cannot start, pause or use any menu

- Where: game/input.js:9,48; game/main.js:145-154; game/hud.js:71
- Evidence: Pad Start (button 9) and H map to 'help', which nothing consumes. usingPad is set and never read. The start button has only a click handler. The stick and A button do nothing in the map or start screens.
- Impact: The start screen advertises a gamepad, but you need a mouse to begin and to pick a destination, and prompts always name keyboard keys.
- Fix: Add menu navigation from D-pad, stick, A and B, make Start pause, and switch prompt glyphs using usingPad.

### ui-18: Changing graphics quality reloads the page and loses your place

- Where: game/main.js:82,86,127
- Evidence: setQuality sets location.href, and boot always travels to ?spawn or allmendhubel. store('sport') is written but never read back. The hour and snow line are restored, but position and sport are not.
- Impact: Following the game's own advice to press M and set Graphics to Low restarts you above Mürren, with no warning on the control.
- Fix: Apply pixel ratio, shadow size, AO and tree distance live. If a reload stays, save position, yaw and sport and warn first.

### ui-20: Overlays are not announced as dialogs and the background stays reachable

- Where: game/hud.js:29,42; app/globals.css:14
- Evidence: No role=dialog, aria-modal, inert or focus management. The visible title is a div and the only h1 is screen-reader-only text. The loading bar has no progressbar role. Reduced motion only disables CSS transitions, while camera shake and speed field-of-view kick (camera.js:39,43) ignore it.
- Impact: Once Tab works again, focus would move to sport buttons behind the card. Motion-sensitive players get no relief from the strongest motion.
- Fix: Use the native dialog element or inert on the HUD, restore focus on close, and tie shake and field-of-view kick to the reduced-motion preference plus a setting.

### terrain-light-5: Snow line changes and mountain shadows never reach the backdrop

- Where: game/terrain.js:165, 175-182; game/main.js:59, 83
- Evidence: Backdrop colours are computed once in the Terrain constructor with snowLine 1560. main.js:59 applies a saved snow line after construction, and setSnowLine only updates a uniform the backdrop material does not use. That material is a plain MeshStandardMaterial, not patchLit, and receiveShadow is never set.
- Impact: Setting the snow line to 2600 m or 700 m changes the valley but leaves the surrounding mountains as they were, with a visible border. In the evening, distant slopes that should be in shade stay sunlit.
- Fix: Use the shared terrain shader and snow uniform for the backdrop. Extend the sun-shadow bake to the outer ring at lower resolution.

### terrain-light-6: Blue-black patches are aerial-photo shadows, brightened and re-saturated

- Where: tools/bake_world.py (albedo section: gain up to 3.2, power 0.75); game/terrain.js:266, 272
- Evidence: 4.1% of the photo is distinctly blue, 10.3% on steep ground, with mean linear colour (0.039, 0.042, 0.068). The bake raises brightness per region by up to 3.2x but never neutralises the blue skylight colour, then the shader multiplies saturation by 1.25. The purple areas in the raw photo debug view line up with the dark blue patches in the wingsuit and overview frames (wing_1.png, over_1.png). They show wherever slope is below the 0.27-0.44 rock threshold or the threshold noise lets the photo through. Strong blue ambient (T1) deepens them.
- Impact: Navy and violet stains on cliffs, on the north-facing slopes at the map's corners and on the glacier.
- Fix: In the bake, detect shadow from brightness and blueness and from a hillshade at the photo's sun angle. Match shaded areas to nearby sunlit colour per channel, not just brightness. In the shader, use the photo only as a low-frequency tint on ground flatter than about 35 degrees, and drop the 1.25 saturation. The bake cache is not in the repo, so a re-bake means downloading the source data again; a one-off correction of albedo.jpg is possible without it.

### terrain-light-7: Close-range fog comes from spray and mist sprites, not from the haze

- Where: game/particles.js:10-14, 31; game/water.js:74-88
- Evidence: Haze optical depth at 1,750 m over 10 km is only about 0.085, so it removes 5-12% of light at 10 km and nothing up close. Snow puffs use a fixed scale of 500 pixels regardless of screen height, pixel ratio or field of view; radius is up to about 1 m, brightness 2.5 (above white), opacity 0.55 each, unlit and with no soft depth fade. Fall mist stacks 26 sprites up to 60 m wide at brightness 1.85 with no terrain fade; it bleaches the foot of Staubbach in the debug frames (falls_2.png) and appears as white balls on distant cliffs (over_1.png).
- Impact: The skier and trees ghost into white in ski.png, beige discs trail the snowboard, and the Staubbach plunge area looks bleached. The size also changes with resolution: the low-resolution captures exaggerate it compared with a Retina screen.
- Fix: Scale points by buffer height / (2*tan(fov/2)). Fade sprites near the camera and where they meet terrain, using the depth texture. Light them with sun and terrain shadow. Use smaller, textured, more numerous puffs, and a proper animated mist sheet at falls.

### terrain-light-8: Anything in the air is lit as if it were on the ground below

- Where: game/lighting.js:87-88; game/terrain.js:203-216
- Evidence: The baked sun shadow is a 2D map looked up by x,z only, computed for ground height + 1.2 m. Rider, gear, trees, buildings and cable cars all use it. On cliffs each 4 m texel starts from one nearest-sample height, so shadow bands stretch vertically down the wall (over_2.png, falls_2.png).
- Impact: A wingsuit or flying player high above a shaded valley floor turns dark although they are in full sun, and switches light as the ground beneath changes. Streaky shadows on cliffs.
- Fix: Store the height of the shadow ceiling instead of a 0-1 value: along the sun ray, max(H(w + d*t) - t*rise). Then compute sun = smoothstep(worldY - ceiling). Same bake cost, one 16-bit float channel, correct at any altitude and on vertical walls.

### terrain-light-9: The sky goes completely black while it should still be twilight

- Where: game/sky.js:42-65; three Sky.js sunIntensity cutoff
- Evidence: The Sky shader's sun term is zero once the sun is more than 2.3 degrees below the horizon. At 19:00 the sun is at -3.25 degrees, and at 05:30 it is at -6.3 degrees, both within civil twilight or just at its edge. The environment light is captured from the same black sky, so only the 0.76 hemisphere light remains. There are no stars, moon or horizon glow. See night.png.
- Impact: The last part of the selectable time range (5.5-19.25) is a black void with lit windows. No blue hour and no alpenglow, which are the most beautiful moments in this place.
- Fix: Add a twilight gradient, stars, a moon light and a night ambient floor. Drive the environment from that. Extend the time range to a full 24 hours.

### terrain-light-10: Backdrop does not meet the playable terrain at the map border

- Where: game/terrain.js:180; tools/bake_world.py (far section: inside samples = height - 6)
- Evidence: Comparing heights along all four edges, near minus far runs from -73 to +148 m. The 5th to 95th percentile is -13 to +21 m (west), -10 to +41 (east), -28 to +22 (north), -31 to +28 (south). Along 13-34% of the border the backdrop stands more than 5 m above the real terrain, and it is still drawn in the 40 m overlap strip.
- Impact: Steps, walls and slabs cutting through the ground at the edges of the play area.
- Fix: In the bake, blend outer heights to the real border over 300-500 m, and add a stitched border strip. With an 8 m outer ring the mismatch shrinks further.

### terrain-light-11: Terrain detail levels switch abruptly and close to the player

- Where: game/terrain.js:6-7, 135-151
- Evidence: Levels change at 260, 620, 1400 and 3200 m with no morphing. Height error against the 2 m data at the 95th/99th percentile: 4 m cells 0.8/3.0 m, 8 m cells 1.9/6.6 m, 16 m cells 4.2/12.7 m, 32 m cells 8.8/23.5 m. Skirts cover almost all gaps between levels (about 0.01% of edge samples exceed them).
- Impact: Ridges and cliff lips visibly jump as you ski or fly towards them, because errors concentrate on cliffs. Judged from geometry; I did not watch it in motion.
- Fix: Add distance-based vertex morphing (CDLOD) in the vertex shader, and choose each chunk's level by its own measured error so cliff chunks keep detail longer.

### terrain-light-12: Terrain shader does all its work on every pixel

- Where: game/terrain.js:260-280; game/lighting.js:51
- Evidence: 14 fbm calls of 4 texture reads each, plus 6 direct reads, is about 62 reads before the light map, shadow filter and environment. The nine wall-projected rock calls run even on flat snow and in forests, where rock = 0. Terrain is created before trees and buildings, and three sorts by material id, so hidden terrain under forests is fully shaded first. My captures drew 1.5-1.8 million triangles on Low with trees only partly streamed in; 522,000 are the backdrop, which is never culled.
- Impact: Likely the main GPU cost on High at Retina resolution (up to 2x pixel ratio). Not measured on a real GPU.
- Fix: Branch on rock and snow so only visible layers are sampled, bake noise octaves into a few textures, draw trees and buildings before terrain or add a depth pre-pass, and split the backdrop into culled tiles.

### terrain-light-15: Every step of the time or snow slider triggers heavy work

- Where: game/sky.js:40-68; game/terrain.js:187-227; game/main.js:82-83, 141
- Evidence: Each setHour rebuilds the environment map and re-bakes a 2048x2048 light map with up to 110 sun steps plus 144 sky steps per texel, a worst case of about one billion height reads. The time keys call it every 4 frames, and slider input calls it on each event. The 144 sky steps do not depend on the sun at all, but are redone each time. The snow slider also rebuilds the 560x560 map image on the CPU per event.
- Impact: Expected stutter when scrubbing time, and it prevents a smoothly moving sun. The duration on an Apple GPU is not measured.
- Fix: Bake sky visibility once. Update the sun part in strips over several frames and cross-fade between two maps. Debounce the map image.

### world-models-3: Trees change height by 15% at the LOD boundary, with a hard swap

- Where: game/trees.js:18-26, 71-74, 98, 106
- Evidence: Computed from the code: the near conifer top is 1.186 x surveyed height, the far one is 1.364 x. A 25 m tree is 29.7 m near and 34.1 m far. The swap is step(uHiDist), so there is no fade. Neither matches the README claim of 'measured height'.
- Impact: A ring of trees visibly shrinks as you ski or fly towards it, at 150 m on Low, 260 m on Medium and 380 m on High.
- Fix: Normalise both models to a top of 1.0 and drop the 1.12 factor. Dither-crossfade over about 15% of the distance using interleaved noise and discard.

### world-models-4: Forest streams in north-west first instead of nearest first

- Where: game/trees.js:131-146
- Evidence: New chunks are built in row order from the top-left corner with a shared budget of 5 per frame for far and near models. tour_wingsuit.png shows square-edged blocks of forest with bare forest-floor slopes beside them. That shot was taken at about 1 fps, so it exaggerates the duration.
- Impact: After each fast travel the forest fills in as square blocks, and the trees in front of the player are not prioritised. I estimate well under a second at 60 fps; not measured on a Mac.
- Fix: Sort missing chunks by distance and facing, and build the first ring before hiding the loading or travel fade. The GPU-placed forest below removes the problem.

### world-models-7: The two cabins on each line run through each other and through the towers

- Where: game/buildings.js:139-155, 162-167
- Evidence: Both cabins follow one shared curve in opposite directions (phase 0 and 0.5), so they occupy the same point at mid-line every trip. Tower columns are centred on the cable, and the cabin body hangs 4.4 m below it, inside the column. Cabins ease in and out but never stop at a station.
- Impact: Cabins clip visibly at every crossing and pylon.
- Fix: Offset two tracks by about +/-5 m for cable cars and +/-2.5 m for chairs, mount the ropes on cross-arms, and add a 20-30 s stop at each end.

### world-models-8: 13 of 18 lifts are dead: chairlifts have no chairs

- Where: game/buildings.js:144
- Evidence: Cabins are only made when a.c is not 'chair_lift'. The data has 13 chairlifts and 5 cable cars. The README says 'working cable cars', which is true only for those 5.
- Impact: The ski area has bare wires and poles and no movement.
- Fix: Add one InstancedMesh of chairs spaced 15-20 m along looped up and down ropes, moved in the vertex shader. About 1,000 chairs in 1-2 draws.

### world-models-9: Cables are always one pixel, black, and lifts ignore mountain shadow

- Where: game/buildings.js:120, 146-150, 158-159
- Evidence: LineSegments with LineBasicMaterial 0x16181a draw at 1 device pixel. The steel, cabin and glass materials are plain MeshStandardMaterial without patchLit, so they miss the baked sun shadow.
- Impact: Cables look like scratches on the picture, half as thick on a Retina display. Towers and cabins stay sunlit while the wall behind them is in shade.
- Fix: Draw ropes as camera-facing ribbons with real width (4-5 cm) and a 1.2 px minimum that fades by coverage. Pass every lift material through patchLit.

### world-models-11: Mist fades out exactly where you stand to see it

- Where: game/water.js:78, 82-83, 87
- Evidence: Alpha is multiplied by smoothstep(15, 90, distance) with a peak of 0.07, spread over 26 points per fall. My render about 30 m from the base shows none. uScale is a fixed 600 and never updated for viewport, pixel ratio or field of view (grep finds no other write), and the same applies to particles.js:11.
- Impact: No visible spray at any fall up close. Mist and snow-spray sizes also change with screen size.
- Fix: Use soft depth-faded sprites, fade only within 0-3 m, and set uScale from drawing-buffer height and camera fov on resize and on fov change.

### world-models-12: Real river outlines are drawn as flat sheets buried underground

- Where: game/water.js:63-71
- Evidence: The 'ponds and small lakes' loop takes every polygon, including 11 river polygons. Each is set at its lowest height + 0.25 m. The Weisse Lütschine polygon runs from 806 to 865 m and 146 of its 148 vertices are above the sheet. 6 of 22 polygons are skipped because one vertex is outside the map, including the reach through Lauterbrunnen. The visible river is only the centreline at a fixed 8.4 m width.
- Impact: The river has a constant ribbon width instead of its surveyed shape, and hidden geometry pokes out at the low ends.
- Fix: Clip river polygons to the map, triangulate them with interior points, take height from a smoothed downhill centreline profile, and keep the flat path only for ponds and reservoirs.

### world-models-14: Roofs are flat for physics, below the real ridge

- Where: tools/bake_world.py:66-67; game/sports/common.js:21
- Evidence: Roof height is the 60th percentile of vertex heights. The true ridge is above it by a median of 1.6 m, 3.3 m at the 90th percentile and 20.7 m at most. The README admits flat tops.
- Impact: Landing on a chalet roof puts the player inside it at the ridge and floating at the eaves. Sliding off roofs, an obvious stunt here, is impossible.
- Fix: Put roof triangles (94,404 in total) in the grid and return their height and normal, so roofs become ski-able slopes.

### world-models-15: Roof courses turn into wide zebra stripes on shallow roofs

- Where: game/buildings.js:21-22
- Evidence: The tile pattern is step(0.5, fract(worldY x 4)). On a nearly flat roof 25 cm of height spans many metres. pogo.png shows huge stripes on a large flat roof. There is no roughness or normal detail.
- Impact: Large station and hotel roofs look like a rendering error.
- Fix: Measure courses along the roof slope using the face normal, fade with fwidth, and use gravel or metal below about 12 degrees.

### world-models-16: Windows are placed on a world grid, so they are cut at corners

- Where: game/buildings.js:40-46; tools/bake_world.py:57-60
- Evidence: u is the world position projected on the wall, not the distance along it, and the window rule never knows the wall's width. street.png and night.png show windows sliced in half at corners and mullions breaking up at mid distance from raw step() edges.
- Impact: Facades look randomly tiled and shimmer in motion.
- Fix: In the bake, store wall start, wall length and local eave height per face. Centre whole window bays in the length. Replace step() with fwidth-based smoothstep.

### character-4: Ski pole tips hang 31 to 46 cm above the snow and there is no pole plant

- Where: game/character.js:125 and :205
- Evidence: The 1.15 m pole hangs from the wrist bone at a fixed rotation. Computed tip height in the rider frame is 0.31 m at crouch 0.3 and 0.46 m in a tuck. The pole starts at the LeftHand (wrist) bone, not the palm, and the fingers are never closed.
- Impact: The poles look like wires trailing from the wrists and never touch anything when turning, pushing or standing.
- Fix: Parent the poles to the hand with a grip transform, close the finger bones, and swing the shaft with a damped pendulum. Add a plant on each turn change and a double-pole cycle when W is held below 9 m/s.

### character-5: The snowboard travels 14 degrees off its direction of motion

- Where: game/sports/slide.js:110 (stanceYaw -PI/2 + 0.25) and game/character.js:206 (board never counter-rotated)
- Evidence: Simulated board.update on a straight run: the board's long axis is 14.3 degrees from the velocity in plan. The 0.25 rad offset was meant to open the rider's hips, but the board is fixed to the rider's frame, so it turns too.
- Impact: The board looks as if it is permanently side-slipping, even on a straight run.
- Fix: Keep the root aligned with the board and apply the 0.25 rad as pelvis and shoulder twist in the pose only.

### character-8: W throws a backflip on skis and pogo but a front flip on the snowboard

- Where: game/sports/slide.js:64 and :93 against :94; game/sports/pogo.js:23 and :54
- Evidence: Skis and pogo pitch by -flip about +X, which tips the head backward. The board rotates by -flip about +Z, which tips the head towards rider +X, the travel direction. The input is the same (moveY > 0).
- Impact: Trick controls contradict each other between sports, and W means backward on two of the three.
- Fix: Define forward as positive rotation about the axis perpendicular to travel, and share one air-rotation helper between the sports.

### character-9: Procedural pose to walk/idle changes in one frame

- Where: game/character.js:181-187 (only the anim to pose direction is seeded, :163-169)
- Evidence: Going from the 'fall' pose to idle moved the left hand 0.94 m in one 16 ms update. The switch happens on every jump landing (common.js, end of walkStep: pose = onGround ? null : 'fall').
- Impact: Every landing on foot, every superman touch-down and every switch to walking snaps.
- Fix: Store the last local quaternions and blend them out over about 0.2 s (inertialisation). Add a landing crouch driven by impact speed.

### character-10: Feet slide when walking and running, and leg speed halves at the walk/run changeover

- Where: game/sports/common.js, last line of walkStep (animSpeed), and character.js:184
- Evidence: Stance-foot speed measured from the clips: walk 1.67 m/s, run 3.63 m/s. The code assumes 6.2 m/s for run. At the top run speed of 8.5 m/s the time scale is 1.37, so the feet cover about 5.0 m/s and slide about 41%. Crossing 5 m/s flips the time scale from 1.6 to 0.8. Walk (0.967 s) and run (0.70 s) are blended without phase sync.
- Impact: The running rider skates over the ground, and the legs visibly slow down as the rider speeds up.
- Fix: Drive one shared normalised phase by distance travelled divided by blended stride length. Lower the default pace (3.4 m/s is a jog) and add foot-plant IK on slopes.

### character-11: The helmet is smaller than the head, so orange scalp and face push through

- Where: game/character.js:105-107
- Evidence: Head mesh bounds in head-bone space run to 20.96 cm up, 13.8 cm forward and 11.1 cm back. The helmet sphere (radius 11.4 at y 8.6, z 1.2) reaches 20.0, 12.6 and 10.2. 230 of 631 head vertices in the helmet zone lie outside it (this count includes the open face area). The bald orange head shows in pogo.png, night.png and proto.png.
- Impact: The rider reads as a naked mannequin with a dark patch rather than someone wearing a helmet.
- Fix: Replace it with a fitted helmet, goggles, strap and collar, as in the kit opportunity. A stop-gap is to scale the shell by about 1.12 and hide head vertices under it.

### character-12: Leaning a turn puts the hips on the wrong side of the skis

- Where: game/character.js:32-35 (lean * 0.25 on the thighs and shins)
- Evidence: At lean +0.55 (left turn, body rolled left) both feet move about 12 cm to the left of the hips in the rider frame: left foot x 0.245, right -0.005, hips 0. That partly undoes the roll. Skis also slide off the simulated position by the same amount.
- Impact: Carves look like a stiff plank tilting. There is no angulation (hips in, shoulders level), which is what makes skiing look like skiing.
- Fix: Flip the leg term, counter-tilt the spine by about 40% of the lean, drop the inside hip, extend the outside leg and shorten the inside leg by IK.

### character-14: The camera trails further behind at speed and its distance depends on frame time

- Where: game/camera.js:23, :33-37
- Evidence: The look-at target chases the rider at a rate of 22/s with no velocity compensation. Simulated camera-to-rider distance: ski at 30 m/s is 7.9 m (nominal 6.4); fly at 230 m/s is 16.2 m (nominal 7.5). At 230 m/s the distance is 17.0 m at 120 Hz, 16.2 at 60 and 14.6 at 30; alternating 16/33 ms frames wobble it by 0.4 m. FOV also widens, to a vertical 89 degrees at 230 m/s.
- Impact: The rider shrinks just when speed should feel intense, and uneven frame times show as judder. An 89 degree vertical FOV is about 120 degrees across on 16:9, which stretches the edges.
- Fix: Lead the target by vel/stiffness, or use a critically damped spring in the rider's moving frame, and choose the pull-back deliberately. Cap vertical FOV at about 78 and get speed from low height, near-ground detail and spray.

### character-17: Snow spray changes size with graphics setting and window size

- Where: game/particles.js:11-12 (uScale fixed at 500)
- Evidence: Correct scale is drawing-buffer height / (2 tan(fov/2)). For a 900 px tall window at FOV 71 that is about 505 on Low, 789 on Medium and 1262 on High (DPR 2). Sprites are therefore about right on Low, 63% of intended width on Medium and 40% on High.
- Impact: The best graphics setting gives the weakest spray. The owner's Mac on High sees about a sixth of the intended sprite area.
- Fix: Set uScale from renderer.getDrawingBufferSize and the camera FOV each frame. The waterfall points in game/water.js:77 use the same fixed-scale pattern (600).

### character-18: Spray is flat white discs that fog over the rider and ignore shade

- Where: game/particles.js:12-13, :32; game/sports/slide.js:53-54; aerial pass in game/post.js
- Evidence: ski.png shows the rider washed out at 109 km/h going straight, because emission starts at speed > 14 m/s with no carve and the camera flies through the cloud. board.png shows separate round beige blobs. Colour depends only on sky.day, not the baked sun-shadow map or sun direction. Sprites do not write depth, so the haze pass treats them as being at the distance of whatever is behind them.
- Impact: Skiing fast hides the character, and the powder looks like dirt on the lens.
- Fix: Emit from the ski edges in ribbons away from the turn, fade sprites within 3 m of the camera, use a small noise sprite sheet with soft depth fade, and light by lightmap sample and sun phase.

### gameplay-3: Snow-carving hiss sticks on after you leave skis or board

- Where: game/sports/slide.js:86 (only writer of world.carve); game/main.js:83-87 and 183; game/audio.js:25
- Evidence: world.carve is set only by the ski and board update and is never reset. In Node: carve right for 1 s (carve = 1), switch to On foot, 10 s later it is still 1, and it is still 1 after 5 s on the pogo. The audio gain is min(0.22, carve*0.22), so the hiss is held at full level.
- Impact: Switching sport mid-turn, a headline feature, leaves constant white noise until you next ski.
- Fix: Zero world.carve, world.agl and world.glide in game.setSport and at the start of each step, and let each sport write what it uses.

### gameplay-6: All 13 chairlifts are empty cables with no chairs

- Where: game/buildings.js:145 ('if (big)')
- Evidence: Cabins are built only for non-chairlift lines. features.json has 13 chair_lift lines totalling 10.2 km and 5 cable_car lines. The class comment and README describe moving cabins and working lifts.
- Impact: The ski area looks abandoned.
- Fix: Add one InstancedMesh of about 820 low-poly chairs (25 m spacing, both directions), positioned along the same curves. That is one extra draw call plus one for shadows.

### gameplay-7: Roads are missing from the vector data, and rail loses its type

- Where: tools/bake_world.py:134-138; tools/bake_overture.py line writer for 'transportation'
- Evidence: public/data/features.json has only obbs, water, rail and aerial. Roads and paths are rasterised into the G channel of lines.png (bake_world.py:113-116) and then discarded. Rail is written as bare point lists, so mainline, sidings and funiculars cannot be told apart. One 2-point, 1.2 km entry (4356,1365 to 3163,1604) runs straight up the cliff at up to 79% grade beside the Mürrenbahn cable car. It is probably the old funicular alignment.
- Impact: Traffic, hikers and named trails cannot follow anything today, and a naive train system would drive up a cliff.
- Fix: Export roads and paths with class and name, plus the rail class, into a separate lazily loaded routes.json. Overture is reachable from this environment and release 2026-12-16.0 (the one pinned in the script) is still listed. The .cache folder is not in the repo, so lines.json must be fetched again. Do this without re-running the terrain bake.

### gameplay-11: Wind keeps roaring while paused or on the map

- Where: game/main.js:183
- Evidence: audio.update runs every frame with player.vel, which is frozen rather than zeroed on pause. From code reading; not listened to.
- Impact: Pausing mid-flight leaves loud wind over the menu.
- Fix: Fade the world bus down on pause and pass speed 0. Suspend the AudioContext when the tab is hidden.

### perf-deploy-1: Blank page with no message when WebGL is unavailable or startup throws outside the data load

- Where: game/main.js:40 (renderer created before the HUD on line 50 and outside the try on line 54); components/Game.tsx:11
- Evidence: I stubbed getContext('webgl*') to return null on the served build. .game-host innerHTML was an empty string, with an uncaught 'THREE.WebGLRenderer: Error creating WebGL context.' From reading the code, the same path covers a failed chunk import in Game.tsx (no catch) and any exception in Terrain, Trees, Buildings or Post, which are all built after the try block.
- Impact: With hardware acceleration off, a blocked GPU, too many open contexts or a failed chunk, the visitor sees an empty dark page. On a public link that reads as a dead site.
- Fix: Create the HUD first. Wrap the whole of start() and the dynamic import in one try/catch that shows a proper failure screen with the reason, a hint to turn on hardware acceleration, and a Retry button. Add a <noscript> line.

### perf-deploy-2: World goes almost black after a WebGL context loss

- Where: game/terrain.js:186-228 (lightTarget), game/sky.js:62-67 (PMREM target); no contextlost/contextrestored handler anywhere in game/
- Evidence: I used WEBGL_lose_context to lose and restore the context on the served build. The lightmap texel read [255,218,0,255] before and [0,0,0,0] after. The frame at Mürren went from bright snow to near-black silhouettes. Calling game.setHour(sky.hour) restored it. Captures: (scratch) audit/perf/sheet.png (tile 4 is after the loss, tile 5 is after setHour).
- Impact: three.js rebuilds buffers and ordinary textures, but baked render targets are lost. After a GPU reset, which can happen on sleep/wake, a GPU switch or memory pressure, the player gets a dark valley until they happen to change the time of day.
- Fix: On webglcontextlost, pause and show 'Restoring graphics'. On webglcontextrestored, call game.setHour(sky.hour) after three's own handler, then resume. Dispose the old PMREM generator and create a new one, because reusing it logged 'object does not belong to this context' warnings.

### perf-deploy-3: False 'Running slowly' warning after returning to the tab, and real slowness gets no automatic help

- Where: game/main.js:144 (fpsAcc += dt before the clamp) and :189
- Evidence: requestAnimationFrame stops in a hidden tab, so the first dt on return can be minutes. It is added to fpsAcc unclamped, so fpsAcc > 6 and fps < 22 are both true. The warning shows and game.warned is then set for the session. The first 6 seconds also include shader compilation and tree streaming.
- Impact: A fast Mac is told to drop to Low after an alt-tab. The one-time flag is then used up, so a real slowdown later is never reported. Below 20 fps the dt clamp of 0.05 s also turns the game into slow motion.
- Fix: Ignore any frame over 250 ms and any time while paused or in the first few seconds. Use a rolling median. Replace the toast with automatic resolution scaling (see opportunities).

### perf-deploy-4: Changing graphics quality reloads the page and loses your place

- Where: game/main.js:82 and :127
- Evidence: setQuality writes localStorage and assigns location.href. On boot, startPlace is params.get('spawn') || 'allmendhubel', and position is never saved. 'sport' is written on line 86 but no code reads it back.
- Impact: A player who changes Graphics mid-run is sent back to the default start on the default sport, after a full re-decode of the world. Every reload also forgets where they were.
- Fix: Apply presets live: renderer.setPixelRatio, sky.setShadowQuality, trees.far/hiDist and their uniforms, and rebuild only the Post composer. Save { x, z, y, yaw, sport, hour, snow } on pause and pagehide, and offer Continue on the start screen.

### perf-deploy-5: Backdrop mountains and all buildings are fully submitted every frame, with no culling

- Where: game/terrain.js:154-184 (frustumCulled = false, centre removed by discard); game/buildings.js:80 (one mesh, frustumCulled = false, castShadow = true)
- Evidence: Measured by running the game's own modules in Node. The far mesh has 522,242 triangles, including the 8 km centre that the fragment shader throws away. Buildings are 454,110 unindexed vertices, or 151,370 triangles, drawn in both the main and shadow passes. They cover only 284 cells of 256 m, with at most 6,146 triangles per cell. Terrain itself is only 0.15-0.33M triangles.
- Impact: About 0.82M triangles per frame are spent regardless of where the camera looks, more than twice the playable terrain. discard in the far shader can also defeat early depth rejection.
- Fix: Leave the centre quads out of the far index buffer and split it into tiles with bounding boxes. Split buildings into 256 m cells with normal frustum culling, and index them: only 197,231 of the 454,110 vertices are unique by position and info (normals not included in that test).

### perf-deploy-6: Tree shadow pass draws forests far outside the shadow box

- Where: game/trees.js:96, :103 and :116; game/main.js:22-24
- Evidence: Hi-detail chunks stay visible within treeHi + 192 m and have frustumCulled = false, so every one is submitted to the shadow map. The box only extends 60/90/120 m from the player. Measured shadow-pass tree triangles at Lauterbrunnen: 0.34M Low, 1.19M Medium, 1.47M High. At Sky drop on High it is 1.69M while the player is about 3 km up. For comparison, all trees in the main pass at Lauterbrunnen on High are 2.09M.
- Impact: The shadow map is redrawn every frame, so most of this geometry work produces nothing on screen.
- Fix: Set castShadow per chunk only when the chunk overlaps the light's box plus tree height. Skip tree casters when the player is more than about 150 m above ground. At altitude, refresh the shadow map every second or third frame.

### perf-deploy-7: After fast travel, trees fill in from the north-west corner, so nearby forest is missing at first

- Where: game/trees.js:106 and :118-131; lo-detail fade on :61
- Evidence: The chunk loop runs from j0,i0 with a budget of 5 builds per frame and does not sort by distance. Lo-detail trees are scaled to zero inside treeHi, so there is nothing near the player until the hi chunk is built. Simulated with the real modules, the 3x3 chunks around the player are ready only at frame 18-47 on Medium and 22-75 on High. That is up to 1.25 s at 60 fps or 2.5 s at 30 fps. Building all of them costs only about 60-115 ms of CPU in total.
- Impact: Every arrival shows a bare hillside with forest popping in around you, which undermines the first impression of each place.
- Fix: Visit chunks in order of distance, build hi and lo for the nearest first, and budget by milliseconds. On travel, build the near ring synchronously behind a short fade (the full set was about 0.1 s in Node).

### perf-deploy-8: Changing the time of day rebakes everything on each step

- Where: game/main.js:80 and :154; game/hud.js:73; game/sky.js:40-68; game/terrain.js:203-216
- Evidence: Every slider event, and every 4th frame while [ or ] is held, re-renders the environment map, allocates a new PMREM target, re-marches the 2048x2048 lightmap (up to 110 sun steps plus 144 sky steps per texel) and writes localStorage. In the software renderer, setHour plus 2 frames took 9.8 s against about 0.6 s for an ordinary frame. The sky-visibility half does not depend on the sun at all, yet is recomputed each time.
- Impact: Likely stutter when scrubbing, and it rules out a smoothly moving sun, which this game badly wants. The real cost on an Apple GPU was not measured.
- Fix: Bake sky visibility once into its own target. Bake sun visibility in tiles across frames, for example 1/16 per frame, and blend between two maps. Debounce the environment map and the localStorage write until the input settles.

### perf-deploy-9: Wind keeps roaring while the game is paused

- Where: game/main.js:183; game/audio.js:21-26
- Evidence: audio.update(player.vel.length(), ...) runs every frame whether or not the game is paused, and pausing does not clear velocity. No code calls ctx.suspend(). If the tab is hidden, the loop stops and the last gain is simply held.
- Impact: Pressing Esc or opening the map at 200 km/h leaves full-volume wind playing over the menu, and it can continue in a background tab.
- Fix: Ramp the master gain down and suspend the AudioContext on pause and on visibilitychange. Resume it in game.resume().

### perf-deploy-10: Re-entering quickly after Esc can start the game without mouse capture, and Esc then does nothing

- Where: game/input.js:30; game/main.js:109 and :136
- Evidence: lock() swallows the rejection from requestPointerLock and resume() has already set paused = false. The Pointer Lock spec says immediate re-entry after Esc must fail, and three.js forum reports describe roughly a one-second window in Chrome. The only pause route is pointerlockchange, which never fires if the lock was never gained. Found by code reading, not reproduced.
- Impact: The player is moving but the mouse does not look around, and Esc will not bring the menu back.
- Fix: Await the lock promise. On rejection, keep the menu up with a short 'Click to continue' state and retry after about 1.3 s. Add an Escape key handler that pauses whenever the pointer is not locked, and pause on visibilitychange.

### perf-deploy-11: Phones and tablets download 26 MB for a game they cannot control

- Where: components/Game.tsx:11; game/input.js (no touch or pointer handlers); game/hud.js:34
- Evidence: There are no touch or pointer events in the input code, and nothing checks the device before the download starts. README.md lists 'no touch controls yet' as a known limit, but the page never says so.
- Impact: A link opened on a phone spends about 26 MB of the visitor's data and the Hobby allowance, then shows a play button that leads nowhere. Memory use may also crash the tab on iOS (not tested).
- Fix: Detect (pointer: coarse) with no gamepad before importing the game. Show a designed 'Best on a computer' card with a still or short clip and a copy-link button. Touch controls can come later.

### perf-deploy-12: Mixamo character is published as a raw file in a public repo with no licence notice

- Where: public/models/Xbot.glb (2.93 MB); README.md, 'Open-source building blocks'
- Evidence: The GitHub API reports the repo as public with license null. Adobe's FAQ, read through a search summary, allows royalty-free use in games. Adobe community posts, a secondary source, say redistributing raw character or animation files is not allowed. Four of the seven clips in the file (agree, headShake, sad_pose, sneak_pose) are never used, about 370 KB.
- Impact: Playing it inside the game looks fine, but redistributing the .glb in a public repo is a grey area. It is also the default mannequin people recognise from three.js demos, which works against 'less vibe coded'.
- Fix: Replace it with an owned or CC0 character that has proper ski clothing. Until then, credit Adobe Mixamo clearly. The file stays in git history even after removal, so decide whether to rewrite history or make the repo private.

### perf-deploy-13: Data credits are incomplete

- Where: game/hud.js:51; README.md, 'Data and credits'; tools/bake_terrain.py:13
- Evidence: The only in-game credit is one unlinked line inside the map panel. It names swisstopo and OpenStreetMap via Overture. The backdrop from Mapzen/AWS Terrain Tiles is not credited in the game, and the tile project's attribution page asks users to credit the underlying sources (for Europe, EU-DEM/Copernicus wording). features.json is OSM-derived data served publicly, with no ODbL notice beside it.
- Impact: swisstopo requires a source reference. OpenStreetMap asks for legible attribution where people expect it, and accepts a link to openstreetmap.org/copyright. All of this is cheap to get right before the link is shared.
- Fix: Add a Credits screen reachable from the start menu, with links: © swisstopo, © OpenStreetMap contributors (ODbL), Overture Maps, Terrain Tiles with its EU-DEM/Copernicus line, the character, and the libraries. Add a DATA-LICENCES file beside public/data stating that features.json is under ODbL.


## Low

### ui-10: Fast travel silently changes your sport

- Where: game/main.js:105; game/places.js; game/hud.js:66-69
- Evidence: travel() always calls setSport(p.sport). In the live build, skiing then travelling gave Birg=board, Mürren=walk and Mürren cliff edge=wingsuit. The place buttons do not say so.
- Impact: You pick Mürren to ski there and arrive on foot. It reads as a bug.
- Fix: Keep the current sport unless the player picks the suggested one, and show the suggestion on the destination plate.

### ui-11: Clicking the minimap opens the map without pausing

- Where: game/hud.js:72,86; game/main.js:149
- Evidence: Only the M path sets paused and input.enabled=false. Clicking the minimap in the live build gave mapOpen=true, paused=false, inputEnabled=true.
- Impact: The rider keeps moving and answering WASD behind the map. It needs an uncaptured pointer, so it follows directly from UI-01 and pad play.
- Fix: Route every map open and close through one game.openMap() and closeMap() pair.

### ui-13: Muting before play is ignored

- Where: game/audio.js:4-18,20; game/main.js:152
- Evidence: start() creates the master gain at 0.7 without reading this.muted. setMuted before start only sets the flag, because this.master does not exist yet.
- Impact: Press N on the title and the toast says 'Sound off', then sound starts anyway. The next N press says 'Sound on'. The mute choice is also not saved between visits.
- Fix: Initialise the gain from this.muted and store volume and mute.

### ui-19: Moving the snow line does not change the map beside the slider

- Where: game/hud.js:74; game/main.js:81; game/hud.js:93-103
- Evidence: The slider rebuilds mapImage, but nothing calls drawMap for the open map. It is drawn only in showMap(true).
- Impact: The one control whose effect should be visible on the map appears to do nothing until you close and reopen it.
- Fix: Redraw after setSnowLine. A shader map makes this a live uniform.

### ui-21: Primary button text fails contrast

- Where: app/globals.css:52
- Evidence: White on #ff5a2a computes to 3.11:1. The label is 16px bold, below the large-text size, so it needs 4.5:1.
- Impact: The main action on both menus fails WCAG AA.
- Fix: Black on signpost yellow, 12.4:1.

### ui-22: Place names and facts in the interface do not match the place

- Where: game/places.js:3-4,19-22
- Evidence: Birg says '2,670 m' but the live spawn is at 2585 m, which the HUD then shows. The start point has id allmendhubel but is labelled 'Above Mürren'. nearestPlace ignores height, so overview.png shows 'Trümmelbach' while 923 m above the ground. Beyond 520 m from any of 13 points the label falls back to 'Lauterbrunnental'.
- Impact: A game sold on 1:1 accuracy contradicts itself on its own location label.
- Fix: Read altitude from the terrain at spawn, use real names (Allmendhubel), and add named waters, lifts and summits to the lookup with a height-aware 'above' form.

### ui-23: No favicon, share image or web manifest

- Where: app/layout.tsx:4-7; app/; out/
- Evidence: Metadata has only a title and description. There is no icon file in app/ and none in the build output.
- Impact: Once on Vercel, a shared link has no picture and the tab shows a blank icon.
- Fix: Add app/icon.svg (a yellow signpost arrow), a baked map-sheet Open Graph image and metadataBase.

### terrain-light-14: Physics snow and visible snow disagree

- Where: game/terrain.js:39-43 and 302-308; game/sports/slide.js:29
- Evidence: snowAt uses only altitude. The shader also shifts the line by up to about +/-160 m of noise and by aspect (nW.z*130), and removes snow on steep ground, in forest and on low roads. Even ignoring noise, 14.5% of the area physics treats as snow is drawn mostly bare, about 10% of it forest floor.
- Impact: Skis glide at full speed over visibly bare ground, spray appears from grass, and some white patches are slow.
- Fix: Bake one snow-cover map (altitude, aspect, slope, forest, noise) that both shader and physics read, with the snow line as an offset.

### world-models-17: The whole valley of buildings is drawn twice per frame with no culling

- Where: game/buildings.js:80
- Evidence: One mesh of 151,370 triangles with frustumCulled=false and castShadow=true. All of it also goes through the shadow pass, although the shadow box covers only 60-120 m either side of the player. Vertex data is 31 bytes per vertex, about 14 MB for 454,110 vertices.
- Impact: About 300k triangles a frame regardless of view. Tolerable today, but it blocks adding detail to buildings.
- Fix: Sort triangles into 256 m tiles (at most 1,024, most empty), cull per tile, and use only nearby tiles for shadows.

### character-19: Hands never grip: the pogo bar floats about 12 cm from the palms and fingers stay in the idle pose

- Where: game/character.js:223-233 (bar), :9 and :11 (hand follows forearm, no finger bones in CHAIN)
- Evidence: Distance from palm (Middle1) to bar measured at 0.115, 0.119 and 0.123 m for crouch 0, 0.5 and 1. Hands are only 10 to 14 cm apart on a 50 cm handlebar.
- Impact: The pogo looks as if it is being mimed, and poles and handles are never held.
- Fix: Put grip targets on the props, solve the arms by two-bone IK and add a grip finger pose.

### gameplay-8: Trick credit can be farmed by wiggling

- Where: game/sports/slide.js:64 and 76
- Evidence: p.spin accumulates Math.abs(spin). Alternating left and right every 0.1 s in the air gave a net yaw change of 0.00 rad and a trick event of spin: 900.
- Impact: Already shows false '900°' toasts, and would make any scoring meaningless.
- Fix: Accumulate signed spin and report the absolute value rounded to 180, or keep the largest single-direction run.

### gameplay-9: Skimming the ground in Fly mode fires 'land' continuously

- Where: game/sports/superman.js:28; game/main.js:119
- Evidence: 3 s of boosted flight angled into the valley floor emitted 66 'land' events with impact 12. Each one creates a new oscillator thump and resets the camera shake.
- Impact: Machine-gun thumping and constant shake, plus junk events for any challenge listening on the bus.
- Fix: Emit only on the airborne-to-ground transition, and use the real vertical impact speed.

### gameplay-10: A clean parachute landing gets no response at all

- Where: game/sports/wingsuit.js:36; game/main.js:119
- Evidence: The landing emits { impact: 3, chute: true }, but the handler only reacts when impact > 4 and ignores the chute flag. Verified: the event fired, and no toast, sound or shake follows.
- Impact: The climax of every wingsuit flight ends in silence.
- Fix: Handle chute landings explicitly: a soft footfall and canopy rustle, then a flight summary with drop, distance, top speed and closest pass.

### gameplay-12: The place name ignores altitude

- Where: game/places.js:18-22; game/main.js:184
- Evidence: nearestPlace compares only x and z within 520 m. At x 3900 to 4050, z 5784, where the ground is 851 to 881 m, it returns 'Mürren cliff edge', which is about 1,600 m up. Edge places are also stored at their pre-walk coordinates.
- Impact: The HUD says you are on the cliff edge while you stand on the valley floor, and discoveries built on it would trigger from the wrong level.
- Fix: Include height in the test (for example, within 120 m vertically) and use the resolved edge position.

### gameplay-13: Progress is not kept, and the saved sport is never read

- Where: game/main.js:86 and 127-129; game/input.js:5 and 9
- Evidence: store('sport') is written on every change but never read. Position is never stored. Every session starts at 'allmendhubel'. The H key and gamepad Start are mapped to 'help', which no code handles.
- Impact: Each visit starts from zero, and a controller player pressing Start gets nothing.
- Fix: Save place, sport and journal, and offer Continue. Wire 'help' to pause and controls.

### gameplay-14: Birg is labelled 2,670 m but the altimeter shows about 2,585 m

- Where: game/places.js:4
- Evidence: The terrain height at the spawn (700, 5440) is 2,585 m. The cable-car top station is modelled at about 2,676 m, 45 m further west.
- Impact: A small, visible contradiction in a game that sells 1:1 accuracy.
- Fix: Move the spawn to the station, or build the altitude into the label from the terrain.

### perf-deploy-14: No caching or versioning plan for the world data

- Where: /home/user/oberland (no vercel.json); game/data.js:62-66
- Evidence: The data URLs are fixed names such as /data/height.bin.gz. Vercel documents its default as 'public, max-age=0, must-revalidate' (search excerpt; not confirmed specifically for files in public/). Every visit would then revalidate each file. Simply adding a long cache to these names would mix old and new files after a re-bake, for example a new meta.json with an old height file.
- Impact: Repeat visits are slower than they need to be, and the obvious one-line fix would cause corrupted-looking terrain after an update.
- Fix: Have the bake write to /data/<content-hash>/ and import that hash into the build. In vercel.json, set 'public, max-age=31536000, immutable' for /data/(.*) and /models/(.*). Set outputDirectory to out only if auto-detection fails.

### perf-deploy-15: No favicon, social card or canonical URL

- Where: app/layout.tsx:4-8
- Evidence: /favicon.ico returns 404. out/index.html contains no og:image and no icon link. There is no metadataBase.
- Impact: A shared link shows as plain text and the tab has a blank icon. For a visual project this is the first thing people see.
- Fix: Add app/icon.svg, app/apple-icon.png and a static 1200x630 app/opengraph-image.png from a real in-game shot. Set metadataBase, openGraph and twitter card, and rewrite the title without the dash and buzzwords.

### perf-deploy-16: Public repo hygiene

- Where: tools/__pycache__/ (2 files); .gitignore; package.json:9
- Evidence: Two .pyc files are committed and contain the path tools. .gitignore covers neither __pycache__ nor .vercel nor .env files. There is no LICENSE file. 'npm start' runs 'npx serve', which is not a declared dependency. No Node version is pinned, while Next needs >=20.9. A grep of the source for obvious tokens, keys and personal paths found none.
- Impact: It looks careless to anyone who opens the repo. Without a licence nobody knows what they may reuse, and the ODbL data and Mixamo file need stating separately.
- Fix: Remove the .pyc files, extend .gitignore, add a LICENSE for the code plus a data and third-party notice, add 'engines', and either declare serve or drop the script.

### perf-deploy-17: Bad URL or saved values are not validated, and scrubbed clocks can read '06:60'

- Where: game/main.js:64, :124 and :153; game/hud.js:87
- Evidence: +params.get('t') is passed straight to sky.setHour, so ?t=abc gives NaN for the hour, sun direction and lighting (code reading). Stepping by 0.1 from 6 gives 6.9999999999999964, which this formatting code turns into 6:60 (arithmetic checked).
- Impact: A mistyped share link can produce broken lighting, and the clock occasionally shows an impossible time.
- Fix: Use one readNumber(value, min, max, fallback) helper for all params and storage. Store the hour as whole minutes and format it in one function.


## Found while checking

- HIGH, already fixed in source but not in the served build: whole-screen black flashes. In the build at localhost:3000 I caught 2 fully black frames (mean 0, 100% dark) in 42 sampled frames, one on the title orbit and one on the default ski run; a second run of 54 frames had none. Commit 2be07bf (15:22) attributes this to NaN terrain normals smeared across the frame by bloom and guards terrain.js and post.js. out/ was built at 14:56 and does not contain the guard string, so every screenshot and browser check so far describes the old code. Rebuild and redeploy, then re-check. I could not verify the fix. finite() turns a bad pixel black, so single dark specks remain possible if another material produces NaN.
- HIGH: a second source of dark flashes that the NaN fix does not touch. Trees have no collision and the camera ignores them (camera.js:27-34), so it passes inside dark double-sided crowns. In simulation with the real tree list, the default ski run enters a crown 6 separate times in 60 s, and the title orbit sits inside a crown for 63% of its rotation at the default spawn.
- HIGH: every cliff can be walked up. walkStep and the other sports snap pos.y to the terrain height however high the step is (game/sports/common.js:67-69). Holding W on foot from Staubbach Falls climbed from 806 m to 1,338 m in 150 s, and running reached 1,502 m; from (4250, 5182) running reached 1,903 m. One step rose by up to 4.8 m. Flying into the Staubbach wall with boost jumps the player up 29 m in one physics step. This undermines the lifts, the cliffs and any challenge. Fix: test slope and step height, and treat steep faces as walls.
- HIGH: holding W, which is also the push key, turns an ordinary jump into a wipeout. After 0.3 s in the air W becomes a flip at 5.2 rad/s (game/sports/slide.js:65). On a simulated 0.3 slope, a tapped jump with W held gave 0.96 s of air and a crash; the same jump without W landed cleanly. The game teaches W as push, then punishes it. Fix: require a fresh key press or a separate trick key, and add landing assistance.
- MEDIUM: landing backwards after a 180, the simplest trick, is punished. slide.js:81 swings the skis only 70% of the way to the travel direction. In simulation a clean 180 landed at 96 km/h, was left 54 degrees sideways, and was down to 56 km/h 0.6 s later. There is no switch riding. Fix: accept landings near 180 degrees as switch, or complete the alignment quickly without the grip penalty.
- MEDIUM: falls on foot have no consequence. Running off the Mürren edge landed at 119 m/s vertical speed and the rider simply kept running. walkStep emits 'land' but never sets stun or 'crash' (game/sports/common.js:68).
- MEDIUM: the near shadow map is snapped on the wrong axes, so shadow edges should crawl as the player moves. sky.js:73-76 rounds the target in world x, y, z, but the texel grid lies in the light's rotated plane. A fixed point's sub-texel position changed 0.76, 0.24, 0.73, 0.21 as the focus moved one texel at a time; correct snapping would keep it constant. Not watched on a real GPU. Fix: snap in light space.
- MEDIUM, computed but not observed: the camera range of 0.4 to 70,000 m (main.js:46) leaves about 0.15 m of depth precision at 1 km and about 1.3 m at 3 km. Streams sit only 0.12-0.22 m above flat ground and the backdrop overlaps the terrain in a 40 m strip, so distant rivers and the map border are likely to flicker. Fix: a larger near plane when flying, or reversed depth.
- LOW: the 'Edge of the map' message appears only if the player touches the border on a frame number divisible by 120 (main.js:164). Because the player is bounced away at once, most contacts show nothing and feel like an invisible wall.
- SCOPE NOTE: many ids describe the same defect and should be fixed once. Groups: ui-1 + perf-deploy-10; ui-12 + gameplay-11 + perf-deploy-9; ui-14 + perf-deploy-1; ui-18 + perf-deploy-4; ui-23 + perf-deploy-15; terrain-light-15 + perf-deploy-8; world-models-4 + perf-deploy-7; world-models-6 + gameplay-2; world-models-8 + gameplay-6; character-1 + gameplay-1; character-16 + gameplay-4; terrain-light-7 + character-17 + character-18 + part of world-models-11; ui-22 + gameplay-12 + gameplay-14; ui-18 + gameplay-13.

# Opportunities


## ui

The UI is a competent default web-app skin over a real place, and it uses almost nothing of the place. The fix is mostly art direction and flow. A handful of input and pause bugs should be fixed first.

METHOD. I read hud.js, globals.css, main.js, input.js, places.js, data.js, audio.js and the screenshots. I measured layout and keyboard behaviour with the real hud.js, input.js and CSS in a WebGL-free page against a mock game. I also did one low-quality load of the live build. Nothing in the repo was changed.

WHAT MAKES IT READ AS GENERATED
1. One centred frosted card: 20px radius, 1px 16%-white border, 80px drop shadow, blur(18px) (globals.css:49-50).
2. Navy ink #0e1a22 plus a single hot-orange accent #ff5a2a (globals.css:1), the stock dark-mode pairing.
3. An 800-weight system sans title at -0.04em tracking (globals.css:17). No typeface is chosen anywhere, so the brand changes per operating system.
4. Tiny tracked uppercase labels: LAUTERBRUNNEN VALLEY, FAST TRAVEL, CONDITIONS, M · MAP, KM/H.
5. Middle dots joining every phrase in hints, stats and toasts.
6. Lede copy with an em dash, "every cliff, building and tree", then five sports in a row (hud.js:32).
7. A pill toast, a segmented dock with keycap chips, and 24px line-icon stick figures.
8. A circular radar minimap, a two-column card grid, native range sliders and a full-width orange button.
9. A key table standing in for onboarding.
10. A map that is a darkened satellite photo with 12px system-ui labels. The game already holds 2m heights, 18 named lifts and 34 named waters, and shows none of those names.

ART DIRECTION: "THE SHEET AND THE SIGNPOST"
Two real Swiss objects, each with one job. The national map sheet is every full screen. The yellow hiking signpost is everything you can press or read at speed. No glass, blur, pills, rounded cards or gradients.

COLOUR
- Paper #FAF8F1 and black #111.
- Contours: brown #B0743C on ground, blue #468CBE on snow.
- Water #267FC7 and forest #C4DBAA.
- Signpost yellow #FFCB05 means "you can go or press here" and nothing else. Black on it is 12.4:1.
- Winter-trail magenta is reserved for you and your route. It is the one hue the map does not use. Winter trail signs in Switzerland really are pink or magenta.

TYPE
- Old Standard TT, roman and italic, for map lettering and the title. Settlements are roman, water is blue italic, summits carry their height.
- Istok Web 400 and 700 for plates, HUD and settings. It was the closest open face to the Frutiger family used on Swiss road signs among eight I set side by side.
- Both licence files are SIL Open Font License. Four Latin woff2 files total about 99 KB, self-hosted.

PROOF OF CONCEPT
I drew a sheet-style map from the repo's own height.bin.gz, cover.png and lines.png in about 30 lines of Python. It has 20m contours that turn blue above the snow line, rock hatching, relief, forest, roads and river. It already looks like a Swiss map and needs no new download.
- (scratch) audit/ui/crop.png
- (scratch) audit/ui/spec.png (type specimens)

SCREENS
- Loading: blank paper with the sheet frame and coordinates in static HTML before any script runs. Contours draw from the valley floor upward as real download progress. Text is the current altitude band, not "Loading the valley…".
- Title: full-bleed sheet at a slight tilt, "Oberland" set like a region name across the terrain, one yellow plate "Start, Allmendhubel 1798 m". Three small plates below: Continue, Map, Settings. No key table.
- Start transition: the paper map on the real terrain mesh melts into snow and rock as the camera drops to the rider.
- HUD: a white plate with black rule, top left (Mürren, 1638 m). Speed as solid numerals on a plate, bottom left, with one sport-specific reading. No permanent dock and no permanent hint. The sport row appears for about 2.5s on change. Prompts are one key and one verb, shown the first few times only, using pad glyphs on a pad.
- Minimap: a square clipping of the same sheet with a north tick and view cone.
- Map: full screen, pan and zoom. Selecting a place opens a signpost with name, true altitude, sport choice and Go. A bare click never teleports.
- Pause: the world stays visible. A signpost stands at the left with arrows for Resume, Map, Conditions, Settings and Photo.
- Results and discoveries: a small stamped plate at the edge, never a toast over the view.
- Settings: a plain ruled paper list like a map legend.

COPY
Short, factual, British English. "Start", "Resume", "Fell at 84 km/h", "Winter sheet, snow above 1560 m".

ORDER
1. Pause, pointer-lock and keyboard fixes.
2. Fonts, tokens and HUD plates.
3. Sheet shader and full map.
4. Title, transition and settings.

### A live Swiss-style map sheet drawn by shader from data already loaded

Impact high, effort M. Replace the darkened satellite thumbnail with a full-screen map: 20 m contours with 100 m index lines, brown on ground and blue on snow, rock hatching, north-west relief, forest tint, rivers, roads, railways and named lifts. Crisp at any zoom, and the snow line moves as you drag it.

- How: One full-screen quad on the existing renderer sampling tHeight, tNormal, tCover and tLines, which terrain.js already uploads. Contours use derivative-based line width. Labels are drawn on a 2D canvas above, after document.fonts.ready. My 30-line Python version from the same files is at (scratch) audit/ui/crop.png and shows the look works. Real swisstopo rock drawing is hand-made, so describe ours as in the manner of, not as the official map.
- Cost and risk: No download. No in-game frame cost if the 3D scene is skipped while the map is open. Main risks are contour noise at low zoom (smooth heights, drop the 20 m lines) and moire in the cliff hatching. lines.png is 2 m per pixel, so close zoom needs the vector lines in features.json, which holds water, rail and lifts but not roads.

### Title sequence where the paper map becomes the valley

Impact high, effort M. The game opens on the sheet lying on the real 3D terrain with 'Oberland' lettered across it. Pressing Start melts ink into snow, rock and forest from the rider outward as the camera drops in. The same effect in reverse can open the map.

- How: Add a uSheet uniform (0 to 1 plus a radius around a point) to TERRAIN_FRAG in terrain.js that mixes the lit result with the sheet colour from the same function as the map. Fade trees, buildings and sky with the same uniform, and drive the camera from a new intro mode in camera.js.
- Cost and risk: Extra shader branches only while uSheet is above 0. Compile it as a separate variant so normal play is unaffected. Needs checking on a real Apple GPU. Offer a cut instead of the move under reduced motion.

### Signpost HUD: plates, not glass

Impact high, effort M. A white place plate with name and altitude, speed on a solid plate, one sport-specific reading, and prompts that appear only when useful. The permanent dock, hint paragraph and circular radar go. The screen is nearly empty while riding.

- How: Rewrite hud.js as small components over a state machine, with about 12 CSS tokens. Plates are flat boxes and a clip-path arrow. Show the sport row for 2.5 s on change. Track prompt views in localStorage. Draw six solid pictograms in the manner of Swiss sport signs. Remove all backdrop-filter, which currently blurs a canvas that changes every frame.
- Cost and risk: Slightly cheaper to render than now. Risk is a flat retro look if the plates are too large or too many, so cap it at three on screen.

### Two self-hosted open typefaces

Impact high, effort S. Old Standard TT for the map and title, Istok Web for plates, HUD and settings.

- How: Copy four Latin woff2 files into the repo with their OFL licence texts and load them with next/font/local. Measured: Old Standard 400 and 400 italic, Istok Web 400 and 700, about 99 KB together. Both licence files state the SIL Open Font License. Comparison sheet: (scratch) audit/ui/spec.png.
- Cost and risk: About 99 KB. Old Standard's hairlines disappear below roughly 16px or over busy terrain, so give map labels a paper-coloured halo and never use it in the riding HUD. Check tabular figures in Istok before using it for the speed.

### Real signposts in the world

Impact high, effort M. Yellow signposts at village squares, lift stations and cliff exits, with correct arrows, names, altitudes and walking times. Walk up and press E to travel or set a destination. The menu language becomes something you find in the valley.

- How: A new instanced mesh module next to buildings.js, plates textured from a canvas atlas using the same Istok font. Bearings come from PLACES. Times come from distance and climb with a walking-time formula. Place them from PLACES and the lift ends in features.json.
- Cost and risk: A few dozen instances and one small atlas, negligible frame cost. Needs hand-checking so posts do not stand inside buildings. Straight-line times should be labelled approximate.

### A map worth exploring: discovery, routes and best runs

Impact high, effort M. The sheet starts with only relief and settlements. Named streams, lifts, falls and summits are lettered in as you reach them. Your last run is drawn in magenta with top speed and drop, and lift lines suggest descents.

- How: features.json already names 18 lifts (Schiltgrat, Kandahar, Muttleren, Riggli, Winteregg, Maulerhubel, Allmendhubel, Lauberhorn and more) and 34 waters. Subscribe to game.events, record a position every second, and store discoveries and bests in localStorage. Summit names need adding, by hand or from swisstopo name data.
- Cost and risk: Small storage. Actual ski-piste lines are not in the current data. OpenStreetMap is the likely source under ODbL with attribution, and I have not checked its coverage here.

### Proper settings and saved state

Impact medium, effort M. Missing today: volume, mouse and stick sensitivity, invert look, camera shake and speed zoom, HUD scale, HUD off, key rebinding, frame-rate display, a finer quality choice and a reset. Position and sport should also be remembered.

- How: One settings object with defaults persisted under the existing oberland.* keys, read by input.js (0.0023 look scale at line 36), camera.js (shake, fovKick), audio.js and post.js. Show it as a ruled legend-style list with real labels and values. Make KEYMAP data so it can be rebound.
- Cost and risk: Low. Live quality switching is the hard part, because trees, shadows and post are built once at boot. Keep the reload for that one if needed, but restore position.

### First two minutes taught in play

Impact medium, effort S. Replace the nine-row key table with prompts tied to moments: hold W to push off, A or D to carve once moving, Space near the first lip, then 'press 4 at the edge' at the Mürren cliff.

- How: A small prompt queue in hud.js listening to game.events and simple conditions (speed, onGround, height above ground from world.agl). Each prompt is one glyph and one verb and retires after success. The full list lives under Settings, Controls.
- Cost and risk: None on performance. Needs playtesting on timing, which I could not do at software-render speed.

### Photo mode that ends in a postcard

Impact medium, effort M. P currently only hides the HUD. Make it freeze the world, free the camera, set the hour and focal length, and export a picture with a thin paper border, place name, altitude and coordinates in map lettering.

- How: Add a free camera mode, set paused, render once at higher resolution and call toBlob in the same frame, as the test tool already does, then composite the border on a 2D canvas. Coordinates come from e0 and n0 in meta.json.
- Cost and risk: One slow frame per capture. High resolution may exceed memory on small GPUs, so cap it. Include the swisstopo and OpenStreetMap credit line in the border.

### A loading screen that is part of the piece

Impact medium, effort S. Paper, frame, coordinates and title appear instantly from static HTML. Contours fill upward as data arrives, then the finished sheet becomes the title screen with no cut.

- How: Move the shell into app/page.tsx so it exports as HTML. Use a small baked SVG of 100 m contours revealed by a clip tied to setProgress. Add the 2.9 MB character model to the progress weights, since loadCharacter reports nothing today, and add a retry button on failure.
- Cost and risk: Roughly 20 to 60 KB of SVG by estimate. Terrain building blocks the main thread after download, so the last step must be a held state, not an animation.


## terrain-light

The biggest visual fault is not the textures, it is the light balance. I measured the terrain's own light terms at the Allmendhubel spawn at 10:30. Sky ambient was about 6 times stronger than direct sun on the same pixels (3.17 against 0.51). On a clear alpine day the sun should win by roughly 5 to 1. That one inversion explains the flat, washed-out, teal image, the near-invisible shadows and the blown-out snow. I changed three lighting constants at runtime (environment 2.1 to 0.30, hemisphere fill to 0, sun 5.2 to 13). The same frames then showed warm limestone, crisp shadows and modelled ridges at no GPU cost. Before/after frames: (scratch) audit/terrain/s5.png.

Causes of the faults you listed:
- **Striped rock:** near-binary horizontal bands 0.3 to 7 m high (`strata`, `ledge`), crossed by 2.2 m vertical streaks (`streak`). This is literally a warp and weft, so walls look like linen.
- **Stretched cliffs:** the photo, normals, masks, sun shadow and height are all sampled from straight above. On faces steeper than 60 degrees, one 2 m texel covers a median 5.2 m of wall, and 19.6 m at the 95th percentile.
- **Green smeared mountains:** a 64 m mesh, blurred again in the bake, with colour only at its vertices. The Jungfrau, Eiger and Mönch summits all sit on that mesh, not on the detailed terrain.
- **Fog at close range:** not the haze pass, which is almost nil. It comes from the light balance, oversized snow puffs and waterfall mist sprites.
- **Blue-black patches:** shadows in the aerial photo, brightened in the bake without colour correction and then saturated again in the shader.
- **Start screen:** it is not black. The live scene renders behind it. The black screenshot contains pure zeros, and I could not reproduce it in two tries. However, the default spawn sits among conifers and the camera has no tree collision, so the backdrop can be the dark inside of a tree.

Suggested order of work:
1. Rebalance the light.
2. Fix the photo shadows.
3. Replace the ground shadow map with one that knows height.
4. Rebuild the rock with side-projected materials and ledged geometry.
5. Bake proper hero peaks.
6. Add a real sky and twilight.

The current terrain shader makes about 62 texture reads per pixel before lighting. A rewrite can look much better and probably run faster. No real GPU timing was possible here. The repo was not modified.

### Physically balanced light and a film-like grade

Impact high, effort S. Bright warm sun, deep blue shade, snow with visible form, warm limestone. The largest visible change for the least work.

- How: Apply T1. Then use an exposure in post.js that adapts gently to scene brightness, a softer highlight curve such as AgX (available in the postprocessing library) in place of ACES, and a small procedural colour grade per time of day. Add warm bounce light from sunlit ground using the existing sky-visibility channel. The runtime test in s5.png shows the direction. Its highlights are too hot because my preview used an approximate tone curve.
- Cost and risk: No frame cost for the balance, well under 0.5 ms estimated for exposure and grade. No download. Risk: every material tuned to the old light (trees, buildings, rider, water) needs a second pass.

### Cliffs that look and feel like the Lauterbrunnen walls

Impact high, effort L. Real ledges, overhanging shadow lines, water stains, snow sitting on shelves, and rock detail that holds up at 2 m.

- How: Two parts. Material: side-projected rock albedo, normal and height at about 3 m and 40 m scales, generated into render targets at load, or CC0 textures (ambientCG, Poly Haven) in compressed form. Geometry: in the existing terrain vertex shader, offset steep vertices horizontally by an irregular bed function of height, plus denser vertical sampling for wall chunks near the player. Physics keeps the plain heightfield, so cap the offset at about 1 m. For the hero walls (Staubbach, Mürrenfluh), bake dedicated meshes from swisstopo's 0.5 m terrain data.
- Cost and risk: Probably cheaper than the current 56 noise reads if branched on steepness. Textures 0 MB if generated, or about 3-6 MB if downloaded. Hero meshes 2-5 MB. Risk: visible gaps between offset walls and collision, waterfall ribbons and trees must follow the offset.

### Give the Jungfrau, Eiger and Mönch the detail they deserve

Impact high, effort M. A skyline that stops people: sharp ridges, glaciers and real faces instead of blurred green and white shapes.

- How: Extend tools/bake_world.py with an 8 m ring at 2048x2048 (16.4 km) from swissALTI3D and a 32 m outer ring to about 35 km from the terrain tiles. Render both as chunked levels in the same terrain shader. Add a low-resolution colour map from SWISSIMAGE (free with attribution), and glacier ice from the photo. Remove the blur, and blend borders to fix T10.
- Cost and risk: About 4-7 MB extra download, partly offset by dropping the old far file. Fewer triangles than today if chunked, since the current backdrop is a constant 522,000. Risk: the source data must be downloaded again and this session's network restrictions may block it. The full 0.5-2 m data for that area is too large to ship.

### Real atmosphere: aerial depth, blue hour, alpenglow, stars and moon

Impact high, effort M. Layered blue distance between ridges, peaks glowing pink after the valley falls dark, a proper night, and slowly moving time.

- How: Replace the constant-colour haze (post.js) and three's Sky with a lookup-table atmosphere shared by sky, haze and ambient light. Option A: write a compact Hillaire-style version. Option B: evaluate @takram/three-atmosphere (MIT licence), which is built around the same postprocessing library. Alpenglow comes almost free once the shadow ceiling (T8) is height-aware. Add a procedural star field, a moon light and lit villages.
- Cost and risk: Estimated 0.5-1 ms per frame. Small or no download if tables are generated on load. Risk: library compatibility with three 0.187 is unverified, and night needs village lights to be worth visiting.

### Height-aware shadow map with drifting cloud shadows and sun shafts

Impact high, effort M. Mountain shadows creep up the walls through the day, cloud shadows slide over meadows, and light shafts cut into the valley.

- How: Bake the shadow ceiling (T8) and update it in strips so the sun can move continuously. Multiply sun by a scrolling cloud mask matched to the sky's clouds in lighting.js, so every patched material gets it at once. Add sun shafts by marching 12-16 half-resolution steps through the same map in the haze pass. Add a second near shadow cascade so trees cast beyond the current 90-120 m half-width.
- Cost and risk: Cloud shadow is one extra read. Shafts about 0.5-1 ms and a second cascade 0.5-1.5 ms, both estimates, so limit them to Medium and High. Risk: the sky's cloud function must be shared to keep shadows aligned.

### Snow worth skiing on

Impact high, effort M. Wind ripples, sparkle, soft blue translucency, carved tracks that stay behind you, groomed pistes and powder texture.

- How: Replace the current glint (terrain.js:323), which repeats every 4.8 m and fades out within roughly 15 m, with a stable, view-dependent sparkle. Add ripple normals aligned to a wind direction, soft shading wrap, and a scrolling 1024x1024 trail texture around the player (about 100 m) that ski and board edges draw into and the terrain reads for normal and height. Drive cover from one shared snow map (T14).
- Cost and risk: About 0.3-0.8 ms estimated. No download. Risk: sparkle shimmers without good filtering, and trails deeper than the 2 m mesh need normals, not geometry.

### Close-range ground: grass, flowers, stones, crisp roads

Impact high, effort M. On foot and on the pogo stick, meadows sway, gravel looks like gravel, and roads have edges.

- How: Tiled detail materials with normal maps blended in within about 60 m, tinted by the corrected photo. Instanced grass clumps and stones placed on the GPU in a ring around the player from the cover map. Road surfaces as ribbons built from OpenStreetMap lines, or a distance-field texture in place of lines.png.
- Cost and risk: Grass about 1-2 ms on High, reduced or off on Low; estimates only. Textures 0-5 MB. A distance field or ribbons also free most of the roughly 85 MB of GPU memory lines.png takes when uncompressed. Risk: overdraw on Retina screens and the grass ring's fade edge.

### Weather and valley cloud as part of exploring

Impact medium, effort M. Morning cloud sea below Mürren, snowfall up high, clearing storms, and an option to fly through cloud into sunlight.

- How: Start cheap: a height-limited fog layer added analytically to the haze shader with noise, and camera-following snowfall. Later, on High only, ray-marched low-resolution volumetric clouds with temporal smoothing, or evaluate @takram/three-clouds (MIT).
- Cost and risk: Fog layer about 0.2 ms. Volumetric clouds could take 3-5 ms on a base Apple chip, so they must be optional. Both are estimates. Risk: fog hides hazards at speed, so tie it to chosen conditions.

### Frame budget: hold 60 fps on an Apple laptop

Impact high, effort M. Sharp and smooth by default, without asking the player to choose Low.

- How: Add dynamic resolution driven by measured frame time, instead of the current single 'running slowly' message below 22 fps. Rewrite the terrain shader with branches (T12). Cull the backdrop, shade terrain last, and morph detail levels (T11). Compress the photo and masks to KTX2: by format size, the photo and lines textures alone use about 170 MB of GPU memory with mipmaps. Consider temporal anti-aliasing after that. Relabel Graphics, because 'High - dedicated GPU' misleads Mac owners.
- Cost and risk: Net gain. KTX2 needs a small decoder and may add to or cut the 4.4 MB these two images take today. Suggested target at 60 fps: terrain 4 ms, trees and buildings 4 ms, shadows 2 ms, post 3 ms, leaving about 3 ms spare. Needs testing on the owner's Mac, since this environment has only a software renderer.


## world-models

The world data is much better than what the game draws from it, and most of the "vibe coded" look here comes from throwing that data away.

- **Lifts:** the lift lines already contain the real pylon positions. lifts code ignores them and invents evenly spaced towers, so cables run underground on 15 of 18 lines. On a scripted check, pylons at the real nodes cleared the ground on all 17 lines that have them, with pylons of 7-31 m.
- **Rivers and rail:** surveyed river outlines are loaded, then drawn as flat sheets buried under the terrain. 25 km of railway is downloaded and never used.
- **Trees:** snow is applied in the wrong shader order, so no tree ever turns white. The far model is 15% taller than the near one, so trees change height at the swap. Crowns are about twice as wide as real spruce. Trees are 7 stacked cones.
- **Staubbach:** 178 m of free fall is only about 4 ribbon rows glued to the rock. The mist is coded to vanish within 15 m and is only at full strength past 90 m.
- **Village buildings:** they are real shapes with paper-thin roofs and painted-on windows. There is nothing between them, and about a quarter of the collision boxes are turned more than 10 degrees from the walls.

**Suggested order**
1. One day of fixes that all show: tree snow, LOD height, crown width, real pylons, twin tracks, unburied rivers, mist, and roof stripes.
2. New forest: textured spruce near, baked impostors far. This cuts tree draws from about 150-320 to about 12-20.
3. Waterfalls as falling veils and particles.
4. Village dressing: roof thickness, balconies, chimneys, lamps, fences.
5. Rideable lifts, then trains.

**Evidence**
- Figures come from Node scripts run on public/data, plus one low-quality browser render. The scripts, renders and crops are in (scratch) audit/world/.
- The repo is unchanged.
- Triangle, draw and size figures for proposed work are estimates.

### A real forest: textured spruce near, baked impostors far

Impact high, effort L. Four distances of tree. L0 within 45 m: 2-3k triangles with drooping needle-card branches, bark and snow load. L1 to 180 m: about 350 triangles. L2 beyond: impostor cards baked at startup. Then the existing forest tint. Species by altitude: beech and maple low, spruce in the middle, larch and pine near the tree line. The data has only conifer and broadleaf, and no broadleaf above 1,400 m.

- How: Generate 3-4 species x 4 variants procedurally at load (in-house, or ez-tree, which npm lists as MIT, v1.1.0). Draw the needle texture on a canvas. Render each variant from 8-16 angles into a 2048 px albedo and normal atlas. Keep the 444,075 records in a small integer data texture (about 3.5 MB on the GPU) and place trees in the vertex shader from the existing height texture, so the per-instance matrices go. One instanced draw per species and LOD. Dithered crossfade. Snow follows the snow-line setting. Budget from a peak density of 354 trees/ha: up to about 225 L0 trees (0.55M triangles), about 3.4k L1 all round (1.2M, roughly half in view), up to 160k L2 at 2-4 triangles.
- Cost and risk: Draws fall from my computed 150-320 on Medium and High to about 12-20. Triangles stay under about 2M against up to 3.8M now. Download close to zero. Main risk is alpha-test overdraw at Retina resolution on Apple GPUs; limit card area, use alpha-to-coverage or discard, and test on the Mac early.

### Waterfalls that actually fall

Impact high, effort M. Staubbach leaves the lip, breaks into falling curtains, drifts in the wind, thins to mist and soaks the wall and meadow. Rainbow at the right sun angle, roar that grows as you approach, wet lens when you walk through.

- How: In water.js, find lip and base for the 129 falls over 25 m. Free-fall path from 2-3 m/s: 178 m takes about 6 s and lands 12-18 m out from the wall. Build 3-5 crossing veil strips per major fall, about 60 rows each, with downward-accelerating noise and ragged alpha. For the nearest 2-3 falls add 6-10k stretched GPU droplets, and about 200 soft sprites at the base. Darken rock and lower roughness with a wet mask in the terrain shader. Small falls keep the ribbon, resampled by 3D length.
- Cost and risk: About 3-4 draws and under 60k triangles. No download. Fill rate is the risk when standing in the spray, so cap sprite size and count by quality level.

### Rideable lifts with real pylons, stations and cabins

Impact high, effort M. Board a cable car at Stechelberg, look out as the valley drops away, and step off at Mürren or Birg. Chairlifts take you back up after a run. This gives the map a reason to be explored without fast travel.

- How: Pylon solver from L1. Instanced lattice towers, saddles, two-track ropes, and docks attached to nearby building footprints. A modelled cabin with see-through glazing, lights and swing. 'ride' becomes a module in game/sports/ that pins the player to a cabin and frees the camera. Lit cabins at dusk. Grab-to-hang and jumping from the cabin with the wingsuit follow easily.
- Cost and risk: About 10-15 draws and under 150k triangles in total. No download. Real rides last minutes, so allow a speed-up. Lift names are in the data; avoid operator logos and liveries.

### Trains on the railway that is already in the download

Impact high, effort L. The valley railway to Grütschalp and Mürren, and the rack railway from Lauterbrunnen to Wengen and Wengernalp, with rails, sleepers, short bridges, lights and a horn. Ride, race or board-slide them.

- How: features.rail holds 87 segments, 25.1 km, unused by any game code. I joined them into chains: 2.48 km on the Mürren shelf, 2.79 km above Wengen and 3.20 km from Wengen down to the valley. Smooth the height profile to a maximum grade, because draping is wrong at tunnels and gorges: 73 of 444 samples on the Wengen descent exceed 30%. Extrude rails by chunk and add embankments or simple viaducts where the profile leaves the ground.
- Cost and risk: About 6-10 draws. Main risk is awkward ground at tunnels and viaducts, which needs manual overrides. The 1.25 km Grütschalp line in the rail data duplicates the cable car (118 of 126 samples too steep), so exclude it.

### Chalets with depth instead of painted boxes

Impact high, effort L. Thick eaves with rafters and a snow slab on top, icicles, balconies with railings and geraniums, chimneys with smoke, stone bases, varied window shapes, warm interior glow, and hotel facades in the villages.

- How: Extrude roof boundary edges in the bake for a 25-30 cm fascia. Find gable and balcony walls from the 56,966 wall triangles. Instance balconies, shutters, window frames, chimneys and doors by tile within about 350 m. Use parallax interiors in the window shader for lit rooms. Improve timber and plaster with small tiling normal maps generated on a canvas.
- Cost and risk: I estimate 60-100k extra roof triangles and up to about 300k instanced triangles near a village, in about 10-15 draws, with tile culling paying for much of it. Buildings download would grow about 30%, offset by quantising positions to 16 bit. Wengen is the worst case: 691 buildings within 400 m, against 435 in Mürren and 323 in Lauterbrunnen.

### Fill the space between buildings

Impact high, effort M. Paths with kerbs, wooden fences, street lamps that light at dusk, benches, yellow hiking signs, fountains, wood stacks, hay barns, flags, parked cars in Lauterbrunnen only (Mürren is car-free), snow piles and ski racks, and station platforms.

- How: Re-run the Overture bake to keep road centrelines as vectors, since the shipped data only has them as lines.png. Scatter props along edges by rule and road class, with a hand-placed layer for the 5 villages. Build about 25 low-poly props procedurally and draw them as tiled InstancedMeshes out to 250 m. Lamps are emissive heads plus a light-pool decal, with 4-6 real point lights near the player.
- Cost and risk: About 25-30 draws, 200-400k triangles, and about 100-200 KB more vector data. Risk is a random look, so spend time composing the village squares by hand.

### Rivers with surveyed banks

Impact medium, effort M. The Weisse Lütschine as a milky glacial river with moving rapids, foam round boulders, gravel banks and bridges at road crossings.

- How: Use the 11 river polygons already in features.json with a smoothed downhill profile. Store flow direction and speed per vertex and scroll two noise layers along it. Fake depth from distance to bank, use sky reflection from the environment map, and instance boulders and gravel. Bridges go where road or rail lines cross.
- Cost and risk: 2-3 draws, about 60k triangles, no download. Avoid true planar reflections: they would redraw the scene.

### One day of high-return repairs

Impact high, effort S. T1 snow on trees, T3 matched tree heights, narrower crowns, L1 real pylons, L2 twin tracks, W2 mist, W3 river sheets, B3 roof stripes, and trees off rails and roads.

- How: Small local edits in trees.js, water.js, buildings.js and one new hook in lighting.js, with before and after shots from the same poses.
- Cost and risk: Neutral or slightly better frame rate and no download. Low risk. The narrower crowns will thin the forest, so darken the floor or raise near-density slightly.


## character

The orange mannequin can be replaced quickly, and I prototyped the replacement. Microsoft Rocketbox (MIT, 115 rigged clothed humans, over 400 mocap clips, plus farm animals) downloads from GitHub in this environment. I loaded Fire_Male_01 (8,551 triangles against Xbot's 49,112), renamed its bones to the Mixamo names, repainted its texture atlas as a ski jacket, trousers, gloves and boots, and ran it through the existing Character class and POSES. It worked without changing game code. Side-by-side render: (scratch) audit/character/proto.png. The repainted 1024 body colour, body normal and 512 head textures total about 270 KB; Xbot.glb is 2.93 MB and carries idle, walk, run and four unused clips.

A new body alone will not fix it, because the pose solver and gear attachment have measurable errors:
- Boots stand on their heels with the toes 9 cm in the air.
- Ski poles never reach the snow.
- Skis sit at the waist during crashes.
- The snowboard travels 14 degrees off its heading.
- Flips pivot around the feet.
- Landing pops the hands 0.94 m in one frame.
- An angle-wrap bug whips the camera through a full turn, and lands skiers 122 degrees sideways after two left spins.

Suggested order:
1. Fix the wrap bug, the foot, ski and pole contact, and the camera lag.
2. Swap the body and repaint the kit.
3. Rewrite the pose layer with IK, pelvis and shoulder twist, and springs.
4. Add gear, cloth, snow tracks and spray.
5. Add cinematic cameras.

I measured with Node scripts against the real modules and one isolated software-rendered scene. Nothing in the repo was changed.

### Replace the mannequin with a clothed Rocketbox human repainted as an alpine rider (prototyped)

Impact high, effort M. A believable person in a ski jacket, trousers, gloves and boots, with a face, in the current game. Best base found: Fire_Male_01 from Microsoft Rocketbox, whose turnout gear has the bulky silhouette and folds of a ski suit. It has 8,551 triangles, an 81-bone skeleton and 2048 colour, normal and specular maps. Fire_Female_01 (11,988 triangles) offers a female base but has breathing apparatus to strip. Military_Male_05 suits a lighter hiking look.

- How: Add an offline tool (tools/bake_rider.mjs). FBXLoader runs in Node, so it can rename Bip01 bones to the Mixamo names character.js expects, add a HeadTop_End bone, drop face bones and the helmet submesh, paint the atlas, and write GLB with meshopt. The atlas layout is clean (legs at the top corners, torso in the centre, sleeves at the bottom corners), so panels, zips, seams, logos and dirt can be painted by script over the original normal map. In game: pass the new scene to Character. The one structural change was treating Bip01 as a non-bone parent for the hips; material slots also become a body and head array through patchLit. The recipe and render are in (scratch) audit/character/ (proto.html, proto.png). Paint over all original names and badges and ship the MIT notice.
- Cost and risk: Fewer triangles than now (8.5k against 49k) and one or two extra draw calls. Textures about 270 KB at 1024/512; I estimate under 1 MB in total with geometry and clips, against 2.93 MB today. The source faces are 2010s quality, so goggles, helmet and a neck tube should cover most of the face. Shoulder and hip skinning under extreme poses such as wingsuit and tuck still needs checking.

### Alternative body: MakeHuman data on the Mixamo rig (CC0)

Impact medium, effort L. A fully parametric rider (body shape, skin, hair, face) with no attribution duty, for character customisation or if the Rocketbox look is rejected.

- How: The mpfb2 GitHub repo holds the CC0 base mesh and has rig.mixamo.json and weights.mixamo.json, so bone names already match. The npm package ara3d-data (CC0, 102 MB unpacked, used only at build time) carries fitted clothes, shoes, hair and skins, and its male_worksuit01 is the nearest garment. The ski jacket itself would be a procedural shell: duplicate torso and arm faces, push them 2 to 4 cm along normals, and add collar, cuffs, hood and quilted normal detail.
- Cost and risk: None of the included outfits is winter sportswear, so garments must be made. The pack format needs decoding. More work than the Rocketbox route for a similar result at chase distance. The low-poly Quaternius adventurer (CC0, in @netforge/asset-library-files) is also reachable, but its cartoon style would clash with survey-data terrain.

### Distinct kit for each sport, with colourways

Impact high, effort M. Ski (shell jacket, race helmet, goggles, boots), snowboard (baggier, darker, beanie or helmet), wingsuit (full suit with ribbed cells and full-face helmet), fly (something with its own identity rather than a red cape on a suit), walking (daypack, no helmet, boots) and pogo (deliberately silly). Optional colour choice in the menu.

- How: One mesh, several painted atlases or a small ID mask with colour uniforms added through patchLit's fragmentColor hook, so a colourway costs no download. Accessories are procedural meshes parented to bones: fitted helmet lathe, goggles with a curved lens reflecting the scene's sky environment, strap, backpack and boot shells.
- Cost and risk: About 5 to 15 extra draw calls if not merged; merge static parts per bone. Under 200 KB of masks. Switching sport needs a short transition to hide the change of clothes.

### Rewrite the pose layer: IK, twist, balance and springs

Impact high, effort L. Motion that reacts: legs absorb bumps independently, the outside leg extends in a carve, shoulders face down the fall line, arms counterbalance, the head looks into the turn, grabs happen in the air, and the body compresses on landing.

- How: Keep POSES as a base layer. Give each key a direction and a twist (the current setFromUnitVectors solve has no twist control, so pelvis and shoulders can never counter-rotate). Add analytic two-bone IK for legs to bindings and hands to props. Add 4 or 5 damped springs (pelvis height, lean, spine pitch, arm lag) driven by acceleration from player.vel. Drive separate left and right leg length from terrain height under each ski. Add poses for hockey stop, skate step, pole plant, ollie wind-up, tail and mute grabs, canopy flare and get-up. All of it reads player.vis, so sports modules barely change.
- Cost and risk: Tiny CPU cost (tens of bones). The risk is taste and tuning, so build a pose viewer page like proto.html to iterate without the 25 MB valley. This is the change that most separates a game from a demo.

### Mocap locomotion and life from the Rocketbox clip library

Impact high, effort M. Walk start and stop, neutral and fast runs, turns in place, look-around, stretch, shiver-like and waiting idles, cheer after a big trick, and a wave.

- How: The repo has over 400 MIT clips on the same skeleton as the new rider, so no retargeting is needed. At build time, keep about 25 body bones as rotations at 30 Hz, quantise and pack. I loaded m_run_neutral_01 (0.73 s) with FBXLoader. Drive walk and run from one distance-based phase. Trigger idles after a few seconds still, and cheer from the existing 'trick' event.
- Cost and risk: Raw FBX files are 0.9 to 4.4 MB, but stripped clips should be tens of KB each. There are no ski, board or flight clips, so sports stay procedural.

### Better skis, board, poles, wingsuit and canopy

Impact high, effort M. Skis with sidecut, camber, bindings, bases and a topsheet graphic, flexing under load. A board with an actual graphic and bindings. A wingsuit with thickness, cell ribs, inflation and flutter. A canopy with 7 to 9 cells, brake lines, risers and a pilot chute.

- How: All procedural. Skis: a lofted strip about 24 segments long with a flex uniform bending tip and tail in the vertex shader. Wingsuit: replace the 13-vertex membrane at character.js:118 with a skinned grid of about 300 vertices between arm, torso and leg, inflated along normals by airspeed, with noise flutter in the vertex shader and rib normals. Canopy: ram-air profile per cell with an inflate parameter. Graphics drawn on canvas textures at load.
- Cost and risk: A few thousand triangles and no download. Wingsuit armpit and crotch seams need care at all arm spreads.

### Snow contact: carved tracks, ribbon spray and a contact shadow

Impact high, effort M. Persistent ski and board tracks behind the rider, a rooster tail from the loaded edge, a powder burst on landing, snow sticking to boots, and a grounded shadow.

- How: Tracks: a ring-buffer ribbon mesh of about 2,000 segments per ski draped on terrain.height, with a groove normal and alpha fade, broken when airborne. Spray: emit along the edge line with direction from slip and lean, with lighting and near fade as in CHR-18. Shadow: on Medium the shadow map covers 180 m at 2048, about 9 cm per texel, so limbs are one or two texels. Add a second small directional shadow or a capsule-based analytic contact shadow for the rider only.
- Cost and risk: Tracks are one or two draw calls. An extra 512 or 1024 rider-only shadow pass draws about 15 meshes. Tracks must follow the LOD terrain surface or they will z-fight, so use a polygon offset and coordinate with the terrain work.

### A camera with intent for each sport

Impact high, effort M. Ski: low and close, swinging outside the turn and looking ahead down the slope. Wingsuit: banks with the rider and drops closer near rock. Jumps: slight pull-back, then a dip on landing. Fly: longer lens at speed. Crash: detach and hold. Canopy: framed with the canopy. Also a first-person helmet view and an idle orbit with proper composition.

- How: Turn ChaseCamera into spring state (position in the rider's moving frame, look-ahead, roll, FOV) fed by per-sport profiles already carried in sport.camera. Add roll after lookAt (none exists now), rotational noise shake with a trauma value instead of the per-frame random offset at camera.js:43, and an auto-follow that eases in instead of starting at full rate 1.4 s after the last mouse movement (camera.js:18). Add shake and motion sliders and respect prefers-reduced-motion.
- Cost and risk: No GPU cost. Roll and shake can cause nausea, so cap them and make them optional.

### Real photo mode and trick replay

Impact medium, effort M. P currently only hides the HUD (hud.js:93). Make it freeze time, with a free camera, focal length, roll, depth of field, time-of-day scrub and PNG save. Add an automatic short replay from cinematic angles after a big trick or cliff launch.

- How: Record position, quaternion and vis at 30 Hz in a 20 s ring buffer; Character already renders from plain state. Replay with 3 or 4 placed cameras found by terrain visibility tests. Use DepthOfFieldEffect from the installed postprocessing package in photo mode only. For PNG, render once and call toBlob in the same frame.
- Cost and risk: Under 1 MB of memory. Particles and gear state must be reproducible from the recording, so spray needs re-emitting from recorded carve values.

### Ragdoll-lite wipeouts

Impact high, effort M. Crashes that slide and tumble down the actual slope, skis releasing, snow exploding, then a get-up. One system for ski, board, wingsuit and pogo.

- How: About 12 Verlet particles for joints with distance constraints against terrain.height and building boxes. The direction solver at character.js:171-180 already takes joint directions, so ragdoll output feeds straight in. Start from current velocity, and blend back over 0.4 s into a get-up pose.
- Cost and risk: Negligible CPU. Needs joint cone limits to avoid ugly folds. The player position must follow the pelvis, so it touches the sports state machine.

### Villagers, other skiers and animals from the same source

Impact high, effort L. People in the villages, skiers on the pistes, and cows and goats on the alp, which would do a lot for liveliness.

- How: Rocketbox includes casual adults, plus Cow_Brown, Cow_Black, Goat_White, Goat_Brown, Deer_Roe, Dog_Beagle, Horse and Sparrow, all MIT and downloadable the same way. Bake crowd animation into a vertex-animation texture and instance it, with low-poly versions at distance. Fix Character first: its constructor adopts gltf.scene directly (character.js:70), so the extra Character instances README describes need SkeletonUtils.clone.
- Cost and risk: Roughly 0.3 to 0.6 MB per distinct person at 512 textures (estimate). Cap at 30 to 60 visible. I listed the animal files but did not check whether they contain animation clips.


## physics

The sports are numerically stable but lack the two things that make snow sports feel good: carving that keeps speed, and leaving the ground.

- Linked turns of +/-30 degrees on a 25 degree slope average 39 km/h, against 128 km/h going straight. Turning is effectively a brake.
- The rider stays glued to rollers that would need up to 12.5 g to hold. The default ski start gives 0.0 s of air in 40 s and, with no input, ends in a Muerren house after 12.4 s.
- Holding W (push) or S (brake) off a normal jump auto-flips you into a wipeout.
- Collisions have no consequences outside skis touching the ground. Trees have none at all. A walker can run up the 700 m valley wall.
- The gamepad can neither start nor resume the game, and Cmd shortcuts are hijacked on the owner's Mac.

What works: I found no tunnelling through walls or terrain at up to 828 km/h. The wingsuit glides at 2.99:1, close to a real suit. Terminal speeds are plausible.

How I measured: I ran the real sport modules in plain Node against the real height and building data, plus one browser run for input. Scripts are in (scratch) audit/physics/. A quick scratch prototype of two small changes to slide.js raised +/-30 degree linked turns from 39 to 108 km/h, and rollers launched almost identically at every timestep. It still chatters on real terrain, so take-off also needs a smoothed physics surface.

Suggested order:
1. Snow contact model, carving and trick controls.
2. A shared collision layer covering trees, walls and crashes.
3. Input and gamepad.
4. Wingsuit proximity, stall feedback and landings.
5. Rails, kickers and set runs.

The repo is unchanged.


## gameplay

AFTER FIVE MINUTES THERE IS NOTHING LEFT TO DO. The game has six movement toys and 14 teleport buttons. It has no goal, record, discovery, person, animal, train or persistence beyond four settings. The event bus (game/main.js:27-31) carries 9 event types, and every subscriber only makes a toast, a sound or a camera shake. 86% of the map has no place name attached.

THE VALLEY ITSELF IS EXCELLENT RAW MATERIAL. I ran the real sport modules in Node against the real terrain:
- 62 distinct BASE-exit clusters with a drop of more than 150 m within 70 m horizontally. Only three have a spawn point.
- 24 measured waterfalls already sit in memory as game.water.falls, with position, drop and mostly names.
- 13 summits, 13 chairlifts, 5 cable cars.
- Rail data that stitches into continuous routes: Grütschalp-Mürren 4.2 km, Lauterbrunnen-Wengen 3.8 km, Wengen to the Scheidegg map edge 6.0 km, and the Allmendhubel funicular.
- A least-cost router built in scratch generated four ski lines that a simple autopilot completed in 130 to 215 s.
- The best of 260 random wingsuit flights per exit spent only 6 to 9 s of a 12 to 39 s flight within 25 m of rock. That leaves plenty of headroom for a proximity score.

TWO BUGS BLOCK THIS PLAN AND COME FIRST:
1. A negative-modulo error in lerpAngle makes heading spin at about 31 rad/s once you have turned left roughly 1.5 net turns. It wrecks wingsuit spirals, running in circles and the follow camera.
2. All five cable cars run through solid rock for 7 to 33% of their route, up to 51 m deep, so they cannot be ridden as they stand.

CORRECTION TO THE BRIEF: features.json does NOT contain roads. Its keys are obbs, water, rail and aerial. Roads survive only as painted pixels in lines.png, because bake_world.py:134-138 drops them. Rail entries also lose their class.

ARCHITECTURE FOR EVERYTHING BELOW:
- Add a small systems list in main.js. Each system has fixed(dt, player, world), called inside the physics sub-step AND inside game.sim, plus frame(dt).
- Give the world one clock that stops on pause. Lifts currently use render time, which keeps running.
- Enrich every emitted event centrally with { sport, pos, time }.
- Keep one versioned localStorage save, 'oberland.save.v1'.

ORDER BY DELIGHT PER UNIT OF EFFORT (the opportunities array uses this order):
1. Wingsuit proximity
2. Discovery journal and save
3. First five minutes
4. Soundscape
5. Timed lines with ghosts
6. The Descent (linking sports)
7. Rideable lifts
8. Trains
9. Birds, cows and paragliders
10. Clock and weather
11. People
12. Paraglider with thermals
13. Share-a-ghost links

Items 1 to 6 turn it into a game. Items 7 to 11 make the valley feel alive. The whole set needs almost no extra download.

### 1. Wingsuit proximity: fly close, build a multiplier, bank it by landing

Impact high, effort S. The closer you fly to rock, trees and roofs, the faster a line score builds, with rushing wind and a tightening view. Score is only banked by opening the canopy and landing safely; hitting the wall loses it. The flight ends with a summary: drop, distance, closest pass and longest time under 10 m.

- How: New game/proximity.js as a fixed-step system. Cast about 10 short analytic rays per step with terrain.height (below, to the sides, ahead), plus the buildings grid and the tree chunk nearest the player. Emit 'near' { dist, side } and 'flight' { summary } on the bus. Subscribers: a HUD arc, camera field of view, and an audio whoosh panned to the near side. Uses the existing 'exit', 'chute', 'land' and 'crash' events. Needs PLAY-1 and PLAY-4 fixed first. Random steering already found 6 to 9 s within 25 m and up to 4 s within 12 m per flight, so skilled play has room to improve.
- Cost and risk: A handful of height lookups per step, no download. Risk is tuning: thresholds need play-testing at real frame rate, and the current glide of about 3.2:1 may need a small change to let players hug a wall for longer.

### 2. Discovery journal: stamps for the real valley, saved locally

Impact high, effort M. About 80 to 100 things to find: waterfalls with their measured drop, summits, cliff exits, churches, lift and railway stations, hamlets, and hidden viewpoints. Arriving on foot, on snow or by canopy stamps the page with a name, altitude and one true sentence. Undiscovered places appear on the map only as faint contour marks. Fast travel unlocks as you find places. Fly mode can scout but not stamp, so it does not trivialise exploring.

- How: New game/journal.js. Generate most entries at load from data already in memory: game.water.falls (24, with name and drop), aerial end points, and summit and cliff-exit scans (13 summits and 62 exit clusters found). Four church-type buildings are flagged in buildings.bin.gz (kind bit 4). Write the names and sentences by hand in places.js. A 128 m grid check 6 times a second replaces nearestPlace and emits 'discover'. Save to localStorage 'oberland.save.v1' with export and import as text.
- Cost and risk: No frame cost and about 10 KB. Risk is content quality: facts must be checked, not invented. Browsers can clear local storage, hence the export. Keep a setting that unlocks all travel for people who just want to roam.

### 3. A first five minutes worth showing someone

Impact high, effort M. No wall of controls. You open on a moving dawn shot of the valley, press one key, and you are already skiing an open line with light poles showing the way. Prompts appear only when needed. The run ends at the Mürren cliff, the game says 'jump', and you fly the wall and land by a waterfall with your first three stamps.

- How: New game/intro.js: a small state machine driven by bus events ('jump', 'land', 'exit', 'chute', 'discover'), one HUD prompt at a time, using ChaseCamera with scripted targets for the opening shot. It reuses the line gates (item 5) and journal (item 2). Skippable, and stored as done in the save.
- Cost and risk: No download. The line must be checked with an autopilot test: the current default run crashes 5 times in 48 s.

### 4. A soundscape made of the valley

Impact high, effort M. Waterfalls that roar as you approach, wind that changes with exposure, cowbells from the pastures, church bells on the hour, a train horn echoing off the wall, choughs calling at the cliff edge, footsteps that differ on snow, grass and timber, ski edges on ice, canopy flutter, and near-silence high up. Sparse music only at big moments.

- How: Extend game/audio.js (56 lines) with buses (world, body, interface, music), a pool of about 12 PannerNodes assigned to the nearest emitters, and a generated impulse for cliff echo. Waterfalls: filtered noise at game.water.falls. Bells: summed inharmonic partials with decay. Body sounds subscribe to 'land', 'crash', 'bounce', 'chute' and 'near'. Everything can be synthesised. A few recordings, if wanted, should be CC0 only, with a credits file.
- Cost and risk: Download 0 if synthesised, about 1 MB if samples are added. Small audio-thread cost with a capped pool. Synthesised animals can sound cheap: ship bells, water and wind first and judge them by ear.

### 5. Lines: timed descents with gates, medals and a ghost of your best run

Impact high, effort M. Eight to twelve real routes: a Lauberhorn-side descent into Innerwengen, Birg to Mürren, Schiltgrat to Gimmelwald, wall flights, a pogo sprint through Lauterbrunnen. Gates are real-looking poles, flags or lanterns in the world, not floating neon rings. You race your own translucent ghost, then retry instantly.

- How: Data file game/lines.json: gate points, sport, medal times. Author them with a tool that runs a least-cost path over the height grid, penalising trees, buildings, climbs and cliffs. My scratch version produced: Lauberhorn shoulder to Innerwengen 2.55 km / 1,105 m drop / 142 s autopilot; Birg to Mürren 2.82 km / 923 m / 132 s; Schiltgrat to Gimmelwald 1.96 km / 470 m / 130 s. game/lines.js tests gate-plane crossings per sub-step and emits 'line:start', 'gate' and 'line:finish'. The ghost records position, quaternion, pose and sport at 10 Hz (about 30 KB per run) and plays into a second Character. The same autopilot becomes a regression test through game.sim.
- Cost and risk: One extra skinned character while racing. Raw paths include near-cliff grid steps (up to grade 2.8 on the Lauberhorn line, 4.3 on another) and the forested Birg to Lauterbrunnen line did not finish in 500 s, so each line needs hand-editing. Physics changes invalidate old times: version the save. Use place names, not race brand names.

### 6. The Descent: link sports without stopping

Impact high, effort S. The idea no other game has: start at 2,600 m and reach the valley floor in one unbroken chain, such as ski, launch off the cliff, fly the wall, open the canopy, land and pogo to the church. Each clean change of sport adds to the chain; crashing or standing still breaks it. One headline number, plus a map trace of the route you took.

- How: game/chain.js listens to 'sport', 'trick', 'near', 'chute', 'land' and 'crash'. setSport already preserves position and velocity, and the wingsuit enters 'fly' in mid-air, so the mechanic half exists. Add a brief gear-change pose and allow the change only when airborne or slow. Record the track at 2 Hz and draw it on the map.
- Cost and risk: No frame or download cost. Needs PLAY-1, 4 and 8 fixed, and Fly must end the chain. Balance needs real play.

### 7. Ride the cable cars and chairlifts

Impact high, effort M. Walk to a station, press E, and ride: look around freely, hear the cabin hum and the bump over each pylon, then ski off at the top, or leap from the cabin in a wingsuit. Lifts become the natural way back up and make fast travel feel optional.

- How: Fix PLAY-2 first. Split Lifts into game/transport.js: path as arc-length samples, cars with dwell times, one paused-aware clock. Add a 'ride' state outside the sport registry: main.js skips sport.update and sets the player from the car. The 'action' input (E, gamepad X) exists and is only used for the parachute. Emit 'board' and 'alight'. Merge cabin geometry, and use one InstancedMesh for about 820 chairs. Hold a key to speed time up, because rides are long.
- Cost and risk: About 4 extra draw calls. One-way times at 7 m/s are 171 to 405 s, so skip-ahead is essential. Invent the liveries; do not copy operators' logos.

### 8. Mountain trains you can see, hear, board and race

Impact high, effort M. Yellow-and-green style cog trains climbing to Wengen and on towards Kleine Scheidegg, a small train along the Mürren ledge, and the Allmendhubel funicular. Hop on, ride on the roof, or race one downhill on skis. At dusk the lit windows crossing the cliff are the picture people will remember.

- How: Stitch the 87 rail pieces at load with a vertex graph (tested: 8 components, and shortest paths found for all the routes). Routes: Grütschalp-Mürren 4.21 km, Lauterbrunnen-Wengen 3.77 km, Wengen to the map edge 6.03 km, valley line 1.59 km, funicular 0.48 km. Smooth the height profile and add embankments or short tunnels, because sampled terrain grades spike to 62 to 99% where the track crosses banks or tunnels. Exclude the straight 1.2 km entry up the cliff. Cars are instanced, with track as one merged ribbon with sleepers near the camera. Shares transport.js with item 7.
- Cost and risk: About 25 km of track in 1 or 2 draw calls, and 6 to 8 trains instanced. Most of the work is profile smoothing: 15% of sampled steps on the Wengen line exceed 30% grade. Line ends at the map edge need hiding.

### 9. Choughs, cows and paragliders

Impact high, effort M. Black alpine choughs that ride the wind at the cliff edge and scatter when you jump. An eagle that shows where the lift is. Small herds with bells on the green pastures, which look up as you pass and trot away from a pogo stick. Six to ten paragliders turning above Mürren in the afternoon.

- How: game/life.js with one InstancedMesh per kind, wing and leg motion in the vertex shader, and simple steering on the CPU for only the nearest groups. Placement: pasture is where slope is under 20 degrees, canopy and built-up masks are low and height is below the snow line; choughs go at the detected cliff exits. React to 'exit', 'near' and 'bounce'. Fly through a flock for a journal entry.
- Cost and risk: 3 or 4 draw calls, under 0.5 ms of CPU if capped at about 150 agents. No download: low-poly meshes are built in code. Close-up quality of cows is the risk, so keep them at a respectful distance at first. No injuries to animals.

### 10. A clock that runs, and weather that arrives

Impact high, effort M. The day moves: about 40 minutes from dawn to night, with alpenglow on the Jungfrau, windows lighting up and the last cable car. Weather fronts bring valley fog you can ski down into, snowfall that lays fresh powder, warm wind days, and clear cold mornings. Some discoveries exist only in some conditions.

- How: game/conditions.js holds hour, wind, fog base, snowfall and cloud. sky.setHour rebuilds the environment light and re-bakes valley shadows, so move the sun in steps of about 20 s and crossfade rather than calling it every frame. Feed the fog base to the haze in post.js, reuse particles for snowfall around the camera, and feed wind to the wingsuit, canopy, trees and audio. Emit 'weather' and 'hour'. Keep the slider as a manual lock.
- Cost and risk: Fog and snowfall are cheap. The light re-bake must be measured on the Mac before choosing the step length; I could not time it. Visible light stepping is the main risk. No download.

### 11. People: skiers, hikers and villagers

Impact high, effort L. Skiers carving the pistes and queueing at lifts, walkers on the paths, people on terraces and platforms who wave or duck as you land nearby. A few have a name and one line that points to a secret place or a line to try.

- How: Do not clone the skinned rider for crowds. Bake 4 to 6 low-poly figures with vertex-animated cycles into a small texture and draw them instanced. Skiers follow the item 5 lines and chairlift tops, and walkers follow exported paths, which needs PLAY-7 fixed. Spawn only within about 300 m of the player, capped at 60 to 80. Named characters can use full models, two or three at a time.
- Cost and risk: 3 to 5 draw calls and under 1 MB. This is the easiest place to look cheap: do it after lifts and trains, start with distant skiers, and add close-up villagers only when the model quality holds. Use CC0 or self-made models.

### 12. Paraglider as a seventh sport, with thermals

Impact medium, effort M. The calm counterpart to the wingsuit: launch from any slope, circle in rising air marked by birds and dust, climb above Mürren and cross the valley. The best way to explore without teleporting.

- How: One new file in game/sports/ using the documented sport interface, starting from the existing chute mode (wingsuit.js:29-40) with better glide. Lift comes from a function of slope aspect against sun direction, height and wind, with cores at sunny cliff exits. Choughs and other gliders share the same field, so they show honest lift. A gentle audio tone rises as you climb.
- Cost and risk: No frame cost or download beyond the canopy mesh. Needs PLAY-1 fixed first: circling left is exactly what triggers it.

### 13. Share a ghost by link, and photo postcards

Impact medium, effort S. Finish a line and copy a link. A friend opens it and races your ghost, with no accounts and no server. Photo mode gains a free camera, a longer lens and a postcard frame with place, altitude and time.

- How: Compress the ghost (position delta-coded at 5 Hz plus sport and flags) and put it in the URL fragment, which is never sent to the host, so it works on Vercel Hobby as a static site. Extend the existing spawn, sport and t URL parameters. Photo mode today only hides the HUD (main.js:151). For saving, render once and read the canvas in the same frame.
- Cost and risk: A 2 to 3 minute run should fit in a few KB, but some chat apps cut long links, so cap the size and fall back to a downloadable file. Times are not cheat-proof. A public leaderboard would need storage and moderation, so leave it out for now.


## perf-deploy

The base is sound. There is one shared lightmap, instanced trees with streaming, fixed physics sub-steps and few draw calls: 111 calls and 1.9M triangles per frame on Low, measured at Trümmelbach. It can go on Vercel Hobby today as a plain static export. The .bin.gz files will not break: gunzip() in data.js checks for the gzip magic bytes, so it works whether or not a server has already decompressed them.

**What limits the project**
1. **GPU fill cost.** The terrain shader does about 62 texture reads per pixel with no branching. High runs at up to 2x pixel ratio with no adaptive resolution. The only help offered is a toast, and that toast fires falsely after switching tabs.
2. **Wasted geometry.** The 522k-triangle backdrop and all 151k building triangles are submitted every frame. Tree shadows are submitted across about 570 m on High, for a shadow box that reaches 120 m either way.
3. **Boot failures.** With no WebGL the page is completely blank (reproduced). After a GPU context loss the world comes back almost black (reproduced).
4. **Transfer.** A cold visit is 26.4 MB, so Hobby's 100 GB a month covers about 3,800 first visits. Re-packing the height file losslessly saves 2.6 MB (tested), and there are easy wins on the images and the character.
5. **Licences and presentation.** The repo is public with a raw Mixamo character in it, no LICENSE file, missing backdrop credits, committed __pycache__, no favicon and no social card.

**Vercel watch-outs**
- Vercel's docs, read through search excerpts, say Hobby is for non-commercial personal use.
- They also say the commit author must be the Hobby account owner. This repo already has a commit authored by "Claude <noreply@anthropic.com>", so test an agent-authored push early.

**Suggested order**
1. Boot, pause and context-loss fixes, plus vercel.json, metadata and credits.
2. In-place quality switching with dynamic resolution, geometry culling and terrain shader cost.
3. Smaller, versioned data decoded in a worker, with a playable first view.

No frame rates were measured on a real Apple GPU. Triangle counts and CPU times come from running the game's own modules in Node. Context-loss and no-WebGL results come from the served build in software-rendered Chromium.

### Adaptive resolution and live quality switching

Impact high, effort M. The game holds a steady frame rate by itself on any Mac, and graphics options change instantly with no reload.

- How: Add a controller in main.js that watches a rolling frame time and moves the pixel ratio between about 0.7 and the preset maximum in small steps, with hysteresis. Then step down AO, shadow size and tree distance. Resize only the composer. Keep the DOM HUD at native resolution. Choose the starting preset from the first few seconds of the menu scene.
- Cost and risk: No download cost. Changing resolution reallocates render targets, so limit it to about once a second. Tuning needs a real Apple GPU.

### Cut the terrain shader cost and spend the savings on looks

Impact high, effort M. Terrain fills most of the screen and does about 62 texture reads per pixel: 14 fbm calls of 4 reads each, plus 6 maps. Rock, streak and fine-detail noise are computed even on flat snow 10 km away.

- How: Pack several noise octaves into the channels of one tiling texture so an fbm becomes 1-2 reads. Skip rock work where the slope is low and near-detail work beyond 260 m, using explicit gradients inside branches to avoid seams. Draw near chunks first. Then add real snow and rock detail normals with the budget gained.
- Cost and risk: The look of the mountains will shift and needs side-by-side comparison. The size of the gain on Apple GPUs is unmeasured.

### Shrink the first visit from 26.4 MB towards roughly 15 MB

Impact high, effort M. Faster loading and nearly twice as many visits within Hobby's 100 GB a month.

- How: Tested here: writing height residuals with zigzag encoding takes height.bin.gz from 12.04 MB to 9.41 MB with no loss, or 7.51 MB at 0.2 m steps. Albedo as AVIF at quality 62 is 2.64 MB against 3.87 MB. Lines as lossless WebP is 0.30 MB against 0.55 MB. Not yet tested: indexing and quantising buildings, and dropping unused clips and applying meshopt to the character.
- Cost and risk: Physics reads the same heights, so 0.2 m steps could be felt on skis. Stay lossless first. Check AVIF artefacts at close range.

### Playable first view instead of a loading bar

Impact high, effort L. The valley skyline appears within a second or two behind the menu, then sharpens while you read or choose a start point.

- How: Load the 267 KB far terrain and a small albedo first and render a slow menu camera. Stream heights as tiles around the chosen start. Move gunzip, height decode and normal generation into a Web Worker with transferable buffers. In Node, decode took 422 ms, Terrain setup 730 ms and Water 161 ms, all on the main thread today. Call renderer.compileAsync before revealing the scene.
- Cost and risk: Physics must wait for the player's own tile. The tiled bake adds pipeline work. Do the worker move first, since it stands alone.

### Vercel setup that is right the first time

Impact high, effort S. A git-connected project on the personal Hobby account, with preview links for every branch.

- How: Let Vercel detect Next.js with static export. Add a vercel.json with immutable headers for versioned /data and /models paths plus basic security headers. After the first deploy, check content-type, content-encoding, content-length and cache-control on height.bin.gz with curl. Keep the .gz suffix as it is, and do not set Content-Encoding by hand: the loader would still work, but its progress bar would overshoot because it compares decompressed bytes with the compressed length.
- Cost and risk: Vercel's docs say the Hobby commit author must be the account owner, so an agent-authored commit may be refused. Test one early push. Hobby is for non-commercial personal use, so keep it as a personal project rather than agency work. Over the allowance, Vercel can pause the account, possibly until 30 days have passed.

### Offline cache and instant return visits

Impact medium, effort M. After the first visit the game opens almost immediately and uses almost no transfer.

- How: Immutable headers do most of this. A small service worker or Cache API layer keyed by the data hash can then hold the world files and delete old versions, and allows resuming a failed file instead of restarting everything.
- Cost and risk: A badly written service worker can trap people on an old version. Cache only versioned data, never the HTML.

### Cheaper distant forests that look better

Impact medium, effort M. Tree cost falls while forests stay dense to the horizon.

- How: Measured main-pass tree cost on High is 1.67-4.06M triangles over 83-323 draws. Add a third level of pre-rendered impostor cards beyond about 600 m, baked at startup from the game's own tree meshes. Stop drawing both detail levels for chunks that are entirely inside or outside the switch distance.
- Cost and risk: Impostors need correct lighting from the shared lightmap and a dithered cross-fade to avoid popping. No download cost, since they are baked at runtime.

### Reduce GPU memory

Impact medium, effort M. Lower risk of context loss on 8 GB Macs and faster startup.

- How: By calculation, the 4096 textures take about 64 MB (heights), 43 MB (normals with mips), 85 MB (albedo) and 85 MB (lines), plus 64 MB for a 4096 shadow map and large half-float buffers at 2x. Store lines as two channels or at 2048. Move albedo to KTX2/ASTC-BC if its download size is acceptable. Use a 16-bit height format with a scale.
- Cost and risk: KTX2 needs a transcoder of a few hundred KB, and its files are usually bigger than AVIF. Treat it as a trade-off, not a free win.

### Performance budget and visual regression check

Impact medium, effort S. A quick script that fails when a change makes the game heavier or breaks the picture.

- How: Expose renderer.info through window.__game. Extend tools/ to visit six fixed places and compare draw calls, triangles, programs, build size and screenshots with saved baselines. Add a hidden performance overlay with frame-time percentiles for real Mac sessions.
- Cost and risk: Software rendering can check counts and images but not speed. Real timing must come from the owner's Mac.

### Proper save data

Impact medium, effort S. The game remembers where you were, your sport, conditions, best runs and places discovered.

- How: One versioned JSON record in localStorage, written on pause, on pagehide and after events from the existing event bus, with validation and migration. This is the base for records, unlocks and a Continue button.
- Cost and risk: Saves are per browser only. No backend or privacy implications.

### Touch controls and a mobile preset

Impact medium, effort L. The shared link becomes playable on recent phones and tablets.

- How: Add a left thumb stick, right-side look and two context buttons feeding the same Input.frame() snapshot. Pair it with a reduced data set (half-resolution heights and albedo), short tree distance and no AO.
- Cost and risk: iOS memory limits are the main risk and could not be tested here. Do this after the desktop game is excellent, and use the 'best on a computer' card until then.
