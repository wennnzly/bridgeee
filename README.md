# bridgeee

we just love to play bridge :DD

Singapore (floating) bridge with friends, in a cozy painted living room. Host a table, share the four-letter code, and play. There's also a practice mode against bots that runs entirely in your browser.

- How it should look and feel: [DESIGN.md](DESIGN.md)
- Rules, flow, scoring and multiplayer: [GAME_SPEC.md](GAME_SPEC.md)
- The original look-and-feel prototype: [poc/index.html](poc/index.html)

## Run it

Needs Node 20+.

```sh
npm install
npm run dev        # server on :8787 + Vite on :5173 → open http://localhost:5173
```

Production (one process serves the game and the WebSockets):

```sh
npm run build      # builds apps/web/dist
npm start          # http://localhost:8787  (PORT env var to change)
```

To deploy, run `npm run build && npm start` on any Node host that supports WebSockets (Fly.io, Render, Railway…). Rooms live in memory, so run a single instance.

### Render

[`render.yaml`](render.yaml) sets up a single free web service. In the Render dashboard choose **New → Blueprint**, connect this repo and pick the branch to deploy; every push to that branch redeploys.

- The free plan sleeps after 15 minutes without traffic, and the first visit afterwards takes about a minute. Open the site yourself before inviting people.
- Any deploy, restart or sleep closes every open table, so avoid pushing to the deployed branch mid-game.

## Checks

```sh
npm test           # rules, room flow, hidden-information and a 10,000-board bot soak
npm run typecheck
```

## Layout

| Path | What |
|---|---|
| `packages/engine` | Pure TypeScript game logic: rules, scoring, bots, hints, and the transport-agnostic `Room` (seats, timers, presence, session flow). Shared by server and client |
| `apps/server` | Node + `ws`: room codes, WebSocket transport, static hosting of the built client |
| `apps/web` | Vite + React HUD over a Three.js scene. `src/three/director.ts` turns server events into choreography; `src/three/room.ts` is the living room and session clock |

## Handy URL flags (for testing)

- `/r/CODE` joins a table directly
- `?practice` starts a practice session straight away (if you already have a profile)
- `?name=Pip&animal=hedgehog` sets your profile without the picker
- `?boards=4` makes practice sessions shorter
- `?fast` speeds up animations and bots in practice (for testing only)
