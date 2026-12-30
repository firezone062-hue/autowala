import {
  FLAG,
  FOOD_STALL_KINDS,
  PERSONALITIES,
  PERSONALITY_IDS,
  RULES,
  TRAFFIC_TYPES,
  clampSatisfaction,
  fareFor,
  pickLine,
  rememberLine,
  shortestRoute,
  starsFor,
  timeLimitFor,
  tipFor,
  xpFor,
  type City,
  type DropNote,
  type LineMoment,
  type PersonalityId,
  type PickupPoint,
  type RideEventMsg,
  type Rng,
  type SayMsg,
  type Stall,
} from '@autowala/shared';
import type { Driver } from '../rooms/drivers.ts';
import { Waiting, type MastiState, type Player } from '../rooms/state.ts';
import type { Agent } from '../sim/traffic.ts';

interface WaitingInfo {
  id: string;
  pickup: PickupPoint;
  personality: PersonalityId;
  age: number;
}

interface Ride {
  personality: PersonalityId;
  dest: PickupPoint;
  routeLength: number;
  fare: number;
  satisfaction: number;
  /**
   * Personality meter, 0..100. Neend: sleep. Pinky: thrill. Mol-Bhav: his offer as a percent of the
   * meter fare. Chacha: patience. Bhukkad: hunger. Jaldi does not use it, his meter is the clock.
   */
  meter: number;
  timeLimit: number;
  elapsed: number;
  wokeUp: number;
  bumps: number;
  smoothFor: number;
  stoppedFor: number;
  lineCooldown: number;
  midTimer: number;
  dropHold: number;

  /** A signature line that is said once per ride: Jaldi's last-quarter warning, Mol-Bhav agreeing to the full meter. */
  saidSpecial: boolean;
  /** Pinky: false after her cheer until the thrill has fallen below 60, so a full meter cheers once and not on every tick. */
  thrillArmed: boolean;
  /** Neend: seconds of unbroken deep sleep, and seconds before he may snore aloud again. */
  deepFor: number;
  snoreWait: number;

  // Confused Chacha. Distances are straight lines from the auto to the current destination.
  changesLeft: number;
  changes: number;
  legStart: number;
  /** Seconds since the ride started or the destination last changed. */
  sinceChange: number;
  /** Seconds left in which driving away from the new destination is forgiven. */
  turnGrace: number;
  /** Metres driven since the ride started or the destination last changed. */
  driven: number;
  /**
   * Metres of earlier legs that the meter charges for. Each leg counts for no more than its planned route,
   * so driving in circles before he changes his mind earns nothing.
   */
  charged: number;
  lastX: number;
  lastZ: number;
  lastDist: number;
  /** Smoothed closing speed, m/s. Positive means the auto is getting nearer to the destination. */
  closing: number;

  // Bhukkad Bhai.
  snacks: number;
  usedStalls: Set<number>;
  /** Seconds the auto has been parked within reach of a food stall he has not eaten at yet. */
  snackHold: number;
}

/** What one simulation tick knows about one auto. */
interface Tick {
  dt: number;
  speed: number;
  impact: boolean;
  hardBrake: boolean;
  honked: boolean;
}

const START_METER: Record<PersonalityId, number> = {
  jaldi: 100,
  neend: 100,
  pinky: 30,
  molbhav: RULES.bargainStart,
  chacha: 80,
  bhukkad: 55,
};

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

export interface MissionOptions {
  /** Only these personalities wait at the kerb. Tests use it; the room leaves it out. */
  only?: PersonalityId[];
}

export interface MissionIO {
  say(sessionId: string, msg: SayMsg): void;
  ride(sessionId: string, msg: RideEventMsg): void;
}

/**
 * Passenger Pickup rules. Everything that earns coins is decided here, on the
 * server, from validated positions. The client only draws the result.
 */
export class PassengerMissions {
  private readonly waiting = new Map<string, WaitingInfo>();
  private readonly rides = new Map<string, Ride>();
  private readonly pickupHold = new Map<string, number>();
  /**
   * The last few lines each passenger type said to each driver. It outlives the ride,
   * so the next passenger of the same type does not open with a line the driver just heard.
   */
  private readonly spoken = new Map<string, Partial<Record<PersonalityId, string[]>>>();
  private readonly personalities: readonly PersonalityId[];
  private readonly foodStalls: Stall[];
  private nextId = 1;
  private syncTimer = 0;
  private open = true;

  constructor(
    private readonly city: City,
    private readonly state: MastiState,
    private readonly rng: Rng,
    private readonly io: MissionIO,
    options: MissionOptions = {},
  ) {
    this.personalities = options.only?.length ? options.only : PERSONALITY_IDS;
    this.foodStalls = city.stalls.filter((s) => FOOD_STALL_KINDS.includes(s.kind));
  }

  hasRide(sessionId: string): boolean {
    return this.rides.has(sessionId);
  }

  /**
   * Convoy mode closes the passenger stand: nobody waits at the kerb and nobody new appears.
   * Rides already under way carry on to their destination and are paid as usual.
   */
  setOpen(open: boolean): void {
    this.open = open;
    if (!open) {
      for (const id of [...this.waiting.keys()]) this.removeWaiting(id);
      this.pickupHold.clear();
    }
  }

  /** A player left for good: their passenger goes back to the street. */
  abandon(sessionId: string): void {
    this.rides.delete(sessionId);
    this.pickupHold.delete(sessionId);
    this.spoken.delete(sessionId);
  }

  private speak(sessionId: string, ride: Ride, moment: LineMoment, mood: SayMsg['mood'], force = false): void {
    if (!force && ride.lineCooldown > 0) return;
    let byType = this.spoken.get(sessionId);
    if (!byType) this.spoken.set(sessionId, (byType = {}));
    const recent = (byType[ride.personality] ??= []);
    const text = pickLine(PERSONALITIES[ride.personality].lines[moment], recent, this.rng);
    rememberLine(recent, text);
    ride.lineCooldown = 3.5;
    this.io.say(sessionId, { personality: ride.personality, text, mood, moment });
  }

  private spawnWaiting(drivers: Iterable<Driver>): void {
    const used = new Set<number>();
    for (const w of this.waiting.values()) used.add(w.pickup.id);
    const candidates = this.city.pickups.filter((p) => {
      if (used.has(p.id)) return false;
      for (const w of this.waiting.values()) if (Math.hypot(w.pickup.x - p.x, w.pickup.z - p.z) < 45) return false;
      for (const d of drivers) if (Math.hypot(d.state.x - p.x, d.state.z - p.z) < 22) return false;
      return true;
    });
    if (!candidates.length) return;
    const pickup = this.rng.pick(candidates);
    const info: WaitingInfo = { id: `w${this.nextId++}`, pickup, personality: this.rng.pick(this.personalities), age: 0 };
    this.waiting.set(info.id, info);
    const w = new Waiting();
    w.id = info.id;
    w.personality = info.personality;
    w.x = pickup.x;
    w.z = pickup.z;
    w.face = pickup.face;
    w.label = pickup.label;
    this.state.waiting.set(info.id, w);
  }

  private removeWaiting(id: string): void {
    this.waiting.delete(id);
    this.state.waiting.delete(id);
  }

  private startRide(driver: Driver, player: Player, w: WaitingInfo): void {
    const far = this.city.pickups
      .filter((p) => p.id !== w.pickup.id)
      .map((p) => ({ p, len: shortestRoute(this.city, w.pickup.rx, w.pickup.rz, p.rx, p.rz).length }))
      .filter((c) => c.len >= RULES.minRideDistance && c.len <= 420);
    if (!far.length) return;
    const choice = this.rng.pick(far);
    const fare = fareFor(choice.len);
    const s = driver.state;
    const toDest = Math.hypot(choice.p.rx - s.x, choice.p.rz - s.z);
    const ride: Ride = {
      personality: w.personality,
      dest: choice.p,
      routeLength: choice.len,
      fare,
      satisfaction: RULES.startSatisfaction,
      meter: START_METER[w.personality],
      timeLimit: timeLimitFor(choice.len),
      elapsed: 0,
      wokeUp: 0,
      bumps: 0,
      smoothFor: 0,
      stoppedFor: 0,
      lineCooldown: 0,
      midTimer: this.rng.range(7, 11),
      dropHold: 0,
      saidSpecial: false,
      thrillArmed: true,
      deepFor: 0,
      snoreWait: 0,
      changesLeft: 0,
      changes: 0,
      legStart: toDest,
      sinceChange: 0,
      turnGrace: 0,
      driven: 0,
      charged: 0,
      lastX: s.x,
      lastZ: s.z,
      lastDist: toDest,
      closing: 0,
      snacks: 0,
      usedStalls: new Set(),
      snackHold: 0,
    };
    if (ride.personality === 'chacha') ride.changesLeft = this.rng.chance(0.4) ? 2 : 1;
    this.rides.set(driver.sessionId, ride);
    this.removeWaiting(w.id);

    player.mActive = true;
    player.mPersonality = ride.personality;
    player.mDestX = ride.dest.rx;
    player.mDestZ = ride.dest.rz;
    player.mDestLabel = ride.dest.label;
    player.mFare = fare;
    player.mCount = 0;
    this.writeRide(player, ride);

    this.io.ride(driver.sessionId, {
      e: 'pickup',
      personality: ride.personality,
      destLabel: ride.dest.label,
      fare,
      routeLength: Math.round(choice.len),
      timeLimit: ride.timeLimit,
    });
    this.speak(driver.sessionId, ride, 'greet', 'neutral', true);
  }

  private writeRide(player: Player, ride: Ride): void {
    player.mSatisfaction = Math.round(clampSatisfaction(ride.satisfaction));
    player.mTimeLeft = Math.round(ride.timeLimit - ride.elapsed);
    // Every meter is kept on a 0..100 scale, so the HUD needs no per-passenger maths. Jaldi's is the clock.
    const meter = ride.personality === 'jaldi' ? ((ride.timeLimit - ride.elapsed) / ride.timeLimit) * 100 : ride.meter;
    player.mMeter = Math.round(clamp(meter, 0, 100));
  }

  private finishRide(driver: Driver, player: Player, ride: Ride): void {
    let note: DropNote;
    // What the passenger hands over. Only Mol-Bhav Master pays something other than the meter.
    let paid = ride.fare;
    if (ride.personality === 'jaldi') {
      const left = ride.timeLimit - ride.elapsed;
      if (left >= ride.timeLimit * 0.25) {
        ride.satisfaction += 15;
        note = { id: 'early' };
      } else if (left >= 0) {
        ride.satisfaction += 8;
        note = { id: 'onTime' };
      } else {
        ride.satisfaction -= Math.min(25, -left * 2);
        note = { id: 'late', seconds: Math.round(-left) };
      }
    } else if (ride.personality === 'neend') {
      if (ride.wokeUp === 0) {
        ride.satisfaction += 15;
        note = { id: 'sleptThrough' };
      } else {
        note = { id: 'woke', times: ride.wokeUp };
      }
    } else if (ride.personality === 'pinky') {
      const bonus = (ride.meter - 50) * 0.4;
      ride.satisfaction += bonus;
      note = { id: bonus >= 8 ? 'thrill' : bonus <= -8 ? 'dull' : 'okFun' };
    } else if (ride.personality === 'molbhav') {
      // He pays what he was talked up to, not the meter. The tip is his too, so it follows the paid amount.
      paid = Math.round((ride.fare * ride.meter) / 100);
      ride.satisfaction += (ride.meter - 75) * 0.2;
      note = ride.meter >= 100 ? { id: 'fullMeter' } : { id: 'haggled', meter: ride.fare, paid };
    } else if (ride.personality === 'chacha') {
      ride.satisfaction += (ride.meter - 50) * 0.3;
      if (ride.meter < 60) note = { id: 'lostPatience' };
      else note = ride.changes > 0 ? { id: 'rerouted', times: ride.changes } : { id: 'noReroute' };
    } else {
      if (ride.snacks === 0) {
        ride.satisfaction -= 15;
        note = { id: 'noSnack' };
      } else {
        note = { id: ride.snacks === 1 ? 'oneSnack' : 'twoSnacks' };
      }
    }
    const satisfaction = Math.round(clampSatisfaction(ride.satisfaction));
    const stars = starsFor(satisfaction);
    const tip = tipFor(paid, satisfaction);
    const xp = xpFor(stars);

    // The only place coins and XP are ever granted.
    player.coins += paid + tip;
    player.xp += xp;
    player.rides += 1;
    player.starsTotal += stars;
    player.mActive = false;
    player.mPersonality = '';
    player.mCount = 0;
    this.rides.delete(driver.sessionId);

    this.speak(driver.sessionId, ride, stars >= 4 ? 'arriveGood' : 'arriveBad', stars >= 4 ? 'happy' : 'upset', true);
    this.io.ride(driver.sessionId, {
      e: 'drop',
      personality: ride.personality,
      fare: paid,
      tip,
      stars,
      satisfaction,
      xp,
      coins: player.coins,
      note,
    });
  }

  /** Whether a passing remark may be a cheerful one. */
  private inGoodMood(ride: Ride, speed: number): boolean {
    switch (ride.personality) {
      case 'jaldi':
        return speed > 9;
      case 'neend':
        return ride.meter > 85;
      case 'pinky':
        return ride.meter > 65;
      case 'molbhav':
        return ride.meter > 85;
      case 'chacha':
        return ride.meter > 70;
      case 'bhukkad':
        return ride.snacks > 0 && ride.meter < 60;
    }
  }

  /** Mol-Bhav Master: a steady drive talks his offer up towards the full meter, every jolt knocks it down. */
  private tickMolbhav(sessionId: string, ride: Ride, tick: Tick): void {
    if (tick.impact) ride.meter -= 15;
    else if (tick.hardBrake) ride.meter -= 6;
    // Waiting at a signal is not bad driving, so standing still costs nothing. It earns nothing either.
    else if (tick.speed > 2) ride.meter += 1.4 * tick.dt;
    ride.meter = clamp(ride.meter, RULES.bargainMin, 100);

    if (ride.meter >= 100 && !ride.saidSpecial) {
      ride.saidSpecial = true;
      this.speak(sessionId, ride, 'special', 'happy', true);
    } else if (ride.meter < 55) {
      this.speak(sessionId, ride, 'upset', 'upset');
    }
  }

  /**
   * Confused Chacha: changes his mind about the destination once or twice, and loses patience
   * when the auto is not getting any nearer to wherever he currently wants to go.
   */
  private tickChacha(driver: Driver, player: Player, ride: Ride, tick: Tick): void {
    const s = driver.state;
    const { dt } = tick;
    // A forced reset moves the auto a long way in one tick. Capping the step keeps that out of the fare.
    ride.driven += Math.min(Math.hypot(s.x - ride.lastX, s.z - ride.lastZ), 30 * dt);
    ride.lastX = s.x;
    ride.lastZ = s.z;

    const dist = Math.hypot(ride.dest.rx - s.x, ride.dest.rz - s.z);
    // Client states and server ticks are not in step: some ticks see no new position, the next sees two.
    // Smoothing over about a third of a second keeps that from reading as stop-and-go.
    // A forced reset is capped here as well, or one jump would count as seconds of rushing towards or away.
    ride.closing += (clamp((ride.lastDist - dist) / dt, -30, 30) - ride.closing) * Math.min(1, dt / 0.3);
    ride.lastDist = dist;
    ride.sinceChange += dt;
    ride.turnGrace = Math.max(0, ride.turnGrace - dt);

    if (tick.impact) ride.meter -= 15;
    if (ride.closing > 0.5) ride.meter += 2 * dt;
    // Right after a change the auto is still heading for the old place. He allows a moment to turn round.
    else if (ride.closing < -0.5 && ride.turnGrace === 0) ride.meter -= 5 * dt;
    if (ride.stoppedFor > 3) ride.meter -= 2 * dt;
    ride.meter = clamp(ride.meter, 0, 100);
    if (ride.meter < 25) this.speak(driver.sessionId, ride, 'upset', 'upset');

    // He speaks up about halfway through a leg, while there is still enough road left for the change to matter.
    if (ride.changesLeft > 0 && ride.sinceChange >= 8 && dist < ride.legStart * 0.5 && dist > 45) {
      // Counted and timed even when no new place is found, so a change that cannot happen is not tried again next tick.
      ride.changesLeft--;
      ride.sinceChange = 0;
      this.changeDestination(driver, player, ride);
    }
  }

  private changeDestination(driver: Driver, player: Player, ride: Ride): void {
    const s = driver.state;
    const old = ride.dest;
    const options = this.city.pickups
      .filter((p) => Math.hypot(p.rx - old.rx, p.rz - old.rz) >= 80)
      .map((p) => ({ p, len: shortestRoute(this.city, s.x, s.z, p.rx, p.rz).length }))
      .filter((c) => c.len >= RULES.minRideDistance && c.len <= 320);
    // Nowhere sensible to send him from here: this change is dropped, not saved up for later.
    if (!options.length) return;
    const choice = this.rng.pick(options);

    ride.dest = choice.p;
    // The meter has already run for the road behind, so a change can only keep or raise the fare.
    // The road behind counts up to the planned route of that leg and no further.
    ride.charged += Math.min(ride.driven, ride.routeLength);
    ride.driven = 0;
    ride.routeLength = choice.len;
    ride.fare = Math.max(ride.fare, fareFor(ride.charged + choice.len));
    ride.changes++;
    ride.legStart = Math.hypot(choice.p.rx - s.x, choice.p.rz - s.z);
    ride.lastDist = ride.legStart;
    ride.closing = 0;
    ride.turnGrace = 6;
    ride.dropHold = 0;

    player.mDestX = choice.p.rx;
    player.mDestZ = choice.p.rz;
    player.mDestLabel = choice.p.label;
    player.mFare = ride.fare;
    player.mCount = ride.changes;
    this.writeRide(player, ride);
    this.io.ride(driver.sessionId, { e: 'reroute', destLabel: choice.p.label, fare: ride.fare });
    this.speak(driver.sessionId, ride, 'special', 'neutral', true);
  }

  /** Bhukkad Bhai: gets hungrier all the way, until the auto parks beside a food stall. */
  private tickBhukkad(driver: Driver, player: Player, ride: Ride, tick: Tick): void {
    const s = driver.state;
    const { dt } = tick;
    ride.meter = Math.min(100, ride.meter + 1.3 * dt);
    if (ride.meter >= 100) {
      ride.satisfaction -= 1.2 * dt;
      this.speak(driver.sessionId, ride, 'upset', 'upset');
    }

    let stall: Stall | undefined;
    if (tick.speed < RULES.stopSpeed && ride.snacks < RULES.maxSnacks) {
      let best: number = RULES.snackRadius;
      for (const f of this.foodStalls) {
        // One snack per stall: parking at the same thela twice is not a second treat.
        if (ride.usedStalls.has(f.id)) continue;
        const d = Math.hypot(f.x - s.x, f.z - s.z);
        if (d <= best) {
          best = d;
          stall = f;
        }
      }
    }
    if (!stall) {
      ride.snackHold = 0;
      return;
    }
    ride.snackHold += dt;
    if (ride.snackHold < RULES.snackHold) return;

    // The nearest stall is the one he buys from. Which one was nearest while the auto rolled to a stop does not matter.
    ride.usedStalls.add(stall.id);
    ride.snackHold = 0;
    ride.snacks++;
    // The first snack is what he asked for. A second is a bonus, and worth less.
    if (ride.snacks === 1) {
      ride.meter = 10;
      ride.satisfaction += 12;
    } else {
      ride.meter = 0;
      ride.satisfaction += 6;
    }
    player.mCount = ride.snacks;
    this.writeRide(player, ride);
    this.io.ride(driver.sessionId, { e: 'snack', stall: stall.kind, count: ride.snacks });
    this.speak(driver.sessionId, ride, 'special', 'happy', true);
  }

  update(dt: number, drivers: Map<string, Driver>, traffic: Agent[]): void {
    // Keep the street populated.
    for (const w of [...this.waiting.values()]) {
      w.age += dt;
      if (w.age <= RULES.waitingLifetime) continue;
      // A passenger does not walk off while an empty auto is on its way to them.
      let approaching = false;
      for (const d of drivers.values()) {
        if (d.hasState && !this.rides.has(d.sessionId) && Math.hypot(d.state.x - w.pickup.x, d.state.z - w.pickup.z) < 60) approaching = true;
      }
      if (!approaching || w.age > RULES.waitingLifetime * 2) this.removeWaiting(w.id);
    }
    if (this.open && this.waiting.size < RULES.waitingPassengers) this.spawnWaiting(drivers.values());

    this.syncTimer += dt;
    const sync = this.syncTimer >= 0.2;
    if (sync) this.syncTimer = 0;

    for (const driver of drivers.values()) {
      const player = this.state.players.get(driver.sessionId);
      if (!player || !driver.hasState) continue;
      const s = driver.state;
      const speed = Math.abs(s.v);
      driver.stoppedFor = speed < RULES.stopSpeed ? driver.stoppedFor + dt : 0;
      driver.impactCooldown = Math.max(0, driver.impactCooldown - dt);

      // Bumps against server-owned traffic are detected here, not reported by the client.
      let impact = driver.impact;
      if (!impact) {
        const hx = Math.sin(s.yaw);
        const hz = Math.cos(s.yaw);
        for (const a of traffic) {
          const rx = a.x - s.x;
          const rz = a.z - s.z;
          if (Math.abs(rx) > 6 || Math.abs(rz) > 6) continue;
          const type = TRAFFIC_TYPES[a.type]!;
          const ax = Math.sin(a.yaw);
          const az = Math.cos(a.yaw);
          const along = Math.abs(rx * ax + rz * az);
          const across = Math.abs(rx * az - rz * ax);
          // Loose oriented-box test: the player's auto is about 2.6 m by 1.3 m.
          const myAlong = Math.abs(hx * ax + hz * az) * 1.3 + Math.abs(hx * az - hz * ax) * 0.65;
          const myAcross = Math.abs(hx * az - hz * ax) * 1.3 + Math.abs(hx * ax + hz * az) * 0.65;
          if (along < type.length / 2 + myAlong - 0.3 && across < type.width / 2 + myAcross - 0.3) {
            impact = speed > 1 || a.v > 1;
            break;
          }
        }
      }
      const hardBrake = driver.hardBrake;
      const honked = driver.hornEdge;
      driver.impact = false;
      driver.hardBrake = false;
      driver.hornEdge = false;
      if (impact && driver.impactCooldown > 0) impact = false;
      if (impact) driver.impactCooldown = 1.3;

      const ride = this.rides.get(driver.sessionId);
      if (!ride) {
        // Pickup: stopped beside a waiting passenger for long enough.
        let near: WaitingInfo | undefined;
        for (const w of this.waiting.values()) {
          if (Math.hypot(w.pickup.x - s.x, w.pickup.z - s.z) <= RULES.pickupRadius) {
            near = w;
            break;
          }
        }
        if (near && speed < RULES.stopSpeed) {
          const held = (this.pickupHold.get(driver.sessionId) ?? 0) + dt;
          this.pickupHold.set(driver.sessionId, held);
          if (held >= RULES.stopHold) {
            this.pickupHold.delete(driver.sessionId);
            this.startRide(driver, player, near);
          }
        } else {
          this.pickupHold.delete(driver.sessionId);
        }
        continue;
      }

      // --- ride in progress ---
      ride.elapsed += dt;
      ride.lineCooldown = Math.max(0, ride.lineCooldown - dt);
      ride.midTimer -= dt;
      ride.stoppedFor = speed < 1 ? ride.stoppedFor + dt : 0;
      const comfort = 1 - driver.spec.comfort * 0.4;

      if (impact) {
        ride.bumps++;
        ride.smoothFor = 0;
        ride.satisfaction -= (6 + Math.min(6, speed * 0.5)) * comfort;
        this.io.ride(driver.sessionId, { e: 'bump' });
        this.speak(driver.sessionId, ride, 'bump', 'upset', true);
      } else if (hardBrake) {
        ride.smoothFor = 0;
        ride.satisfaction -= 1.5 * comfort;
      } else {
        ride.smoothFor += dt;
        if (ride.smoothFor >= 30) {
          ride.smoothFor = 0;
          ride.satisfaction += 2;
        }
      }

      const tick: Tick = { dt, speed, impact, hardBrake, honked };
      if (ride.personality === 'jaldi') {
        if (ride.stoppedFor > 3.5 && ride.lineCooldown === 0) {
          ride.satisfaction -= 2;
          this.speak(driver.sessionId, ride, 'upset', 'upset');
        }
        if (!ride.saidSpecial && ride.timeLimit - ride.elapsed < ride.timeLimit * 0.25) {
          ride.saidSpecial = true;
          this.speak(driver.sessionId, ride, 'special', 'upset', true);
        }
      } else if (ride.personality === 'neend') {
        if (impact) ride.meter -= 40;
        if (hardBrake) ride.meter -= 16;
        if (honked) ride.meter -= 28;
        if (speed > 40 / 3.6) ride.meter -= 5 * dt;
        else if (!impact && !hardBrake) ride.meter += 3 * dt;
        ride.meter = Math.min(100, ride.meter);
        if (ride.meter <= 0) {
          ride.wokeUp++;
          ride.meter = 60;
          ride.satisfaction -= 18;
          this.io.ride(driver.sessionId, { e: 'woke' });
          this.speak(driver.sessionId, ride, 'upset', 'upset', true);
        }
        // Deep sleep is its own small reward: he snores, but only now and then.
        ride.deepFor = ride.meter >= 99 ? ride.deepFor + dt : 0;
        ride.snoreWait = Math.max(0, ride.snoreWait - dt);
        if (ride.deepFor >= 12 && ride.snoreWait === 0 && ride.lineCooldown === 0) {
          ride.snoreWait = 30;
          this.speak(driver.sessionId, ride, 'special', 'happy');
        }
      } else if (ride.personality === 'pinky') {
        if (speed > 45 / 3.6) ride.meter += 11 * dt;
        else if (speed > 30 / 3.6) ride.meter += 6 * dt;
        else if (speed < 15 / 3.6) ride.meter -= 5 * dt;
        if (honked) ride.meter += 4;
        if (impact) ride.meter -= 20;
        ride.meter = Math.max(0, Math.min(100, ride.meter));
        if (ride.stoppedFor > 5 && ride.lineCooldown === 0) this.speak(driver.sessionId, ride, 'upset', 'upset');
        if (ride.meter < 60) ride.thrillArmed = true;
        if (ride.thrillArmed && ride.meter >= 100) {
          ride.thrillArmed = false;
          this.speak(driver.sessionId, ride, 'special', 'happy', true);
        }
      } else if (ride.personality === 'molbhav') {
        this.tickMolbhav(driver.sessionId, ride, tick);
      } else if (ride.personality === 'chacha') {
        this.tickChacha(driver, player, ride, tick);
      } else {
        this.tickBhukkad(driver, player, ride, tick);
      }

      if (ride.midTimer <= 0) {
        ride.midTimer = this.rng.range(9, 14);
        const happy = this.inGoodMood(ride, speed);
        this.speak(driver.sessionId, ride, happy && this.rng.chance(0.5) ? 'happy' : 'mid', happy ? 'happy' : 'neutral');
      }

      // Drop: stopped at the destination for long enough.
      const atDest = Math.hypot(ride.dest.rx - s.x, ride.dest.rz - s.z) <= RULES.dropRadius;
      if (atDest && speed < RULES.stopSpeed && (s.flags & FLAG.reverse) === 0) {
        ride.dropHold += dt;
        if (ride.dropHold >= RULES.stopHold) {
          this.finishRide(driver, player, ride);
          continue;
        }
      } else {
        ride.dropHold = 0;
      }

      if (sync) this.writeRide(player, ride);
    }
  }
}
