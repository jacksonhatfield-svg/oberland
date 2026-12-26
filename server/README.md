# Oberland rooms

The room server for riding together. It is a Cloudflare Worker with one Durable Object per room name. Riders each simulate their own
rider; a room passes on what they say about themselves and keeps the room's time of day, weather and snow line. It never reads or checks
a rider's position.

```
src/index.js      the Worker and the Room
wrangler.jsonc    name, the Durable Object and the two settings below
```

## Put it online

It runs on Cloudflare's free plan. Either way takes a Cloudflare account and a few minutes.

**From the dashboard, no terminal**

1. In the Cloudflare dashboard open **Workers & Pages**, choose **Create application**, then **GitHub**, and pick this repository.
2. Name the project `oberland-rooms` (it has to match `name` in `wrangler.jsonc`), set the **root directory** to `server`, and leave
   the build command empty and the deploy command as `npx wrangler deploy`. Choose the branch that holds this folder.
3. **Save and Deploy**. The Worker gets an address like `https://oberland-rooms.<your-subdomain>.workers.dev`; opening it shows
   `Oberland rooms are open.` From then on every push that changes `server/` deploys it again.

**From a terminal**

```bash
cd server
npm install
npx wrangler login
npx wrangler deploy
```

## Point the game at it

The site reads the address at build time from `OBERLAND_ROOMS`. On Vercel: Project, Settings, Environment Variables, add

```
OBERLAND_ROOMS = wss://oberland-rooms.<your-subdomain>.workers.dev
```

and redeploy. Without the variable nothing about riding together is shown, and the game is exactly what it was.

## Settings

Both are `vars` in `wrangler.jsonc`.

- `MAX_RIDERS`: riders in one room, 16 as shipped.
- `ALLOWED_ORIGINS`: the sites that may use the rooms, separated by commas, `*` for anything. Empty means any site. Once the game has its
  address, set this to it, for example `https://oberland.vercel.app,https://oberland-*.vercel.app`, so nobody else's page can spend the
  allowance.

## What the free plan allows

- 100,000 requests a day, where 20 incoming messages count as one request. A rider sends 8 messages a second while moving and one
  every 2 seconds while still or paused, so that is about 70 hours of riding a day, shared between everyone in every room.
- 13,000 GB-seconds of running time a day. The room uses hibernating WebSockets and no timers, so it is counted only for the instant
  it takes to pass a message on, and this limit should stay far off.
- Past either, Cloudflare refuses connections until midnight UTC. Nothing is charged, and playing alone is not affected.
- The paid plan lifts both limits and bills for use.

Figures from Cloudflare's Durable Objects pricing page as read in December 2026; check it before relying on them.

## Run it here

```bash
npm install
npm run dev                         # ws://127.0.0.1:8787
```

Then open the game with `?rooms=ws://127.0.0.1:8787&room=test`. `node tools/rooms.mjs` in the repository root starts a server of its
own and checks it; `node tools/together.cjs` puts two browsers in one room; `node tools/company.mjs ws://127.0.0.1:8787 test 6`
fills a room with scripted riders.

## What riders send

- **Binary**, 64 bytes, up to 8 a second: a rider's state, in the format of `game/net/wire.js`. The room puts the sender's number in
  front and sends it to everyone else. More than about 24 a second from one rider are dropped, and a rider who keeps flooding is cut off.
- **Text**, JSON, rarely: `hello` (name, clothes, and the valley as the rider has it), `look` (a change of name or clothes), `world` (a
  change of hour, clock, weather or snow line). The room answers `welcome`, and tells the others `join`, `leave`, `look` and `world`.
- `ping` is answered `pong` without waking the room.

An empty room forgets everything. The first rider into a room brings its time of day and weather.
