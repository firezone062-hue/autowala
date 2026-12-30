# 7. Setup and deployment

## Requirements

| Tool | Version | Why |
|---|---|---|
| Node.js | 22 or newer (built on 26.14) | Colyseus 0.18 needs Node 22 |
| npm | 10 or newer | The repository uses npm workspaces |
| A modern browser | Chrome, Edge, Brave, Firefox or Safari | WebGPU if available, WebGL 2 otherwise |

No database, Docker or other service is needed for the prototype.

## Install and run

```bash
git clone <your repository>     # or copy the folder
cd auto-wala
npm install
```

### Play the production build

```bash
npm run build
npm start
```

One process serves both the game page and the multiplayer server on `http://localhost:2567`. Other devices on the same network can join at `http://<your-computer-ip>:2567`.

### Develop with hot reload

```bash
npm run dev
```

This starts two processes:

| Process | Port | What it does |
|---|---|---|
| Game server (`apps/server`) | 2567 | Colyseus rooms, traffic, missions. Restarts when server or shared code changes |
| Vite (`apps/client`) | 5173, or the next free port | Serves the client with hot reload |

Open the address Vite prints. In development the client connects to port 2567 on the same host name.

## Repository layout

```
apps/client     Browser game: Three.js rendering, Rapier physics, React HUD
apps/server     Colyseus server: rooms, validation, traffic, passenger missions
packages/shared Code both sides run: city generator, road graph, rules, protocol
tools           Bot test (server) and browser tests (client)
docs            Design documents
```

## Configuration

| Variable | Read by | Default | Meaning |
|---|---|---|---|
| `PORT` | Server, at start | `2567` | Port for HTTP and WebSocket |
| `VITE_SERVER_URL` | Client, at build time | Same origin as the page | Set this only if the page and the game server are on different hosts, for example `https://play-api.example.com` |
| `TRUST_PROXY` | Server | unset | Set to `1` when the server sits behind one reverse proxy (nginx, most hosting platforms). The invite-code lookup limit then counts each visitor's own address, taken from `X-Forwarded-For`, instead of the proxy's |
| `SERVER_URL` | Bot and load tests | `http://localhost:2567` | Which server `test:bots` and `test:load` talk to |
| `BASE` | Browser tests | `http://localhost:2567/` | Which server the tests talk to |
| `BROWSER_PATH` | Browser tests | Auto-detected | Path to a Chrome, Brave, Edge or Chromium executable |

Gameplay numbers (fares, pickup radius, auto tuning, network rates) are in `packages/shared/src/constants.ts`. Client and server both import that file, so they cannot disagree.

## Tests

| Command | Needs a running server | What it proves |
|---|---|---|
| `npm run typecheck` | No | All three packages compile under strict TypeScript |
| `npm test` | No | 79 tests. Physics: acceleration, top speed, braking distance dry and wet, turning circle, reverse, handbrake, stability. Rooms: invite codes, convoy grouping, photo spots sit on roads away from junctions. Passengers: the rules of all six personalities, run against the server's mission code with no network (37 tests), and line memory (no line again within five plays). Languages: every text exists in all four |
| `npm run test:bots` | Yes | 52 checks. A bot completes a paid ride; a cheating bot is reset and paid nothing; a dropped bot gets its seat back; private rooms (code, wrong code, removal, host hand-over); convoy (pays only for driving together, group photo needs the whole group) |
| `npm run test:load` | Yes | 11 checks with 8 clients in one room: a ninth is refused, snapshot rate and evenness, server accuracy, download under 15 KB/s per client. Prints the measured bandwidth. `SECONDS=60` runs it longer |
| `npm run test:browser` | Yes, with the built client | `ui.mjs`: 69 checks on every control, the four volume groups, languages, two players, reconnect, leaving, touch layout. `rooms.mjs`: 43 checks on the start screen, invite link, room sheet, convoy with two players, removing a third, host hand-over, phone layout. `ride.mjs`: one full ride driven by keyboard, which fails unless at least one passenger line was voiced. `audio.mjs`: 70 checks that every sound reaches the right volume group, that each passenger's voice sounds and stops, that placed bazaar sounds follow the listener and never exceed eight at once, and that nothing leaks. It measures levels and timing; it cannot tell what anything sounds like. `mobile.mjs`: 139 checks on the phone and tablet layouts at eight screen sizes (390×844, 360×640, 844×390, 640×360, 768×1024, 540×960, 720×1280, 900×1600): start screen in four languages, room sheet, HUD calm and at its busiest, pause menu, thumb-sized controls, driving upright by touch, turning the phone, Hindi and Bangla, the automatic graphics step-down with the processor slowed 20 times, the full-screen upright start on a phone (with the two browser calls replaced by recorders), and that the page is served with `Cache-Control: no-cache` |
| `npm run test:all` | Yes | All of the above in order |

Notes on running them:

- `ride.mjs` takes whichever passenger is nearest. `PASSENGER=chacha node tools/browser/ride.mjs` (or `jaldi`, `neend`, `pinky`, `molbhav`, `bhukkad`) waits up to a minute for that kind. With Bhukkad Bhai on board the autopilot stops at food stalls it passes; with Confused Chacha it follows the destination as it changes.
- `audio.mjs` runs last on purpose. Its auto stands in the road for two minutes, traffic queues behind it, and the server holds a dropped player's seat for 30 s, so a ride test that joined the same public room straight after would start in a traffic jam.
- `mobile.mjs` runs in a desktop browser that imitates a phone's screen and touches. It cannot show how fast a phone's graphics chip is, what a notch covers, or how the pads feel. On a machine fast enough that a frame still takes under 11 ms of work when slowed 20 times, it prints a note and skips the step-down checks instead of failing.
- Do not run the tests against a server that people are playing on. The bots and browsers join the public room, so players see extra autos, and one bot check ("nobody can be removed from a public room") fails when a real player is the room's host. Start a second server for the tests instead: `PORT=2577 npm start`, then `SERVER_URL=http://localhost:2577 BASE=http://localhost:2577/ npm run test:all`.
- `test:load` fails its evenness check when the machine itself stalls. If another program is using most of the processor, run it again before suspecting the server.

Start the server for the last four with `npm run build && npm start`. The browser tests give every player a browser profile of their own, so removal and install ids behave as they would for separate people.

## Deployment

**Not yet tested on a real host.** The steps below follow from how the server is built and how it was run locally. Expect to adjust details for your provider.

The whole game is one Node process that needs:

- Node 22 or newer
- A long-lived process with WebSocket support (a serverless function host will not work)
- One open port, given in `PORT`

### Any Node host (Render, Railway, Fly.io, a VPS)

| Setting | Value |
|---|---|
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Port | Whatever the host puts in `PORT`; the server reads it |
| Health check | `GET /health` returns `{"ok":true,"game":"auto-wala"}` |

Behind HTTPS the client connects with secure WebSockets automatically, because it uses the page's own origin.

The server sends the page itself with `Cache-Control: no-cache` and everything else with one hour. Scripts and styles get a new file name in every build, so a new build reaches players at their next visit. If you put a CDN or proxy cache in front, make sure it does not keep `index.html` longer than the server asks.

### On a VPS behind nginx

```nginx
location / {
  proxy_pass http://127.0.0.1:2567;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $remote_addr;
  proxy_read_timeout 120s;
}
```

Start the server with `TRUST_PROXY=1` in this set-up.

Keep the process alive with `systemd` or `pm2`.

### Limits to know before sharing a link

- **One process, rooms in memory.** A restart or deploy ends every room and all coins earned in it. Scaling past one process needs the Colyseus Redis presence and driver, which is not set up.
- **No accounts and no saved progress** until the database phase.
- **No rate limiting or abuse protection** beyond Colyseus's own per-client message limit and the movement validation. Fine for friends; not hardened for a public launch.
- **Invite codes are short.** Five characters give about 33 million codes. Looking a code up is limited to 40 a minute per address; joining by code is not limited. A stranger who guesses a code can be removed by the host. Good enough for friends, not for a public launch.
- **Invite links use the address the host is looking at.** A link copied on `localhost` only works on that computer. Friends need the public address of the server.
- **Bandwidth.** With 8 clients driving and 16 traffic vehicles, each client downloaded 7.6 KB/s and uploaded 0.4 KB/s (`npm run test:load`, on one machine). A full room therefore costs the server about 61 KB/s outbound. Not yet measured over a real network.
