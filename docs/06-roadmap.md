# 6. Development roadmap

Nine phases, in the order of the brief. The game runs at the end of every phase, and a phase is finished only when its exit criteria pass.

## Status on 2026-12-30

| Phase | State | Notes |
|---|---|---|
| 1. Architecture | Done | Monorepo, client, server, shared package, tests |
| 2. One street | Done, look awaits your review | Whole Purana Bazaar district (330 m square) rather than one street. Frame rate measured only in headless Brave on the M1: 60 fps at Medium |
| 3. One auto | Done, feel awaits your playtest | 11 physics tests pass. Keyboard and touch tested in a browser; gamepad code is written but **not tested** (no gamepad available) |
| 4. Traffic and passengers | Done | Pedestrians are client-side decoration, not server-run as first planned: they never affect scoring, so simulating them on the server would cost bandwidth for nothing |
| 5. Multiplayer | Done on one machine, awaits a test between real devices | Public and private rooms, invite code and link, host role, removing a player, Convoy mode, reconnection. Eight-client load test: 19.4 snapshots a second, 7.6 KB/s download per client. **Not done:** a test between two real devices or over the internet (it needs you and a second device) |
| 6. Dialogue and sound | Done except recorded voices, awaits your listening test | All six personalities, 58 lines each, none repeated within five plays for the same passenger. Passenger voices are synthesised babble that follows the subtitle, one voice per personality; they are **not recorded speech**, which still needs a voice source (the ElevenLabs connector is not authorised). Placed bazaar sounds (kettles, frying, hand bells, birds, the clock tower), four volume groups with their own sliders, subtitles always shown. **Not done:** nobody has listened to any of it; left and right placement is unmeasured |
| 7–8 | Not started | |
| 9. Test and optimise | One part done early, at your request: phone and tablet layouts | Layouts for a phone held sideways, a phone held upright, and a tablet; 44 px controls; the camera widens upright; graphics step down by themselves on a slow processor. A phone starts full screen and upright where the browser allows it. 139 browser checks at eight screen sizes, all in a desktop browser imitating a phone. **Not done:** a test on a real phone, the touch layout editor, loading and memory work, the deployment test |

Four things were built differently from the plan documents, all on purpose:

- Auto and traffic positions travel in a compact 20 Hz snapshot message instead of the Colyseus state schema. The schema carries only slow-changing data (players, waiting passengers, ride details). This keeps bandwidth low and interpolation simple.
- The database is not there yet. Rewards are granted by the server but kept only in room memory.
- There is no separate lobby screen. Players drop straight into the street, and the room sheet (invite code, drivers, convoy controls) does the lobby's job. The planned cycle of lobby, countdown, play and results exists for Convoy as free drive, countdown, convoy and summary. A waiting room becomes worth building when races arrive in Phase 8.
- Passenger voices are synthesised in the browser, not recorded or generated clips. Each personality has its own pitch, speed and tone, and the babble follows the syllables and punctuation of the subtitle. It costs no download. It is shaped by the Hinglish line the server sends, so a passenger sounds the same whichever language the subtitles are shown in. Recorded lines can replace it later behind the same `speak()` call.

## Phases

| Phase | Builds | Exit criteria | How it is verified |
|---|---|---|---|
| **1. Architecture** | This plan; monorepo scaffold; client, server and shared packages build; empty room connects | `npm run dev` starts client and server; a browser tab joins a room; lint and tests run | Automated smoke test |
| **2. One street** | A 300 m by 300 m slice of Purana Bazaar: roads, modular buildings, stalls, wires, props, sky, day lighting, quality tiers | Free camera fly-through holds 60 FPS on the M1 at High; first view loads in under 5 s locally | Frame-time capture, screenshots, your review of the look |
| **3. One auto** | Classic auto with full driving physics, chase camera, keyboard, touch and gamepad input, lights, horn, engine sound | All physics tests in the physics design pass; the auto drives, brakes, reverses, handbrakes and resets | Headless physics tests, browser smoke test, your playtest for feel |
| **4. Traffic and passengers** | Server-run traffic and pedestrians; three passenger personalities; pickup and drop; satisfaction, fare, tip, rating with speech bubbles; HUD and minimap | A full ride can be completed and paid; rewards exist only when the server validated them | Bot client completes a ride; bot that cheats is rejected |
| **5. Multiplayer** | Private rooms, invite codes, names, synced autos, shared traffic, Free Drive and Convoy for 2–8, reconnection | Eight clients drive together; a dropped client returns within 30 s with its state | Eight-bot test, two real browsers, bandwidth measurement |
| **6. Dialogue and sound** | All six personalities with full line sets; voice clips; positional ambience; collision reactions; cooldowns | No line repeats within five plays; every sound has a volume control; subtitles always shown | Automated repeat test, your listening test |
| **7. Weather and polish** | Rain, puddles, splashes, wet reflections, fog, day and night cycle, bloom, colour grading; Barsaat Ghat | Wet grip changes match the physics table; all four quality tiers work | Physics tests, screenshots per tier, frame-time capture |
| **8. Progression, garage, modes** | Profiles in the database; XP, coins, levels; garage with eleven slots; daily and weekly missions; achievements; leaderboards; remaining modes and districts; five more autos | Every mode in the GDD can be started and finished; every menu button works | Bot run through each mode, UI click-through test |
| **9. Test and optimise** | Mobile tuning, adaptive resolution, loading and streaming, memory checks, touch layout editor, deployment guide | Performance targets in the art direction are met or the gap is reported; setup and deployment documented | Measurements on real devices, your phone test |

### Note on ordering

The server room is connected from Phase 1, not Phase 5. Passenger missions in Phase 4 are validated by the server from their first version, so nothing has to be rewritten to become "real" later. Phase 5 adds more players to a path that already exists.

## First playable prototype

After approval, the first milestone is Phases 1 to 4 on one street: drive the classic auto through Purana Bazaar traffic, pick up three kinds of passenger and get paid by the server. Phase 5 follows directly, so friends can join by invite code.

## Scope by size

| Phase | Relative size | Largest unknown |
|---|---|---|
| 1 | Small | None |
| 2 | Large | How good generated buildings look |
| 3 | Medium | Driving feel, which needs playtesting |
| 4 | Large | Traffic behaviour at junctions |
| 5 | Medium | Smoothness under real network delay |
| 6 | Medium | Voice source and quality |
| 7 | Medium | Reflection cost on mobile |
| 8 | Very large | Content volume: five districts, nine modes, six autos |
| 9 | Medium | Low-end Android performance |

No calendar dates are given. Each phase is delivered as a runnable build with a short test report.

## Risks

| Risk | Effect | Response |
|---|---|---|
| Generated art looks plain | Fails the "premium" goal | Invest early in the building kit and lighting; upgrade hero assets with CC0 or generated models |
| WebGL 2 fallback is slow on phones | Low frame rate on older devices | Measure in Phase 2; keep the renderer behind one module; compatibility switch |
| Driving feel is wrong | The core of the game is not fun | Data-driven tuning files and a live tuning panel in development builds |
| Scope of Phase 8 | Long gap without a finished-feeling game | Ship modes one at a time, each behind a working button |
| Voice lines | Cost, or robotic delivery | Subtitles always on; choose the provider in Phase 6; lines stay short |
| Cheating in public boards | Unfair leaderboards | Server validation now; input replay for top scores later |
| 8 GB development machine | Slow builds, limited testing of Ultra | Keep bundles split; test Ultra on a stronger device if available |

## What needs you

| When | Needed |
|---|---|
| Now | Approval of the stack and the authority model |
| After Phases 2 and 3 | A few minutes of playtesting for look and feel |
| Phase 5 | A second device or a friend for a real multiplayer test |
| Phase 6 | Choice of voice source |
| Phase 9 | A test on your phone, and a hosting choice |

## Working rules

- Every phase ends with a runnable game and a list of what was tested and how.
- No button is added to the UI before the feature behind it works.
- Nothing is called done on the strength of code alone; it must be seen running.
- All fictional names, signs and designs are original. Third-party assets are listed with their licences.
