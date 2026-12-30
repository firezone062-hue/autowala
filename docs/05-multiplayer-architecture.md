# 5. Multiplayer architecture

Up to eight players share one Colyseus room. Each client simulates its own auto; the server validates that movement and is the only authority for traffic, missions, scores and rewards.

## Authority split

| Concern | Authority | Reason |
|---|---|---|
| Own auto's movement | Client, checked by server | Zero input lag; the server rejects impossible motion |
| Other players' autos | Server relays validated states | Clients only interpolate |
| Traffic and pedestrians | Server | Everyone must see the same bus in the same place |
| Passenger spawns, pickups, drops | Server | Prevents invented fares |
| Checkpoints, race order, timers | Server | Uses the server clock only |
| Satisfaction, rating, fare, tip | Server | Computed from validated positions and events |
| XP, coins, unlocks, purchases | Server and database | The client never sends amounts |
| Cosmetics shown on an auto | Server | Checked against the owned inventory |

### Why not full server-side physics

Server physics with client prediction is stricter against cheating. It also makes steering feel delayed unless prediction and correction are done perfectly, and it roughly doubles the netcode work. For a game played mainly in private rooms with friends, validated client movement gives a better feel for less risk.

The upgrade path is open: the physics spike showed Rapier runs in Node at about 0.012 ms per step, so the server can later replay recorded inputs for top leaderboard entries.

## Rooms

| Topic | Design |
|---|---|
| Room class | One `MastiRoom` with a pluggable mode controller |
| Capacity | `maxClients = 8` |
| Private rooms | Created with `setPrivate()`, so matchmaking skips them; joined with `joinById` |
| Invite code | Five characters from an alphabet without look-alikes (no 0, O, 1, I), used as the room id; the lobby shows the code and a share link |
| Public quick play | `joinOrCreate` into open rooms per mode (Phase 8) |
| Solo play | A private one-player room, same code path |
| Host | The creator picks mode and settings; host passes to the next player if they leave |
| Lifecycle | Lobby → countdown → playing → results → lobby |

## Room state

Colyseus sends binary delta patches of this schema to every client.

| State | Fields | Update rate |
|---|---|---|
| Room | mode, phase, server time, round timer, weather, time of day, seed | On change |
| Player | id, name, auto model, cosmetics, connected flag, score, place | On change |
| Player transform | position, yaw, pitch, roll, velocity, steering, flags (brake, lights, horn) | 20 Hz |
| Traffic vehicle | type, position, yaw, speed | 10 Hz, only vehicles near each player |
| Mission | passenger id, personality, pickup, destination, meter values, state | On change |
| Leaderboard | ordered scores for the round | On change |

Positions are quantised to centimetres and angles to 16 bits to keep patches small. Expected download per client with eight players and 30 nearby traffic vehicles is in the range of 8–15 KB/s.

**Measured in Phase 5** (`npm run test:load`, eight clients driving at once, 16 traffic vehicles, WebSocket payload on loopback): 7.6 KB/s download and 0.4 KB/s upload per client, 19.4 snapshots a second, 95% of snapshot gaps under 53 ms, and the server's position for every auto within 0.5 m of the truth at 36 km/h. This is one machine with no real network in between; delay and loss over the internet have not been measured.

Each client receives only the traffic near it, using Colyseus's per-client state views.

## Movement messages

1. The client steps its physics at 60 Hz.
2. Twenty times a second it sends its auto's state with a sequence number and its input bits.
3. The server validates the state (next section) and writes it into the room state.
4. Other clients receive it in the next patch and interpolate.

### Interpolation on other clients

- Remote autos are drawn about 100 ms in the past, between two received states, using position and velocity for a smooth curve.
- If states stop arriving, the auto continues on its last velocity for up to 250 ms, then eases to a stop and shows a "reconnecting" icon.
- Remote autos are kinematic bodies in the local physics world, so bumping a friend pushes your auto and theirs reacts on their own screen.

## Server validation

### Movement

| Check | Rule | On failure |
|---|---|---|
| Speed | No faster than the auto's top speed plus 15% (more on downhill) | State rejected, last valid state kept |
| Acceleration | Speed change per update within the auto's limits, except after a detected collision | Rejected |
| Teleport | Distance moved must fit elapsed time | Rejected; three strikes forces a position reset |
| World bounds | Inside the map and above ground | Reset to nearest road |
| Update rate | No more than 30 updates per second | Extra messages dropped |
| Time | Sequence numbers must increase; the client clock is never trusted | Dropped |

### Actions

| Action | Server rule |
|---|---|
| Pick up a passenger | Auto within 6 m, speed under 5 km/h for 1 s, passenger not taken, seat free |
| Drop a passenger | Same stop rule at the destination marker |
| Food stall stop | Stopped inside the stall zone for 3 s |
| Checkpoint | Passed in order, and no sooner than the fastest physically possible time from the previous one |
| Race finish | All checkpoints valid; finish time taken from the server clock |
| Traffic bump | Server detects overlap between the player's validated position and server-owned traffic |
| Parking | Final position and angle inside the bay; cone hits reported by client and cross-checked against the path |
| Parcel delivery | Stop rule at the address; fragile score from validated bump events |
| Garage purchase | Price and ownership checked in a database transaction |

Every message is validated against a schema, so malformed data is dropped before any game logic runs.

### Rewards

- The server computes fare from the shortest route length in the shared road graph, not from the distance the client claims to have driven.
- Rewards are written once per mission id. A repeated or replayed message cannot pay twice.
- The client only ever receives the new totals.

### Stated limits

A client that simulates its own auto can still cheat inside physical limits, for example with a script that drives a perfect line or ignores local collisions with walls. The server cannot see client-side walls without running physics. Mitigations in this plan are the movement checks above, checkpoint minimum times and server-detected traffic bumps. Public leaderboards should be treated as friendly, not as an e-sport ladder, until server replay is added.

## Traffic simulation

Traffic runs on the server as simple agents on the shared road graph: each follows a lane, keeps a gap, obeys signals and yields to anything in front, including players. There is no physics, so hundreds of agents cost little.

- Agents exist only near players; they spawn and despawn out of sight.
- Honking makes agents ahead pull aside when there is room.
- Clients draw traffic with the same interpolation as remote players and treat it as kinematic bodies for local collisions.

## Reconnection

| Step | Behaviour |
|---|---|
| Connection drops | Server `onDrop` calls `allowReconnection(client, 30)`; the player's slot, score and passenger are held for 30 s |
| Other players see | The auto slows to a stop with hazard lights and a "reconnecting" badge |
| Client | Keeps the `reconnectionToken`; retries `client.reconnect(token)` with backoff at 1, 2, 4 and 8 s |
| Success | State resyncs; the player continues from the held position |
| Timeout | The slot is freed; a passenger on board returns to the pool |
| Rejoin after timeout | Entering the invite code again restores the same profile's score for the current round if the round is still running |
| Page refresh | The token is kept in session storage, so a refresh reconnects instead of joining fresh |

Races do not pause for a dropped player. Convoy and free drive simply wait.

## Leaderboards

| Board | Scope | Storage |
|---|---|---|
| Room | Current round | Room state |
| Friends session | All rounds since the room opened | Room state |
| Global per mode | Daily, weekly, all-time | PostgreSQL, best score per player and period |

Periods roll over on the server clock at midnight IST. Only server-validated results are inserted.

## REST API

| Route | Purpose |
|---|---|
| `POST /auth/guest` | Create or resume a guest profile, return a signed token |
| `GET /profile` | Level, XP, coins, rating, inventory, loadouts |
| `POST /garage/purchase` | Buy an item |
| `POST /garage/loadout` | Save customisation |
| `GET /missions` | Today's daily and this week's challenges with progress |
| `GET /leaderboards/:mode/:period` | Top entries and the caller's rank |

The room join request carries the same token, so the server knows which profile each connection belongs to. One profile can be in one room at a time.

## Abuse and safety

- Names and number plates pass a filter; the host can remove a player from a private room.
- There is no free-text chat at launch. Players communicate with horn patterns and a wheel of preset phrases, which keeps rooms family-friendly.
- Per-connection rate limits apply to every message type.

## Tests

| Test | Method |
|---|---|
| Eight clients join by code, drive, and see each other | Headless bot clients against a real server |
| Validation rejects speed hacks and teleports | Bots send illegal states; server state must not change |
| Rewards cannot be duplicated | Bots replay a mission result message |
| Reconnection | Bot drops its socket mid-mission and reconnects with the token |
| Bandwidth | Measured per client with eight bots and full traffic |
| Latency feel | Two real browsers with added artificial delay of 150 ms |

## As built in Phase 5

What the code does today, where it is more specific than the plan above.

### Rooms

| Topic | As built |
|---|---|
| Quick play | `joinOrCreate`. Matchmaking fills a public room to 8, then opens another |
| Private room | `create` with `private: true`. The server calls `setPrivate()`, so matchmaking never offers it |
| Invite code | The room id itself. A new code is checked against live rooms before it is used. Every room has one, public rooms too |
| Joining by code | `joinById`. A room that is full is locked by Colyseus and refuses the join |
| Lookup | `GET /api/rooms/:code` answers `{ exists, players, max, private, full }`, so the start screen can refuse a wrong code before the 3D engine is loaded. 40 lookups a minute per address |
| Invite link | `?room=CODE` on the game's address. The start screen opens on the join form with the code filled in |
| Host | The first player. Stored as `hostNid` in room state. On leaving, the role goes to the connected player with the lowest number, and everyone is told |
| Removing a player | Host only, private rooms only, checked on the server. The socket is closed with code 4100, the seat is not held for a reconnect, and that browser's install id is refused by `onAuth` (error 4101) for the life of the room |
| Install id | A random id kept in the browser's local storage and sent on join. It is used only for the rule above. It is not an account and can be reset by clearing browser data |

### Convoy

Convoy is a layer over free drive, run by `apps/server/src/modes/convoy.ts`.

1. The host sends `convoy_start`. The server needs two connected players, closes the passenger stand and counts down three seconds.
2. Every tick the server takes the validated positions of connected players and finds the largest set of autos linked by gaps of 32 m or less (`largestGroup` in the shared package). That set, if it has at least two autos, is the group.
3. The average distance the group's autos moved in the tick is added to the convoy distance, but only while that average is at least 2.5 m/s. One tick of movement is capped, so a forced reset is not counted as driving.
4. Each 100 m pays every auto that is in the group at that moment `3 + 2 × group size` coins.
5. A photo spot is taken when the whole group has been inside its 16 m radius and below 5 km/h for two seconds. It pays 40 coins to each auto in the group, once per convoy.
6. The host sends `convoy_end`, or the server ends the convoy after 10 seconds with fewer than two autos. Every player receives the distance, the photo count and what the convoy paid them.

Nothing in these steps reads a claim from a client. The client only sends `convoy_start` and `convoy_end`, and the server ignores both unless the sender is the host.

### Not covered yet

- No test between two real devices or over the internet.
- Joining by code is not rate-limited (the lookup is). Codes have about 33 million combinations.
- A player whose connection has dropped keeps the host role for the 30 seconds their seat is held.
