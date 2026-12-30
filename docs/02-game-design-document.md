# 2. Game design document

**Title:** Auto Wala – Crazy Indian Traffic
**Tagline:** Meter Down, Masti On!
**Genre:** Open-world arcade driving with comedy passenger missions, solo or 2–8 players
**Platform:** Desktop and mobile browsers
**Audience:** Everyone. Family-friendly, no abusive language, no vulgar jokes, no mocking of any community.

## Pillars

1. **The auto is the star.** Small, tippy, loud and lovable. Driving it is fun before any mission starts.
2. **Passengers are the comedy.** Every ride is a short story with a personality, a demand and a punchline.
3. **Friends make it chaos.** Anything you can do alone is funnier in a room of eight.
4. **Thirty seconds to fun.** No login, no tutorial wall, two clicks from landing page to driving.

## Core loop

1. Cruise Masti Nagar and spot a waving passenger.
2. Stop beside them. They reveal a personality and a destination.
3. Drive there while meeting their demand: fast, gentle, with a snack stop, or wherever they change their mind to.
4. Drop them. Receive a fare, a tip and a star rating.
5. Spend coins in the garage, gain XP, unlock autos, districts' side streets and harder rides.

One ride lasts 60 to 150 seconds. A session of ten minutes always produces a result worth keeping.

## First session

| Step | What the player sees |
|---|---|
| 1 | Landing page with a large "Chalo!" button. No login. |
| 2 | A name field pre-filled with a funny random name, such as "Pappu Pilot 42". |
| 3 | The auto is already idling on a Purana Bazaar street. Control hints fade in. |
| 4 | The first passenger waves 40 m ahead. A marker pulses. |
| 5 | After the first drop: fare, tip, stars, and the multiplayer button glows with "Doston ko bulao". |

## Masti Nagar

One connected map of roughly 1.6 km by 1.4 km. Districts join without loading screens. All place names, shop signs and number plates are fictional.

| District | Brief | Roads | Landmarks | Driving character |
|---|---|---|---|---|
| **Purana Bazaar** | Old Kolkata-inspired | Narrow lanes, tram-width main road, blind corners | Chai stalls, sweet shops, book market, clock tower, hanging wires, yellow taxis | Slow, dense, technical |
| **Naya Nagar** | Modern city | Four-lane avenues, signalled junctions, roundabout | Mall, apartment towers, petrol pump, multi-level parking | Fast, traffic lights matter |
| **Hariyali Gaon** | Village road | Mud tracks, single-lane tar road, small bridges | Paddy fields, pond, haat market, mud houses, tube well | Bumpy, low grip, livestock crossings |
| **Masti Expressway** | Highway | Long dual carriageway looping north | Dhabas, fuel station, toll gate, roadside tyre shops | Top speed, trucks and buses |
| **Barsaat Ghat** | Monsoon district | Riverside promenade, flooded underpass, wet market streets | Ghat steps, bridge, neon signs, umbrella stalls | Always raining, slippery, best at night |

Barsaat Ghat sits under a permanent cloud bank, so it is always wet. Everywhere else has a day and night cycle and occasional rain.

**Hidden streets.** Each district has shortcuts and secrets: a lane behind the book market, a rooftop ramp in the parking structure, a field path that skips the bridge. Finding them earns XP once and saves time forever.

**City life.** Traffic of autos, taxis, buses, scooters, cycles, handcarts and the occasional cow. Pedestrians walk footpaths and cross at their own risk. Vendors call out. Nobody can be hurt: pedestrians jump aside with a comic yelp and vehicles only bump.

## Passengers

Six personalities ship first. Each has its own demand, its own meter on the HUD and its own lines.

| Personality | Demand | Meter | What pleases them | What annoys them |
|---|---|---|---|---|
| **Jaldi Wale** (impatient) | Beat the clock | Countdown | Arriving early, clever shortcuts | Stops, traffic jams, slow driving |
| **Mol-Bhav Master** (bargainer) | Haggle before the ride | Fare offer | A smooth ride restores the tip | Refusing to budge, bumps |
| **Confused Chacha** (confused) | Destination changes once or twice | Route marker | Quick, calm re-routing | U-turns that hit things |
| **Neend Kumar** (sleepy) | Do not wake them | Sleep bar | Gentle braking, no horn, smooth corners | Horn, hard braking, collisions, speed breakers |
| **Bhukkad Bhai** (foodie) | Stop at a food stall on the way | Hunger | Stopping at the stall, an optional second stall | Skipping the snack |
| **Full Speed Pinky** (overexcited) | Go fast | Thrill bar | Speed, near misses, small jumps | Driving slowly, crashing |

Four more arrive in Phase 8: Dadi with shopping bags (fragile cargo), a baraat band (three passengers, music plays), an exam-day student (strict timer and a forgotten admit card) and a tourist (photo stops).

### Sample original lines

Lines are short Hinglish, written for this game; the client shows them in the player's language (English, Hinglish, Hindi or Bangla). Each personality gets at least eight lines per moment (greeting, mid-ride, complaint, praise, arrival) so repeats are rare.

| Personality | Greeting | Mid-ride | Arrival |
|---|---|---|---|
| Jaldi Wale | "Bhaiya, jaldi chalo! Train chhoot jayegi!" | "Signal ko bolo main late hoon!" | "Waah, time se pehle! Aap toh pilot ho!" |
| Mol-Bhav Master | "Meter se nahi, thoda kam mein chalo!" | "Itna smooth chalaoge toh tip deni padegi..." | "Theek hai, theek hai, yeh lo. Chillar rakh lo." |
| Confused Chacha | "Bhaiya, yeh road kahan jaata hai?" | "Arre ruko! Station nahi, bazaar jaana tha!" | "Yahi toh tha! Shayad." |
| Neend Kumar | "Bas pahunchne par utha dena..." | "Zzz... mummy, paanch minute aur..." | "Pahunch gaye? Sapne mein bhi auto hi tha." |
| Bhukkad Bhai | "Raste mein ek samosa shop rok dena!" | "Khushboo aa rahi hai... wahi rok do!" | "Pet bhi khush, main bhi khush!" |
| Full Speed Pinky | "Bhaiya, aaj toh full speed mein chalo!" | "Yahoo! Ek baar aur horn bajao!" | "Dobara! Dobara! Kal bhi aap hi aana!" |

Collision reactions are harmless and silly: "Arre arre arre!", "Sambhal ke, bhaiya!", "Meri chai gir gayi!"

### Satisfaction, rating, fare and tip

All four are computed by the server from validated driving data.

- **Satisfaction** starts at 70 out of 100 and moves with events.

| Event | Change |
|---|---|
| Personality demand met (per check) | +3 to +15 |
| Smooth minute with no hard braking | +2 |
| Collision | −6 to −12 by impact speed |
| Demand failed (late, woke up, skipped stall) | −10 to −25 |
| Hidden shortcut used | +5 |

- **Rating** is satisfaction mapped to 1–5 stars in steps of 20.
- **Fare** is a base of 20 coins plus 12 coins per 100 m of the shortest route. Driving in circles does not raise the fare.
- **Tip** is the fare multiplied by (satisfaction − 50) / 100 when satisfaction is above 50. A perfect ride tips 50%.
- **Streak.** Consecutive 4- and 5-star rides build a multiplier up to 1.5×. A ride under 3 stars resets it.

## Game modes

Every mode is playable alone unless noted, and every score is validated by the server.

| Mode | Goal | Ends when | Players |
|---|---|---|---|
| **Free Drive** | Explore, find secrets, no pressure | Player leaves | 1–8 |
| **Passenger Pickup** | Chain rides for the best earnings | Shift timer of 5 minutes runs out, or endless | 1 |
| **Crazy Race** | Checkpoint race through live traffic | All finish or 60 s after the winner | 2–8, or solo against ghosts |
| **Traffic Challenge** | Cross a jammed route with the fewest bumps | Route complete; three bumps in hard mode ends it | 1–8, scored separately |
| **Parking Master** | Park in tight bays without touching cones | Level complete; 20 hand-made levels | 1 |
| **Monsoon Madness** | Timed runs in Barsaat Ghat with flooding and low grip | Timer or route complete | 1–8 |
| **Delivery** | Carry parcels across town before the timer; fragile ones dislike bumps | All parcels delivered or time out | 1–8 |
| **Multiplayer Convoy** | Drive together; bonus for staying in formation, group photo spots | Host ends it | 2–8 |
| **Passenger Chaos** | Shared pool of passengers with random twists; race friends to them or relay them | Round timer of 4 minutes | 2–8 |

Passenger Chaos twists include: a passenger who must be handed to a friend's auto halfway, two passengers swapping destinations, a "double fare" passenger everyone can see, and a sudden downpour.

## Controls

| Action | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Accelerate | W or Up | Right pedal | Right trigger |
| Brake and reverse | S or Down | Left pedal | Left trigger |
| Steer | A/D or Left/Right | Left stick, or tilt | Left stick |
| Handbrake | Space or Right Shift | Button | A |
| Horn | H | Button | X |
| Headlights | L | Button | Y |
| Camera | C | Button | Right stick click |
| Look back | V | Swipe down | B |
| Reset auto | R | Button in pause menu | Back |
| Pause | Esc | Button | Start |

Touch controls can be moved, resized and mirrored for left-handed play.

## HUD and screens

- **HUD:** speed, meter (fare so far), passenger portrait with their meter, speech bubble, minimap with route, coins, mode timer.
- **Screens:** landing, main menu, mode select, multiplayer lobby with invite code, garage, missions and achievements, leaderboards, settings (graphics, audio, controls, language).
- **Rule:** no button appears until the feature behind it works.

## Progression

| System | Design |
|---|---|
| **XP and levels** | Level n needs 100 × n^1.5 XP. XP comes from ratings, discoveries and first-time feats, not from raw time played. |
| **Coins** | Earned from fares, tips, races and missions. Spent in the garage. Not purchasable with real money. |
| **Driver rating** | Rolling average of the last 50 rides. High-rated drivers attract higher-paying passengers. |
| **Daily missions** | Three per day from a server-seeded list, reset at midnight IST. Example: "Deliver a sleeping passenger without waking them." |
| **Weekly challenges** | Three per week, larger and skill-based. Example: "Win a Crazy Race without using the handbrake." |
| **Achievements** | About 30, for skill and curiosity. Example: "Chai Break – stop at every tea stall in Purana Bazaar." |
| **Leaderboards** | Per mode, daily, weekly and all-time, plus a friends-room board. |
| **Seasonal events** | Server-dated themes with cosmetic rewards: Holi colours in March, Monsoon Mela in July–August, festival lights in October–November. |

**Against grinding.** There are no energy timers, no loot boxes and no pay-to-skip. The biggest rewards come from doing something well once, such as a first 5-star ride with each personality.

## Autos and unlocks

| Auto | Unlock | Character |
|---|---|---|
| Classic green-and-yellow | Start | Balanced all-rounder |
| Kolkata-inspired | Level 3 | Narrow and nimble for old-town lanes |
| Modern electric | Level 6 | Silent, instant torque, strong acceleration |
| Vintage | Level 10 | Slow, bouncy, earns bonus tips for charm |
| Racing | Level 15 | Fastest, twitchy, low comfort |
| Customised premium | Level 20 | Smoothest ride, underglow lights, sound system |

Handling numbers are in the physics design.

## Garage

Eleven slots, all visible on the auto in the world and to other players: body paint, roof colour, wheels, headlights, interior trim, seat covers, mirrors, stickers, horn, decorative lights and number plate text.

Items come from coins, levels, achievements and events. Stickers and plates use original art and a fictional plate format ("MN 07 AW 1234"). Plate text passes the same filter as player names.

## Audio design

| Layer | Content |
|---|---|
| Vehicle | Two-stroke style engine that follows revs and load, per-auto horn, brake squeak, tyre skid, rattles on bumps |
| Passenger | Voice lines with a speech bubble; a line never repeats within its last five, and each speaker has a cooldown |
| World | Positional sources: tea stall chatter and kettle, vendors' calls, temple bell, birds in the village, rain, highway rumble |
| UI | Meter click, coin jingle, star chimes |

All sounds are original or synthesised. No film dialogue and no film music.

## Content rules

- No gaali, insults or adult humour, in text or voice.
- Humour comes from situations and personalities, never from religion, caste, region, gender, body or disability.
- No real brands, political symbols or real vehicle makers' names.
- Player-entered text (names, plates) is filtered and can be reported in rooms.
