# Auto Wala – Crazy Indian Traffic

**Meter Down, Masti On!**

An original 3D multiplayer auto-rickshaw game for desktop and mobile browsers, set in the fictional city of Masti Nagar.

**Status (2026-12-30):** Roadmap Phases 1 to 6 are built and run. One district, one auto, six passenger personalities with synthesised voices and placed bazaar sound, server-validated fares, private rooms with invite codes for up to 8 players, and Convoy mode. See [what works today](#what-works-today) and [what is not built yet](#what-is-not-built-yet).

## Play it

Needs Node 22 or newer.

```bash
npm install
npm run build     # builds the browser client
npm start         # game server + client on http://localhost:2567
```

Open `http://localhost:2567` in Chrome, Edge, Brave, Firefox or Safari, type a name and press **Let's go!**

### Languages

The game is in English, Hinglish, Hindi (हिन्दी) and Bangla (বাংলা). It starts in English; the picker is in the top right corner of the start screen, and the browser remembers the choice. Everything follows it: the start screen, HUD, menus, messages, road and stall names, and what the passengers say. Each player sees their own language, also in a shared room.

- All interface text lives in `apps/client/src/i18n/`, one file per language. `en.ts` defines the shape; a text missing from another language fails `npm run typecheck`. New text goes into all four files, never straight into a component.
- Passenger lines are written in Hinglish in `packages/shared/src/passengers.ts`, which is what the server sends. `apps/client/src/i18n/lines/` holds the same lines in the other languages, in the same order: a new or moved line there needs the same change in each file (the unit tests compare the counts).
- The server sends reasons and numbers, never sentences (the verdict on a finished ride is a code such as `{ id: 'late', seconds: 7 }`), so the client can word them.
- Signboards painted in the 3D world stay as they are in every language.

### Play with friends

The start screen asks where you want to drive:

| Choice | What happens |
|---|---|
| **Khula bazaar** | Quick play. You join a public room with whoever is online; a new one opens when it has 8 drivers. |
| **Apna room** | Creates a private room. Its five-character invite code appears on a yellow plate with a button that copies the invite link. Only people with the code can get in. |
| **Dost ka room** | Type a friend's code, or paste the whole invite link. The screen tells you whether the room exists and how full it is before the game loads. |

Friends on the same network open `http://<your-computer-ip>:2567`, or the invite link with your computer's address in it. For friends elsewhere the server has to be reachable from the internet: see [setup and deployment](docs/07-setup-and-deployment.md).

In the game, **T** or the **Room** button opens the room sheet: the invite code, everyone in the room, and Convoy. The first player in a room is the host. The host starts and ends convoys and, in a private room, can remove a player (who then cannot rejoin that room). When the host leaves, the role passes to the player who has been there longest.

### Convoy

The host starts a convoy from the room sheet once two autos are in the room. After a three-second countdown:

- Autos within 32 m of each other (a chain counts) form the group. The HUD shows whether you are in it and how far away the nearest auto is.
- Every 100 m the group drives together pays each auto in it: ₹7 with two autos, up to ₹19 with eight.
- Three photo spots appear as violet markers (Ghanta Ghar, Nadi Kinara, Station Road). Park the whole group inside one for two seconds for a group photo and ₹40 each.
- No passengers wait at the kerb during a convoy. A ride already under way carries on and is paid as usual.
- The host ends it, or the server does when fewer than two autos have been left for 10 seconds. Everyone gets a summary.

For development with hot reload, `npm run dev` starts the server on port 2567 and Vite on port 5173 (Vite picks the next free port if 5173 is taken, and prints it).

Add `?webgl` to the address to force the WebGL 2 renderer instead of WebGPU.

### Controls

| Action | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Accelerate | W or ↑ | Race | Right trigger |
| Brake, then reverse | S or ↓ | Brake | Left trigger |
| Steer | A D or ← → | ◀ ▶ | Left stick |
| Handbrake | Space | Hand | A / Cross |
| Horn | H | Horn | X / Square |
| Headlight | L | Batti | |
| Change camera (chase, close, driver) | C | Camera | |
| Look back | V | | B / Circle |
| Put the auto back on the road | R | Reset | |
| Room sheet: invite code, drivers, convoy | T | Room | |
| Mute | M | Awaaz | |
| Pause menu (graphics, volume, controls) | Esc or P | Ruko | |

The pause menu has one volume slider for everything and four more underneath: vehicle, bumps and coins, bazaar ambience, and passenger voices. The browser remembers them.

### On a phone or tablet

The driving pads appear on any touch screen, and the layout follows the screen:

| Screen | Layout |
|---|---|
| Phone held sideways | Steering under the left thumb, the two pedals under the right, the meter between them. Passengers speak at the top, between the purse and the buttons |
| Phone held upright | Purse and buttons in the top row, the passenger card beside the map, speech and meter just above the pads, five small pads in a row over the steering and pedals. The camera widens so the street stays in view |
| Small tablet held upright (9:16 and the like, 601 to 800 px wide) | The upright phone layout with bigger pads, a bigger map and bigger text. The desktop HUD does not fit this width: its purse, street sign, buttons and messages ran into each other |
| Tablet held upright (over 800 px wide) | The desktop HUD at the top, bigger pads in the bottom corners, and the meter above the pads instead of between them |
| Tablet held sideways | The desktop HUD with the pads added |

A phone is meant to be held upright. When the game starts on a phone it asks the browser for full screen and to keep the screen upright. Android browsers allow that; leaving full screen (the back gesture) releases it again. An iPhone lets a web page do neither, so there the layout follows the phone: turning it re-arranges everything without a reload. Tablets are left alone. Added to a phone's home screen, the game opens full screen and upright by itself (`manifest.webmanifest`).

Every control is at least 44 px on a side. On a phone the game starts on Low or Medium graphics. If the processor cannot keep up it steps down one level by itself and remembers that for the next visit; a level you pick in the pause menu is never changed.

### How a ride works

1. Coloured dots on the minimap are waiting passengers. Stop beside one (within 6 m, under 5 km/h, for one second).
2. A yellow route and beacon show the destination. Stop inside the beacon to drop the passenger.
3. The server works out the fare from the shortest road distance, and the tip and stars from how the passenger felt.

| Passenger | Wants | Hates |
|---|---|---|
| Jaldi Wale Bhaiya | To arrive before the timer runs out | Standing still |
| Neend Kumar | A smooth ride, so he can sleep | Bumps, hard braking, your horn |
| Full Speed Pinky | Speed above 30 km/h | Crawling |
| Mol-Bhav Master | A smooth ride. He starts by offering 60% of the meter and raises it while you drive steadily | Bumps and hard braking, which bring his offer back down (never below half) |
| Confused Chacha | To be driven wherever he says now. He changes the destination once or twice on the way; the fare never goes down | Driving away from where he currently wants to go |
| Bhukkad Bhai | A stop beside a chai, samosa or fruit stall (up to two; stalls show on the minimap while he is aboard) | Arriving hungry |

Every passenger has 58 lines, shown as subtitles and spoken in a synthesised voice of their own. A line is not repeated until five others from the same passenger have been heard, across rides.

## What works today

Everything in this list was run, not assumed. The commands are in [Testing](#testing).

| Area | State | How it was checked |
|---|---|---|
| Purana Bazaar district | 12 named streets, 368 buildings, 64 stalls, signboards, wires, bunting, clock tower, trees; all generated in code | City sanity script (0 overlapping buildings, 0 buildings on roads); screenshots reviewed |
| Classic auto physics | Three-wheel raycast vehicle: acceleration, braking, reverse, handbrake slide, speed-sensitive steering, self-righting, suspension | 11 headless physics tests |
| Rendering | WebGPU with automatic WebGL 2 fallback; four quality tiers; shadows; adaptive resolution; on phones the tier steps down by itself when the processor is too slow | Full ride completed in both renderers; each tier applied in the browser test. Step-down: browser test with the processor slowed 20 times (Medium became Low; a tier the player picked stayed) |
| Traffic | 16 server-run vehicles (taxi, car, scooter, auto, hand cart) with lanes, junction turns, gap keeping and horns | Seen in browser runs; shared by all players from one server simulation |
| Passengers | Six personalities with their own meter, rules, 58 lines each and reactions. Bargaining, changing destinations and snack stops are decided by the server | 37 headless tests run the server's mission rules with no network. Bot test: an honest ride is paid whichever passenger turns up. Browser: one full ride each with Confused Chacha (destination changed twice, fare ₹37 → ₹49 → ₹77), Mol-Bhav Master (meter ₹54, settled at ₹51) and Bhukkad Bhai (two snacks, hunger 63 → 10 → 0); crash test from Phase 4 |
| Fares and rewards | Decided only by the server | Bot test: honest ride is paid; teleport and speed hack earn nothing and are reset |
| Multiplayer | Up to 8 players per room; other autos interpolated with name labels; roster | Two-browser test: movement visible on the other screen within about 1 m. Load test: 8 clients drive at once, 19.4 snapshots a second each, server position within 0.5 m of the truth, 7.6 KB/s download per client |
| Private rooms | Invite code and link, lookup before joining, host role, removing a player, host hand-over | Bot test (17 checks) and browser test with separate browser profiles per player |
| Convoy mode | Group detection, distance bonus, group photo spots, summary; all decided by the server | Bot test (19 checks): driving apart or parking alone on a spot earns nothing. Browser test: two autos drove 111 m together and were paid ₹7 each |
| Reconnection | A dropped connection gets its seat back for 30 s | Bot test and browser test (socket closed on purpose) |
| HUD and menus | Meter, purse, passenger card, convoy card, minimap with route, hints, toasts, pause menu, room sheet, touch controls, layouts for phones held sideways and upright and for tablets | Browser tests press every control. `mobile.mjs`: 139 checks at eight phone and tablet sizes, in a desktop browser imitating a phone: nothing overlaps or leaves the screen with the HUD calm or at its busiest, every control is thumb-sized, driving upright by touch, turning the phone, Hindi and Bangla |
| Languages | English (default), Hinglish, Hindi and Bangla, chosen on the start screen and remembered | Unit tests: every text exists in all four, the passenger lines match one for one, Hindi and Bangla have no Latin letters left. Browser test: switching changes the page at once, survives a reload, and the HUD and pause menu follow. One full ride each in English, Bangla and Hindi with the messages and subtitles read back |
| Audio | Engine, horn, skid, brake squeak, bumps, coins, meter click, stars, other vehicles' horns: all synthesised. Passenger voices are synthesised babble, not speech: each of the six has their own pitch, speed and tone, and the babble follows the syllables of the line. Placed sounds around the bazaar (kettles, frying, hand bells, birds, the clock tower's bell), at most eight at once, chosen by distance. Four volume groups (vehicle, effects, ambience, voices) with sliders in the pause menu. One recording: a real auto-rickshaw starting up, played when the start button is pressed and faded into the synthesised engine once the game is on screen | Audio context confirmed running. Browser test (70 checks): every sound puts signal on its own volume group and on no other; each passenger's voice sounds, stops, and is cut by the next line; turning a group to zero silences it; ambience rises beside a chai or samosa stall and never exceeds eight sources while crossing the city; 50 calls of everything, twice, leave no sound source behind. The ride test fails unless a line was voiced (5 to 9 lines per ride seen). The recording decodes (10.2 s), puts signal on the vehicle volume group and is gone 2.1 s after the hand-over. **Nobody has listened to any of it yet** |

## What is not built yet

- **Nothing is saved.** Coins, XP and rating live in the room and are gone when you leave. The database (Phase 8) is not built.
- **One district, one auto, two modes.** Passenger pickup and Convoy exist. The other four districts, five autos and seven modes are designed in the documents but not built.
- **No lobby screen before the game.** Friends meet in the street itself and the host starts a convoy from the room sheet. A separate waiting room will matter once races exist (Phase 8).
- **No rain, night, or post-processing** (Phase 7). **No recorded voices or music.** Passengers speak in subtitles with a synthesised babble voice. Recorded lines need a voice source that has not been chosen or authorised yet.
- **Pedestrians are decoration.** They walk the footpaths on a shared clock and step back from your auto, but they are not simulated by the server and cannot be hit.
- **No garage, missions, achievements or leaderboards** (Phase 8).

Known rough edges:

- Frame rate has only been measured in headless Brave on an Apple M1 (60 fps at Medium with the production build), and in the same browser imitating a phone: there the game's own work took about 1.0 ms a frame at Low and 1.4 ms at Medium, and it held 60 fps with the processor slowed four times. A phone's graphics chip cannot be imitated this way, so frame rates on real phones and low-end laptops are unknown.
- The feel of the driving and the sound have not been judged by a person. Tests show that they work, not that they are fun. This matters most for the passenger voices and the bazaar ambience: their levels and timing were measured, but nobody has heard whether a kettle sounds like a kettle or whether the mix is pleasant. Left and right placement was not measured at all.
- Mol-Bhav Master rarely pays the whole meter: reaching 100% takes about 29 s of smooth driving, so short rides end below it. Bhukkad Bhai can be dropped before he eats if the only stall you stop at is right at his destination, because dropping takes one second and a snack takes one and a half. Both are tuning numbers in `packages/shared/src/constants.ts` and the mission rules.
- The phone and tablet layouts and the touch controls were checked in a desktop browser imitating a phone, with simulated touches. Nothing has been tried on a real phone: how the pads feel under two thumbs, what a notch or a browser toolbar covers, and iOS Safari are all unverified. The same goes for the full-screen upright start: the test only proves that a phone asks the browser for it and carries on if refused. Whether an Android phone then really stays upright, and what the home-screen icon does, has to be seen on a phone.
- Gamepad support is written but untested: there was no gamepad to test with.
- Multiplayer has only been run on one machine (browser tabs and bots talking to a local server). It has not been tried between two real devices or over the internet, so nothing is known yet about how it feels with real network delay.
- Removing a player blocks that browser, not that person: someone who clears their browser data can come back with the code. Invite-code lookups are limited to 40 a minute per address to slow down guessing; joining itself is not rate-limited yet.
- On the start screen, the start button of "A friend's room" is below the first screen on a phone held sideways and on a small phone held upright (360×640), because the code box takes the room; the page scrolls to it. With the other two choices the button is on the first screen at every size tested.
- Screens narrower or shorter than 360 px (the first iPhone SE) still have overlaps: upright, a ride message over the speech bubble; sideways, the passenger card and the meter over the small pads.
- On a small phone held upright (360×640) the speech bubble sits over your own auto while a passenger talks. The road ahead stays clear.
- The English, Hindi and Bangla wording was written by an AI model and has not been read by a native speaker of Hindi or Bangla. The language can only be changed on the start screen, not from the pause menu.
- While the pause menu or the room sheet is open the auto coasts with no input. The room does not pause.
- The JavaScript for the 3D engine is about 2 MB compressed. The landing page appears first and the engine downloads behind it.

## Testing

```bash
npm run typecheck      # TypeScript, all three packages
npm test               # 90 headless tests: physics, invite codes, convoy grouping, photo spots, passenger rules, languages, reaction clips
npm start              # in one terminal (after npm run build), then in another:
npm run test:bots      # server rules: honest ride, cheater, reconnection, private rooms, convoy (52 checks)
npm run test:load      # 8 clients in one room: snapshot rate, accuracy, bandwidth (11 checks)
npm run test:browser   # real browser: every control, rooms and convoy with up to 3 players, touch, one full ride, sound levels, phone and tablet layouts
npm run test:all       # all of the above
```

One suite of the bot test can be run alone: `npx tsx tools/bot-test.ts convoy` (or `honestRide`, `cheater`, `reconnect`, `privateRooms`).

`test:browser` needs Chrome, Brave, Edge or Chromium installed (set `BROWSER_PATH` if it is somewhere unusual). It saves screenshots in `tools/browser/shots/`. Extra options: `CRASH=1 node tools/browser/ride.mjs` crashes on purpose mid-ride, `PASSENGER=chacha` (or `jaldi`, `neend`, `pinky`, `molbhav`, `bhukkad`) waits for that kind of passenger, `GAME_LANG=bn` (or `hi`, `hinglish`) plays the ride in that language and prints every message and subtitle, `WEBGL=1` forces WebGL 2, `HEADED=1` shows the browser window.

Setup, configuration and deployment are in [docs/07-setup-and-deployment.md](docs/07-setup-and-deployment.md).

## Recorded sound

`apps/client/src/audio/samples/auto-start.mp3` is the only sound file in the game. It is 10 seconds (from 2.8 s to 13.0 s) cut, without re-encoding, from `freesound_community-indian-auto-rickshaw-start-leave-and-approach-23448.mp3`, which the project owner supplied. The file name is the kind Pixabay gives its downloads from the "freesound_community" account; the licence has not been checked here and should be before the game is published. Timing and level of the playback are set in `apps/client/src/audio/ignition.ts`.

## Optional reaction clips (local only)

The game can answer what happens in it (a crash, a pickup, a ride that went badly) with short recorded clips. The clips are **not part of this project**: they are a pack built on one machine from that person's own files, and `apps/client/public/memes/` is in `.gitignore`. A copy of the game without the folder plays exactly as before, with no fifth volume slider.

- `node tools/memes/prepare.mjs [folder]` builds the pack (default folder `~/Music/Meme-MP3`; needs macOS for `afconvert`). It takes the files whose names start with the numbers in `tools/memes/pack.json`, keeps at most 6 seconds of each, cuts without re-encoding, measures a gain that brings them to a similar level, and writes `mNN.mp3` files and `manifest.json`. Run `npm run build` afterwards.
- `tools/memes/pack.json` says which clip may play on which event. Clips are known only by number: what is said in them is written nowhere in the source. To fix a cut, add `"from"` and `"to"` (seconds in the source file) to that clip. To drop a clip, delete its line.
- In the game (`apps/client/src/audio/memes.ts`): one clip at a time, 6 seconds of quiet after each, a chance per event and not a promise, no repeat of the last four clips while another fits. A Bangla player gets Bangla clips first and everyone else Hindi first; each falls back to the other language. Passenger voices are turned down while a clip plays. The pause menu gets a "Meme sounds" slider.
- While the auto is moving, a clip also comes round by itself: the first after 8 seconds of driving, then one every 14 to 24 seconds of driving (the `drive` event). Only the Bangla clips carry that event, so these are Bangla in every game language. A clip for something that just happened goes first.
- `node tools/browser/memes.mjs` checks all of that in a real browser, with or without a pack.

**Before publishing a build that contains the pack:** the clips come from films and from other people's videos. Nobody has checked who owns them or whether they may be used, and `npm run build` copies the folder into `dist/` whenever it exists. Delete `apps/client/public/memes/` and build again for a copy without them.

Not done: nobody has listened to the result. A script cannot tell where the famous line sits in a longer clip, so eleven clips (3, 5, 6, 9, 17, 22, 30, 34, 35, 37, 38) are cut "blind" to their loudest 6 seconds and need checking by ear.

## Plan documents

| # | Document | What it decides |
|---|----------|-----------------|
| 1 | [Architecture](docs/01-architecture.md) | Engine, physics, netcode, backend, database, repo layout |
| 2 | [Game design document](docs/02-game-design-document.md) | Core loop, Masti Nagar, passengers, nine modes, progression, garage |
| 3 | [Visual art direction](docs/03-art-direction.md) | Look, palettes, lighting, weather, quality tiers, asset sourcing |
| 4 | [Vehicle physics design](docs/04-vehicle-physics.md) | Three-wheel model, tuning, rain traction, six auto variants, camera |
| 5 | [Multiplayer architecture](docs/05-multiplayer-architecture.md) | Rooms, invite codes, sync, server validation, reconnection |
| 6 | [Development roadmap](docs/06-roadmap.md) | Nine phases with exit criteria, test method, risks, and current status |
| 7 | [Setup and deployment](docs/07-setup-and-deployment.md) | Install, run, configure, test, deploy |

## Inspection findings

### Current repository

There was no existing project. The working directory was the home folder, which is not a git repository, and a search found no auto-rickshaw project in it. This folder (`~/development/auto-wala`) was created for the game, so there is no existing functionality to preserve.

Development machine: Apple M1, 8 GB RAM, Node 26.14.0, npm 11.21.3, git 2.50.1. pnpm and Docker are not installed. The plan therefore uses npm workspaces and an embedded Postgres (PGlite) for local development.

The M1 with 8 GB is close to a mid-range target device, which makes it a useful performance reference.

### Reference website (baperrasta.com)

Fetched once as converted page text, so scripts and meta tags were not visible. Its engine and asset formats are unknown. Nothing from it is copied. These onboarding ideas are worth learning from:

| Observed on the reference | What Auto Wala does with the idea |
|---|---|
| Play works without logging in; sign-in is optional and only saves progress | Guest-first: a device profile is created silently, account linking comes later |
| Landscape prompt on phones | No prompt: a phone held upright gets a layout of its own |
| Touch buttons can be moved, resized and mirrored; tilt steering is an option | Touch layout editor and left-handed swap (Phase 9) |
| Keyboard, gamepad and touch all supported; a note about keyboards that cannot register three keys at once | Same three inputs; alternate key bindings for handbrake |
| Loading state with a retry button | Loading screen with progress and retry |
| Daily tasks, garage, weekly leaderboard | Same meta-game categories, own design (see GDD) |
| Blocks play in in-app browsers and in two tabs at once | One active session per profile, enforced by the server |

The reference shows no room codes or friends flow. Multiplayer is where Auto Wala differs most.

### Candidate libraries

Versions read from GitHub and npm on 2026-12-29.

| Library | Latest | Licence | Finding |
|---|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) | r188 (2026-12-21) | MIT | `WebGPURenderer` falls back to a WebGL 2 backend by itself and has a `forceWebGL` switch. r188 ships node-based bloom, GTAO, SSR, FXAA/SMAA, TRAA, FSR1 and 3D LUT effects. Code-first, which suits a city built in code. |
| [PlayCanvas engine](https://github.com/playcanvas/engine) | v2.25.0 (2026-12-17) | MIT | WebGPU with WebGL 2 fallback, usable without the cloud editor. Built-in physics is ammo.js; Rapier is listed as an alternative with no official integration. |
| [Rapier](https://github.com/dimforge/rapier) | 0.21.0 (npm) | Apache-2.0 | JS bindings now live in the main repo (`rapier.js` is archived). `DynamicRayCastVehicleController` exists in the 3D bindings with per-wheel steering, engine force, brake, friction and suspension setters. |
| [Colyseus](https://github.com/colyseus/colyseus) | 0.18.12 | MIT | Needs Node 22 or newer. Client package is `@colyseus/sdk` (`colyseus.js` stopped at 0.16). Private rooms via `setPrivate` and `joinById`; reconnection via `onDrop`, `allowReconnection` and `client.reconnect(token)`. |

Compatibility checks that changed the plan:

- The pmndrs `postprocessing` package declares `three < 0.188.0`, so it does not support r188. Post-processing uses three.js's own node effects instead.
- `howler` has had no release since 2.2.4. Audio uses the Web Audio API directly.

### Physics spike

A throwaway script ran Rapier 0.21 in Node with a three-wheel raycast vehicle (one steered front wheel, two driven rear wheels). It settled with all three wheels in contact, accelerated, steered, braked to a stop and reversed while staying upright. One physics step cost about 0.012 ms on the M1. Details are in the [physics design](docs/04-vehicle-physics.md#spike-result).

## Decisions made when the plan was approved

Items 1 to 3 were built as recommended. Items 4 and 5 are still open.

1. **Stack.** Three.js r188 (`WebGPURenderer` and TSL), Rapier 0.21, Colyseus 0.18, React 19, Vite 8, PostgreSQL with PGlite for local development. Recommended as written.
2. **Movement authority.** Each client simulates its own auto and the server validates it and owns all missions, scores and rewards. Recommended. The alternative, full server-side physics, is stricter against cheating but adds input lag and roughly doubles the netcode work.
3. **Art assets.** Start with geometry and textures generated in code, which has no licence risk and loads fast. Add CC0 packs or AI-generated models later only where they clearly improve the look. Recommended.
4. **Hindi voice lines.** Text bubbles ship in Phase 4. Recorded voice in Phase 6 needs a text-to-speech provider or real recordings, which costs credits or time. This choice can wait until Phase 6.
5. **Hosting.** Not needed until Phase 5 is ready to share. A single small Node server plus static hosting is enough.

## What this plan does not promise

- **AAA photorealism.** There is no art team. The target is stylised realism: physically based materials and lighting on clean, deliberately designed geometry. See the art direction.
- **Judgement of feel and sound.** Automated tests can prove that physics, missions and multiplayer work. They cannot tell whether driving feels good or a horn is funny. Those need playtesting after each phase.
- **Cheat-proof racing.** The server validates everything that earns rewards, but a client that simulates its own vehicle can still drive a physically plausible perfect line. The limits are stated in the multiplayer document.
