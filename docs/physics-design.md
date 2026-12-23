# Oberland physics: verification and handling proposal

The repo is untouched. I reran the old scripts and added new ones in `(scratch) audit/physics2/`. Numbers come from plain Node on the real terrain, plus one headless-browser run for the gamepad.

**Headline:** a rewritten ski model on a smoothed physics surface fixes carving, launching and chatter. On the same line from (1000, 5375), 75 s with no input, today's skis get 0.8 s of air. The prototype gets 12–16 s, in jumps up to 3.6 s.

## Job 1: claims

| Claim | Verdict | Evidence and cause | Fix |
|---|---|---|---|
| Carving is a brake | Confirmed | On 25°, ±30° linked turns average 39 km/h against 128 straight. `slide.js:40` deletes sideways speed. | Rotate velocity towards the heading and keep its size |
| Glued to rollers | Confirmed | 0.0 s air on every roller, up to the one needing 12.5 g. `slide.js:50` needs a drop of about 0.1 m in one step. A sharp lip at 25 m/s needs a 42° break at 90 Hz and 69° at 180 Hz. | Predicted-flight launch (below) |
| Default start: no air, ends in a house | Confirmed | 0.0 s air in 40 s. Building crash at 12.4 s, 106 km/h, at (3070, 5686). 4 crashes in 40 s. | Move the start and fix launching |
| Holding W or S off a jump causes a wipeout | Confirmed, with a window | `slide.js:65,71,75`. From the code, 0.49–1.32 s of air crashes and about 1.3–1.7 s lands. With W held, a tap (0.94 s) crashes, a 0.3–0.4 s charge lands, and 0.5 s or more crashes. | Flip only on a fresh press in the air |
| Trees have no collision | Confirmed | No sport references trees (`main.js:65,181` only render them) | Trunk grid, 0.55 m radius |
| Collisions only matter to skis on the ground | Confirmed | `buildings.hit` is read only at `slide.js:48`. Four other sports made 576 airborne wall contacts and 0 crash events. | One shared contact handler |
| Walker can run up the wall | Confirmed | Climbs 694–1,058 m in 150 s, moving vertically at up to 613 m/s. `common.js:55–59,67`: any uphill step snaps to the ground. | Limit by slope |
| Gamepad cannot start or resume | **Partly refuted** | A, B, Start and Back do nothing. Y twice (open map, close map) does start the game (`main.js:149`). Start maps to `help`, which nothing handles. | A = start, Start = pause |
| Cmd shortcuts hijacked | Confirmed | `input.js:20` calls `preventDefault` without checking `metaKey`. Cmd+R is blocked and also resets the player. | Ignore Meta, Ctrl and Alt combinations |
| Wingsuit glides 2.99:1 | Confirmed | 139 km/h, 12.3 m/s sink. Worse: diving 12 s then flaring climbs **0 m** and pulls 10 g, and banking drops glide to 1.1. | New model |
| No tunnelling up to 828 km/h | Confirmed for walls | 0 of 74 passed through, but approaches were central only; corners are untested. Falling onto roofs at 85 m/s misses 131 of 289 at 90 Hz, against 36 at low speed (`buildings.js:107`). | Swept roof test |
| Old prototype chatters | Confirmed | Birg, 40 s: 56, 92 and 114 hops at 90, 120 and 180 Hz | Smoothed surface |

### Missed by the first review
- **Kickers kill speed.** A 25° kicker at 25 m/s gives 0.28 s of air. The normal is sampled 1.5 m ahead (`terrain.js:34`), so it bends velocity downwards before the lip.
- **Yaw wrap.** `lerpAngle` (`common.js:12`, `camera.js:4`) breaks after two net left turns.
  - Landing 40° off then snaps you 120° off, and speed falls from 80 to 40 km/h.
  - The camera whips at 988°/s after two orbits.
  - Fix: `atan2(sin d, cos d)`.
- **Frame rate changes the game.** The step is 1/90 to 1/240 s (`main.js:159`). The same Birg run gives 7 take-offs at 30 fps, 4 at 60 fps and 1 at 240 fps. Fix: a fixed 1/120 s accumulator with interpolation.
- **Focus loss.** `blur` clears held keys but sends no release (`input.js:23`). A jump charge survives and the next tap launches at 8.6 m/s instead of 4.5. Unplugging a pad with RT held leaves boost on.
- **Cmd with W held** leaves W stuck if macOS drops the keyup. I simulated this; it needs checking on the Mac.
- **Reset** keeps the current sport. After Sky drop you restart at 0 km/h instead of about 130 (`main.js:90–96,150`).
- **Keyboard access.** Tab opens the map and Space cannot press a focused Start button.
- **Smaller bugs:**
  - Carve hiss continues after switching to walking.
  - Hitting the ground in a wingsuit at 41 m/s has no consequence.
  - A left-right wiggle scores as a 180.
  - Scraping the ground in Fly fires 72 landing events in 3 s.

## Job 2: handling proposal

**The idea that ties it together:** changing sport is itself a move. Ski off the Mürren wall, open the wingsuit in mid-air, skim the cliff, open the canopy, land on the pogo. Each link raises a multiplier. Switching already keeps your velocity (`main.js:83`).

### Shared foundations
- **Fixed 1/120 s step.**
- **Physics surface:** the heightfield blurred by 5 m. It took about 1.1 s to build in Node and needs about 64 MB, so bake it or use a worker. Draw the rider at the true height (typical gap 0.2–0.3 m, 95th percentile 1.5 m, worst 5 m).
- **Launch rule:** fly the current velocity forward and leave the ground only if air ≥ 0.4 s and clearance ≥ 0.3 m. Air was then nearly constant across 60–240 Hz (Birg 10.8–11.4 s), shortest hop 0.55 s, though the number of hops still varied (4–7).
- **Flow meter (0–100):** filled by clean carves, air, near misses and links. Spend it on boost; a crash loses half.
- **Crash:** under 35° to a wall, slide and lose 15%. Above that and over 10 m/s, tumble for at most 1.0 s; Jump gets you up sooner.
- **Rewind:** tap R for 3 s back, hold R for the spawn.

### Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Steer / lean | A D W S | Left stick |
| Jump: hold to charge, release at the lip | Space | A |
| Tuck, then boost if Flow > 25 | Shift | RT (analogue; today 30% counts as full) |
| Brake / drift | Q or S | LT |
| Flip (new press in the air) | W S | Left stick |
| Spin | A D | Left stick |
| Grab | E | X |
| Next sport / sport wheel | 1–6 | RB / hold LB |
| Rewind, pause, map | R, Esc, M | Back, Start, Y |

### Ski (rewrite of `slide.js`; keep poses, particles and events)
- **Loop:** carve to build Flow, pop off a lip, trick, land clean, boost.
- **Prototyped numbers:**
  - Grip 7/s, turn cap 2.6 rad/s, 20 m/s² sideways, friction 0.028.
  - Drag 0.0042 standing, 0.0025 tucked. Boost +6 m/s², brake 14 m/s².
  - Changing edge after a carve held ≥ 0.45 s adds up to 1.2 m/s.
  - Pop 4–8 m/s; impact crash above 17 m/s.
- **Results:** 25° terminal speed is 109 km/h standing and 142 tucked. Linked ±30° turns keep 102% of straight-line speed. A kicker at 25 m/s gives 2.9 s of air.
- **Tricks (not prototyped):** time each flip to finish within the predicted air, and start one only if ≥ 0.75 s remains. Under 60° short auto-completes; 60–80° is a sketchy landing (−25% speed); more is a crash.
- **Steering assist:** looks 1.6 s ahead and nudges you round trunks and houses. It cut trunk hits from 36 to 5 with no input, and from 30 to 0 with a slalom bot (three starts, five headings, 60 s each). It does not avoid cliffs. Wall contact still sticks in the prototype.

### Snowboard (same code, different feel)
- Grip 5, 17 m/s² sideways, turn cap 2.3, pop 5–9.5, spin 15% faster.
- Holding brake drifts longer and fills Flow. Landing switch costs nothing.

### Wingsuit (flight model rewrite; keep exits, canopy and pose)
- **Control the flight path, not the wing angle:** neutral −17°, dive −60°, flare up to +25° while speed lasts. Response 2.2/s.
- **Prototype:** 161 km/h and 3.27:1 with no oscillation. An 8 s dive then regains 63 m at a 4.6 g peak. The best single-turn line off Mürren lasts 66 s, against 34 s hands-off.
- **Unsolved:** holding flare sinks at only 5.5 m/s, which beats gliding. Stiffer settings cured that but cut the climb to 18–29 m. I suggest flare authority that fades after 3 s; untested.
- **Skimming** within 25 m of rock fills Flow. Prompt for the canopy when time to ground < 4 s.

### Fly (tune only)
- Keep 58 and 230 m/s. Ease into boost over 0.6 s and ease off within 1.5 s of terrain.
- Limit scrape events to one every 0.5 s. No score here; it is for sightseeing.

### Pogo (small rewrite of the bounce)
- **Timing game:** press Space within ±0.12 s of contact and the next bounce is ×1.22. On paper, take-off speed goes from 9 to 36 m/s in eight bounces, apex 3 m to 45 m.
- A miss drops back one level. Shift spends Flow on one giant bounce (cap 60 m/s, not 85).

### On foot (modify `walkStep`)
- Full speed to 25°, slowing to 45°, blocked at 52°. In the prototype the three wall runs climb 21, 74 and 103 m and stop.
- Falling off a cliff offers "Space: wingsuit" instead of a free 113 m/s landing.

### Camera and sound (extend `camera.js` and `audio.js`)
- Look 0.35 s ahead along velocity, roll up to 6° in carves, widen by up to 20° with speed and pull back 1.5 m in the air.
- Add edge hiss by slip, wind that drops at the apex, a landing thump by impact, a rising note per combo step, and a near-miss whoosh.

### Start point
Move the default ski start to about (1000, 5375), yaw 1.1, at 2,401 m. It descends about 530 m in 75 s, averaging about 85 km/h. Four of six variants were crash-free with no input; the other two clipped trees at about 34 s, so clear or widen that section. The natural terrain at Schiltgrat gives no air at all, so build kickers there.

## Acceptance tests (Node, real terrain)
Items marked * already pass in the prototype.
1. Linked ±30° turns ≥ 95% of straight speed.*
2. No hop under 0.4 s*, and total air within 15% at 60, 120 and 240 Hz.*
3. 25° kicker at 25 m/s gives ≥ 1.8 s.*
4. W held through every pop charge gives 0 crashes.
5. New start, 75 s no input, headings ±0.1: 0 crashes, ≥ 8 s air, average ≥ 75 km/h.
6. Hockey stop from 20 m/s on 25° takes ≤ 2 s.*
7. Wingsuit: neutral glide 3.0–3.5*, flare sink never better than neutral, ≥ 50 m regained after an 8 s dive.*
8. Walker climbs ≤ 110 m at each wall*, and Mürren to Allmendhubel stays walkable.
9. Any yaw offset of ±10 turns gives the same landing.
10. Blur, unplugging a pad or Cmd leaves no held input or charge.

## Reuse or rewrite
- **Rewrite:** slide ground and launch, tricks, wingsuit flight, pogo bounce.
- **Modify:** walking, input, fixed step, reset.
- **New:** physics surface, trunk grid, Flow and combos, rewind, kickers.
- **Reuse:** sport registry, events, buildings, poses, particles, canopy, Fly.

## Only a person can judge
- Whether 20 m/s² turns feel sharp or twitchy, and whether the steering assist feels like help or theft.
- Camera roll and field-of-view comfort.
- Pogo timing with real audio delay.
- Whether a crash is funny or annoying.
- Real pad and trackpad feel, and pointer lock and sound when starting from a pad in real Chrome.

