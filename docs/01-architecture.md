# 1. Architecture recommendation

Auto Wala is a TypeScript monorepo: a Three.js client with Rapier physics, a Colyseus server that owns all rules and rewards, and a shared package of game rules that both sides run.

## Stack

| Layer | Choice | Version checked 2026-12-29 | Why |
|---|---|---|---|
| 3D engine | Three.js, `WebGPURenderer` with TSL node materials | r188 | One renderer covers WebGPU and WebGL 2. Largest ecosystem. Code-first, which fits a city generated in code. |
| Physics | Rapier 3D (`@dimforge/rapier3d-compat`) | 0.21.0 | Has a raycast vehicle controller. Same package runs in the browser and in Node. |
| Multiplayer | Colyseus with `@colyseus/sdk` and `@colyseus/schema` | 0.18.12 / 0.18.11 / 5.0.53 | Rooms, binary delta state sync, private rooms and reconnection are built in. |
| UI | React with zustand | 19.3.1 / 5.1.1 | Menus, HUD, garage. Kept outside the render loop. |
| Build | Vite | 8.4.6 | Fast dev server, code splitting for district assets. |
| Server | Node.js, TypeScript, Express (through Colyseus) | Node 26.14 installed; Colyseus needs 22+ | One process serves rooms and the REST API. |
| Database | PostgreSQL in production, PGlite embedded for local development | PGlite 0.6.4, `pg` 8.23.1 | Docker is not installed. PGlite runs the same SQL with no setup. |
| Audio | Web Audio API directly | Browser built-in | Engine, horn and rain are synthesised, so they need no licensed samples. |
| Assets | Geometry built in code first, GLB/glTF for hero models | glTF-Transform 4.5.1 for compression | See the art direction. |
| Tests | Vitest, headless Colyseus bot clients, Playwright | Chosen at scaffold | Rules, netcode and a browser smoke test can all run without a person. |

### Why Three.js over PlayCanvas

Both engines are MIT-licensed, actively released and render with WebGPU and a WebGL 2 fallback. Three reasons decide it:

1. **Physics fit.** PlayCanvas's built-in physics is ammo.js, and its own documentation lists Rapier with no official integration. Using Rapier with PlayCanvas means bypassing the engine's physics components. Three.js has no physics opinion, so Rapier plugs in cleanly.
2. **Workflow.** PlayCanvas is strongest with its cloud editor. This project is written entirely in code, where Three.js has more examples and reference material.
3. **One renderer path.** `WebGPURenderer` picks WebGPU when available and WebGL 2 otherwise. Materials and post-processing are written once in TSL.

The brief asks for a single primary engine. PlayCanvas is not used at all.

### Rendering path and its risk

`WebGPURenderer` with TSL is the forward path of three.js, and r188 ships the effects this game needs as nodes: bloom, GTAO, SSR, anti-aliasing, temporal upscaling and 3D LUT colour grading.

The risk is the WebGL 2 backend on weak phones, where it can be slower than the classic `WebGLRenderer`. Three mitigations:

- All engine access goes through a small `render/` module, so the renderer can be swapped without touching gameplay.
- Phase 2 measures frame time on both backends before the world grows.
- Settings include a "compatibility renderer" switch that sets `forceWebGL`.

### Rejected options

| Option | Reason |
|---|---|
| react-three-fiber | Adds a React reconciler to the per-frame path. The game loop stays in plain TypeScript; React only draws UI. |
| pmndrs `postprocessing` | Peer range is `three < 0.188.0`. It does not support r188. |
| ammo.js or cannon-es | Rapier is faster, maintained and has a vehicle controller. |
| MongoDB | Leaderboards and inventories are relational and need transactions. |
| Socket.io with hand-written rooms | Colyseus already solves rooms, delta sync and reconnection. |

## System layout

```
Browser (client)                            Server (one Node process)
┌───────────────────────────────┐           ┌──────────────────────────────┐
│ React UI: menu, HUD, garage   │   HTTPS   │ REST: guest auth, profile,   │
│   reads zustand stores        │──────────▶│ garage purchases, leaderboards│
├───────────────────────────────┤           ├──────────────────────────────┤
│ Game loop, fixed 60 Hz step   │    WSS    │ Colyseus rooms, max 8 players│
│  input → Rapier → three.js    │◀─────────▶│  mode controller             │
│  audio, camera, weather       │           │  movement validator          │
│  remote autos (interpolated)  │           │  traffic simulation          │
├───────────────────────────────┤           │  mission and reward engine   │
│ @autowala/shared              │           ├──────────────────────────────┤
│  road graph, mission rules,   │  same     │ @autowala/shared             │
│  fares, constants, messages   │  code     │                              │
└───────────────────────────────┘           └──────────────┬───────────────┘
                                                           ▼
                                             PostgreSQL (PGlite in dev)
```

The shared package is the key to "no fake scores". Fare tables, satisfaction rules, checkpoint logic and the road graph are written once. The client uses them to show instant feedback. The server uses the same code to decide what is real.

## Repository layout

```
auto-wala/
├── apps/
│   ├── client/                 Vite + React + three.js
│   │   └── src/
│   │       ├── game/           loop, world streaming, vehicles, traffic view, camera
│   │       ├── render/         renderer setup, materials, post, weather, quality tiers
│   │       ├── audio/          engine synth, horns, ambience, voice queue
│   │       ├── net/            Colyseus client, interpolation, reconnection
│   │       ├── input/          keyboard, touch, gamepad
│   │       └── ui/             React screens and HUD
│   └── server/                 Colyseus + REST
│       └── src/
│           ├── rooms/          MastiRoom, schema state
│           ├── modes/          one controller per game mode
│           ├── validation/     movement and action validators
│           ├── sim/            traffic and pedestrians
│           ├── api/            REST routes
│           └── db/             migrations, queries
├── packages/
│   └── shared/                 types, constants, road graph, rules, message schemas
├── tools/                      asset pipeline, city data generators
├── docs/                       these documents
└── package.json                npm workspaces
```

## Client runtime

- **Loop.** A fixed 60 Hz physics step with an accumulator. Rendering interpolates between the last two physics states, so motion stays smooth at any display rate.
- **World streaming.** Masti Nagar is cut into 64 m cells. Cells within the view radius are built or loaded; distant cells are released. Static colliders load and unload with their cell.
- **Draw-call control.** Repeated props (poles, stalls, windows, trees) use instanced meshes. Buildings have two or three levels of detail. Pooled objects cover traffic, pedestrians, particles and audio voices.
- **State boundary.** The game writes HUD values into zustand stores at 10 Hz. React never reads the scene graph.

## Server runtime

- **One room class, many modes.** `MastiRoom` holds players, traffic and the shared clock. A mode controller (free drive, race, passenger and so on) plugs in and owns that mode's rules.
- **Solo play uses a room too.** A solo session is a private one-player room. Missions and rewards take the same validated path as multiplayer, and there is only one code path to test.
- **Persistence.** The server alone writes to the database. Each mission result has a unique id, so a retried request cannot pay twice.

## Database tables

| Table | Holds |
|---|---|
| `players` | Guest or linked identity, display name, created date |
| `progress` | Level, XP, coins, average passenger rating, statistics |
| `inventory` | Owned autos and cosmetic items |
| `loadouts` | Current customisation per auto |
| `mission_results` | Validated results: mode, score, fare, tip, rating, duration |
| `leaderboard_entries` | Best score per player, mode and period |
| `daily_progress` | Daily and weekly mission progress |
| `achievements` | Unlocked achievements with dates |

## Identity

Play starts with no login. The server issues a guest profile and a signed token on first visit, stored in the browser. Linking a real account (for example Google sign-in) is planned for Phase 8 so progress can move between devices. Display names pass a profanity filter.

## Deployment

| Piece | Hosting | Notes |
|---|---|---|
| Client | Any static host or CDN | Hashed bundles, long cache, Brotli |
| Server | One Node container or VPS with TLS | WebSockets must be allowed; sticky sessions only if scaled out |
| Database | Managed PostgreSQL | Migrations run on deploy |

One process is enough for a launch. Scaling to several processes later uses Colyseus's Redis presence and driver, which is a configuration change, not a rewrite.

## Open technical checks for the scaffold step

- Confirm the ORM or query layer runs unchanged on both `pg` and PGlite.
- Measure `WebGPURenderer` frame time on both backends with a 300-building test scene.
- Decide between `@dimforge/rapier3d-compat` (WASM embedded as base64, simplest) and `@dimforge/rapier3d` (separate WASM file, smaller download) after measuring bundle size.
