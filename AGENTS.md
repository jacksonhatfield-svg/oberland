<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project notes

- `docs/plan.md`: the approved plan and where it stands.
- `docs/backlog.md`: version 2 and the general backlog. Do not start version 2 before the owner approves its plan (caving may be built on its own branch). New ideas go in that file.
- `node tools/accept.mjs`: handling checks. Run it after any change to `game/sports/` or `game/input.js`.
- `node tools/music.mjs` and `node tools/lessons.mjs`: the music player and the first lessons, checked without a browser. Run them after any change to `game/music.js` or `game/explore/lessons.js`.
- `node tools/rooms.mjs`: riding together, checked without a browser (message format, smoothing, room server). Run it after any change to `game/net/` or `server/`; `npm install` in `server/` once first. `node tools/together.cjs` is the same with two real browsers, and slow.
