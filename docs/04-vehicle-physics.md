# 4. Vehicle physics design

The auto is a Rapier rigid body driven by a three-wheel raycast vehicle controller, with arcade assists layered on top so it feels lively and forgiving instead of realistic and frustrating.

## Model

| Part | Design |
|---|---|
| Chassis | One dynamic rigid body, about 420 kg with driver, compound collider (lower body box and roof box) |
| Wheels | Three ray casts: one steered front wheel on the centre line, two driven rear wheels |
| Controller | Rapier `DynamicRayCastVehicleController` |
| Step | Fixed 60 Hz with an accumulator; rendering interpolates between steps |
| World colliders | Simple boxes and height fields per 64 m cell, loaded with the cell |
| Other vehicles | Kinematic bodies that the player's auto collides with |

A raycast vehicle does not simulate wheel bodies. Each wheel is a ray with a spring. This is stable, fast and standard for arcade driving.

## Spike result

A throwaway Node script tested the idea on 2026-12-29 with Rapier 0.21 and untuned values.

| Test | Result |
|---|---|
| Drop and settle for 2 s | All three wheels in contact, chassis level |
| Throttle for 6 s | Drove straight, stayed level |
| Steer 0.35 rad under power for 2 s | Turned, stayed upright (up-vector 0.999) |
| Brake for 3 s | Stopped (0.1 km/h) |
| Reverse for 3 s | Reversed in a straight line |
| Cost | About 0.012 ms per physics step on an Apple M1 |

What the spike says about tuning:

- **Too fast.** The test forces reached about 92 km/h in 6 seconds. The real auto needs a torque curve and a speed cap.
- **Too stable.** It cornered flat at over 100 km/h. The charm of an auto is its wobble, so lean has to be added on purpose.
- **Sign convention.** The controller's reported speed was negative while the auto moved forward with this axle setup. The forward axis must be fixed once and covered by a test.

## Tuning targets (classic auto)

| Parameter | Value in the prototype | Effect |
|---|---|---|
| Top speed | 55 km/h | Cap enforced by the torque curve |
| 0–40 km/h | 4.75 s measured | Peppy, not sporty |
| Reverse top speed | 15 km/h | |
| Max steering angle | 0.72 rad at rest, 0.14 rad at top speed, linear in between | Turning circle 5.3 m measured at 12 km/h; calm at speed |
| Suspension rest length | 0.25 m | |
| Suspension stiffness | 28 | Soft and bouncy |
| Suspension damping (compression / relaxation) | 2.6 / 3.2 | Settles in about one bounce |
| Suspension travel | 0.18 m | Soaks up speed breakers |
| Forward friction slip | 0.51 dry, multiplied by surface grip | Low enough that braking is limited by the tyres, so wet roads really do lengthen stops |
| Side friction stiffness | 1.0 front, 0.85 rear | Slight tail-happy feel |
| Drive force | 1200, falling with speed as 1 − (v / 1.075·top)³ | Top speed 54.6 km/h measured |
| Brake force | 60 per wheel | From 40 km/h: 11.4 m dry, 15.6 m wet (grip 0.7), 23.3 m in a puddle (grip 0.45), measured |
| Centre of mass | 0.15 m below collider centre | Resists rollover |

These are the values in `packages/shared/src/constants.ts` after tuning against the headless tests in `apps/client/test/autoPhysics.test.ts`. The first guesses (steering 0.60 rad, friction slip 1.6, brake 40, drive 1650) made the auto too quick, too wide in turns, and barely affected by wet roads, so they were changed. Wet surfaces exist in the physics and its tests; rain itself arrives in Phase 7.

## Drive model

- **Throttle** maps to engine force on the rear wheels through a torque curve that tapers to zero at top speed.
- **Engine braking** slows the auto gently when the throttle is released.
- **Brake** applies to all three wheels, biased to the rear. Holding brake at a stop engages reverse after 0.25 s.
- **Fake gears** exist only for sound: the revs rise and drop at three shift points.
- **Electric auto** has no shift points and gives full torque from rest.

## Steering and stability assists

| Assist | What it does |
|---|---|
| Speed-sensitive steering | Reduces maximum angle as speed rises |
| Steering smoothing | Eases keyboard input in over 0.12 s; analogue input passes through |
| Counter-steer help | Adds a little yaw damping when the rear slides |
| Anti-flip | Applies a righting torque once roll passes 35°, so two-wheel moments recover |
| Visual lean | The body mesh rolls and pitches more than the physics body, selling weight transfer |
| Air control | Tiny pitch and roll correction while airborne, so jumps land on wheels |
| Auto reset | If upside down or stuck for 2 s, the auto is placed back on the road with a short fade |

A real rollover remains possible in one case: hitting a kerb sideways at high speed. It is rare, funny and recovers by itself.

## Handbrake

Holding the handbrake locks the rear wheels and cuts rear side grip to 35%. The tail slides out, which makes tight lane turns and parking easier. Releasing it restores grip over 0.3 s so the auto does not snap.

## Surfaces and rain

Each wheel's ray reports the surface it touches. Grip values multiply the dry friction.

| Surface | Grip | Extra |
|---|---|---|
| Dry tar | 1.00 | |
| Wet tar | 0.70 | Longer braking, earlier slides |
| Puddle | 0.45 | Drag at speed; aquaplaning above 40 km/h loosens steering for a moment |
| Mud track | 0.65 | More rolling resistance, ruts tug the steering |
| Grass or field | 0.55 | Strong rolling resistance |
| Painted markings when wet | 0.55 | A small real-world touch on zebra crossings |
| Tram track (wet) | 0.50 | Purana Bazaar hazard |

Rain intensity blends between the dry and wet values, so grip fades as a shower builds.

## Collisions

- Continuous collision detection is enabled on the chassis so it cannot tunnel through thin walls.
- Impact strength is read from contact forces and drives sound, camera shake, sparks and passenger reactions.
- Collisions never deal damage that ends a run. The cost is lost speed, lost passenger satisfaction and a dent decal that fades.
- Pedestrians are not physical obstacles. They step or jump aside before contact.

## Six autos

| Auto | Mass | Top speed | 0–40 km/h | Grip | Comfort | Quirk |
|---|---|---|---|---|---|---|
| Classic green-and-yellow | 420 kg | 55 km/h | 5.0 s | 1.00 | Medium | The baseline |
| Kolkata-inspired | 390 kg | 50 km/h | 4.8 s | 1.05 | Medium | Narrower body, tightest turning circle |
| Modern electric | 460 kg | 60 km/h | 3.6 s | 1.05 | High | Silent, instant torque, regenerative braking |
| Vintage | 440 kg | 45 km/h | 6.5 s | 0.90 | Low, bouncy | Backfires; passengers tip extra for charm |
| Racing | 360 kg | 85 km/h | 3.0 s | 1.20 | Very low | Twitchy; sleepy passengers wake easily |
| Customised premium | 480 kg | 65 km/h | 4.2 s | 1.10 | Very high | Softest suspension, underglow lights |

Comfort scales how strongly bumps and braking affect passenger satisfaction.

## Lights and horn

| Feature | Behaviour |
|---|---|
| Headlights | Toggle; come on automatically at dusk and in rain; real spotlights on the player's auto |
| Brake lights | Emissive, lit whenever the brake is held |
| Reverse lamp | Lit in reverse, with a beeper on the electric auto |
| Indicators | Blink automatically during sharp steering at low speed |
| Horn | Per-auto sound; traffic and pedestrians ahead react by moving aside; wakes sleeping passengers |

## Sound hooks

The physics publishes these values every step for the audio system: engine revs, throttle, speed, per-wheel slip, suspension compression speed, surface type and impact force.

## Camera

| Camera | Behaviour |
|---|---|
| Chase (default) | Spring arm behind and above; looks slightly into corners; field of view widens with speed; pulls in when a wall would block the view |
| Close chase | Lower and tighter for lanes and parking |
| Driver seat | Handlebar and windscreen frame visible; passenger visible in the mirror |
| Top-down | For Parking Master |
| Look back | Held, for checking who is chasing you |

## Network use

The physics runs only for the local player's auto. Other players' autos are kinematic bodies moved by interpolated network states, so the local auto can bump them without disagreement over who simulates what. Details are in the multiplayer document.

## Tests

| Test | Method |
|---|---|
| Straight-line speed and braking distance per auto | Headless Rapier run in Node, values checked against the table above |
| Stability | Slalom script must not roll over below 45 km/h |
| Grip changes | Braking distance on wet tar must be 30–50% longer than dry |
| Determinism of the validator | Recorded input replays to the same end position within tolerance |
| Feel | Human playtest on keyboard, touch and gamepad after Phase 3 |
