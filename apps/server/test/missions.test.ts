import { describe, expect, it } from 'vitest';
import {
  FOOD_STALL_KINDS,
  LINE_MEMORY,
  PERSONALITIES,
  PERSONALITY_IDS,
  RULES,
  fareFor,
  getCity,
  makeRng,
  nearestOnGraph,
  shortestRoute,
  tipFor,
  type PersonalityId,
  type RideEventMsg,
  type SayMsg,
  type Stall,
} from '@autowala/shared';
import { PassengerMissions } from '../src/modes/passengerMissions.ts';
import { makeDriver, type Driver } from '../src/rooms/drivers.ts';
import { MastiState, Player } from '../src/rooms/state.ts';

const DT = 1 / 20;
const ID = 'driver-1';
const city = getCity();

type Pickup = Extract<RideEventMsg, { e: 'pickup' }>;
type Drop = Extract<RideEventMsg, { e: 'drop' }>;
type Reroute = Extract<RideEventMsg, { e: 'reroute' }>;
type Snack = Extract<RideEventMsg, { e: 'snack' }>;

/**
 * One driver and the mission rules, with no room and no network around them.
 * The test plays the part of the validated state stream: it moves the auto and raises the comfort flags.
 */
class World {
  readonly state = new MastiState();
  readonly player = new Player();
  readonly driver: Driver;
  readonly drivers = new Map<string, Driver>();
  readonly says: SayMsg[] = [];
  readonly events: RideEventMsg[] = [];
  readonly missions: PassengerMissions;
  ticks = 0;
  /** The tick in which the latest passenger got in. The ride's own clock starts with the tick after it. */
  pickupTick = 0;
  /** Runs just before every simulation tick, e.g. to raise an impact. */
  beforeTick?: () => void;
  /** Runs right after every simulation tick, e.g. to watch a value that must never leave a range. */
  afterTick?: () => void;

  constructor(only?: PersonalityId[], seed = 1) {
    const start = city.pickups[0]!;
    this.player.nid = 1;
    this.player.name = 'Test';
    this.state.players.set(ID, this.player);
    this.driver = makeDriver(ID, 1, { x: start.rx, z: start.rz, yaw: 0 }, 0);
    this.driver.hasState = true;
    this.drivers.set(ID, this.driver);
    const io = { say: (_id: string, m: SayMsg) => void this.says.push(m), ride: (_id: string, m: RideEventMsg) => void this.events.push(m) };
    this.missions = only ? new PassengerMissions(city, this.state, makeRng(seed), io, { only }) : new PassengerMissions(city, this.state, makeRng(seed), io);
  }

  get pos(): { x: number; z: number } {
    return this.driver.state;
  }

  tick(): void {
    this.beforeTick?.();
    const pickups = this.count('pickup');
    this.missions.update(DT, this.drivers, []);
    this.ticks++;
    if (this.count('pickup') > pickups) this.pickupTick = this.ticks;
    this.afterTick?.();
  }

  park(seconds: number): void {
    this.driver.state.v = 0;
    for (let i = 0; i < Math.round(seconds / DT); i++) this.tick();
  }

  /**
   * Follows the shortest road route to a point at a steady speed. Ends early, still rolling,
   * when `stop` turns true. Returns whether the auto arrived.
   */
  driveTo(x: number, z: number, speed = 9, stop?: () => boolean): boolean {
    const s = this.driver.state;
    const route = shortestRoute(city, s.x, s.z, x, z);
    for (const p of route.points) {
      for (;;) {
        const dx = p.x - s.x;
        const dz = p.z - s.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.01) break;
        const step = Math.min(dist, speed * DT);
        s.x += (dx / dist) * step;
        s.z += (dz / dist) * step;
        s.yaw = Math.atan2(dx, dz);
        s.v = speed;
        this.tick();
        if (stop?.()) return false;
      }
    }
    s.v = 0;
    return true;
  }

  /** Seconds the current ride has been running, as the rules count them. */
  get rideTime(): number {
    return (this.ticks - this.pickupTick) * DT;
  }

  /** Keeps driving around the district without ever stopping. */
  cruise(seconds: number, speed: number): void {
    const end = this.ticks + Math.round(seconds / DT);
    for (let k = 0; this.ticks < end; k++) {
      const p = city.pickups[(k * 7 + 3) % city.pickups.length]!;
      this.driveTo(p.rx, p.rz, speed, () => this.ticks >= end);
    }
  }

  count<E extends RideEventMsg['e']>(e: E): number {
    return this.events.filter((m) => m.e === e).length;
  }

  last<E extends RideEventMsg['e']>(e: E): Extract<RideEventMsg, { e: E }> | undefined {
    return this.events.filter((m): m is Extract<RideEventMsg, { e: E }> => m.e === e).at(-1);
  }

  specials(): SayMsg[] {
    return this.says.filter((m) => m.moment === 'special');
  }

  /** Drives to the nearest waiting passenger and parks there until they get in. */
  pickup(): Pickup {
    const before = this.count('pickup');
    for (let attempt = 0; attempt < 8 && this.count('pickup') === before; attempt++) {
      this.park(0.5);
      if (this.count('pickup') > before) break;
      const waiting: { x: number; z: number }[] = [];
      this.state.waiting.forEach((w) => waiting.push({ x: w.x, z: w.z }));
      if (!waiting.length) continue;
      const { x, z } = this.pos;
      waiting.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
      this.driveTo(waiting[0]!.x, waiting[0]!.z);
      this.park(1.2);
    }
    expect(this.count('pickup')).toBe(before + 1);
    return this.last('pickup')!;
  }

  /** Drives to wherever the passenger currently wants to go, turning round if that changes on the way, and parks. */
  toDest(speed = 9): Drop | undefined {
    const before = this.count('drop');
    for (let leg = 0; leg < 6; leg++) {
      const x = this.player.mDestX;
      const z = this.player.mDestZ;
      if (this.driveTo(x, z, speed, () => this.player.mDestX !== x || this.player.mDestZ !== z)) break;
    }
    this.park(1.2);
    return this.count('drop') > before ? this.last('drop') : undefined;
  }
}

const isFood = (s: Stall) => FOOD_STALL_KINDS.includes(s.kind);
const foodStalls = city.stalls.filter(isFood);
/** Where an auto would park for a stall: the nearest spot on the road. */
const kerb = (s: Stall) => nearestOnGraph(city, s.x, s.z);

/**
 * Food stalls whose parking spot is within reach of that one stall only, away from the given points
 * and from each other. With these a test knows exactly which stall a stop is counted for.
 */
function loneFoodStalls(avoid: { x: number; z: number }[], n: number): Stall[] {
  const out: Stall[] = [];
  for (const s of foodStalls) {
    const k = kerb(s);
    if (k.dist > RULES.snackRadius - 1) continue;
    if (foodStalls.some((o) => o !== s && Math.hypot(o.x - k.x, o.z - k.z) <= RULES.snackRadius + 1)) continue;
    if (avoid.some((a) => Math.hypot(a.x - k.x, a.z - k.z) < 30)) continue;
    if (out.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 30)) continue;
    out.push(s);
    if (out.length === n) return out;
  }
  throw new Error(`only ${out.length} suitable food stalls`);
}

/** A stall that sells no food and has no food stall within reach of its parking spot. */
function loneOtherStall(avoid: { x: number; z: number }[]): Stall {
  const found = city.stalls.find((s) => {
    if (isFood(s)) return false;
    const k = kerb(s);
    if (foodStalls.some((o) => Math.hypot(o.x - k.x, o.z - k.z) <= RULES.snackRadius + 1)) return false;
    return !avoid.some((a) => Math.hypot(a.x - k.x, a.z - k.z) < 30);
  });
  if (!found) throw new Error('no suitable non-food stall');
  return found;
}

describe('every passenger', () => {
  for (const id of PERSONALITY_IDS) {
    it(`${id} is picked up, dropped and paid fare plus tip`, () => {
      for (const seed of [1, 2, 3]) {
        const w = new World([id], seed);
        const pickup = w.pickup();
        expect(pickup.personality).toBe(id);
        expect(w.player.mActive).toBe(true);
        expect(w.player.mPersonality).toBe(id);
        expect(w.player.mFare).toBe(pickup.fare);
        expect(w.player.mCount).toBe(0);
        expect(w.player.coins).toBe(0);
        expect(w.missions.hasRide(ID)).toBe(true);

        const drop = w.toDest();
        expect(drop, `seed ${seed}`).toBeDefined();
        expect(drop!.personality).toBe(id);
        expect(drop!.stars).toBeGreaterThanOrEqual(1);
        expect(drop!.stars).toBeLessThanOrEqual(5);
        expect(w.player.coins).toBe(drop!.fare + drop!.tip);
        expect(drop!.coins).toBe(w.player.coins);
        expect(drop!.tip).toBe(tipFor(drop!.fare, drop!.satisfaction));
        expect(w.player.rides).toBe(1);
        expect(w.player.mActive).toBe(false);
        expect(w.player.mCount).toBe(0);
        expect(w.missions.hasRide(ID)).toBe(false);
      }
    });
  }

  it('comes from all six personalities unless the list is narrowed', () => {
    const seen = new Set<string>();
    const w = new World(undefined, 5);
    for (let round = 0; round < 40; round++) {
      w.park(0.5);
      w.state.waiting.forEach((p) => seen.add(p.personality));
      w.missions.setOpen(false);
      w.missions.setOpen(true);
    }
    expect([...seen].sort()).toEqual([...PERSONALITY_IDS].sort());

    const narrow = new World(['chacha', 'bhukkad'], 5);
    const only = new Set<string>();
    for (let round = 0; round < 40; round++) {
      narrow.park(0.5);
      narrow.state.waiting.forEach((p) => only.add(p.personality));
      narrow.missions.setOpen(false);
      narrow.missions.setOpen(true);
    }
    expect([...only].sort()).toEqual(['bhukkad', 'chacha']);
  });
});

describe('Mol-Bhav Master', () => {
  /** Watches the offer on every tick so a single out-of-range value cannot slip through. */
  function watchOffer(w: World): { min: number; max: number } {
    const seen = { min: 100, max: 0 };
    w.afterTick = () => {
      if (!w.player.mActive) return;
      seen.min = Math.min(seen.min, w.player.mMeter);
      seen.max = Math.max(seen.max, w.player.mMeter);
    };
    return seen;
  }

  it('pays the full meter after a smooth ride and says so once', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = new World(['molbhav'], seed);
      const offer = watchOffer(w);
      const pickup = w.pickup();
      expect(w.player.mMeter).toBe(RULES.bargainStart);
      // Slow and steady: even the shortest ride then lasts long enough to talk him up to 100.
      const drop = w.toDest(3)!;
      // 70 to start, 5 for the full meter ((100 - 75) x 0.2), and the general 2 for each jolt-free half minute.
      // toDest stays parked for 0.2 s after the drop. The margin is for a bonus that falls on the very last tick.
      const rode = w.rideTime - 0.2;
      expect(drop.satisfaction).toBeGreaterThanOrEqual(75 + 2 * Math.floor((rode - 0.2) / 30));
      expect(drop.satisfaction).toBeLessThanOrEqual(75 + 2 * Math.floor((rode + 0.2) / 30));
      expect(drop.fare).toBe(pickup.fare);
      expect(drop.note).toEqual({ id: 'fullMeter' });
      expect(w.player.coins).toBe(pickup.fare + drop.tip);
      expect(offer.min).toBeGreaterThanOrEqual(RULES.bargainMin);
      expect(offer.max).toBe(100);
      const specials = w.specials();
      expect(specials).toHaveLength(1);
      expect(specials[0]!.mood).toBe('happy');
    }
  });

  it('pays less after a bumpy ride, but never below his floor', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = new World(['molbhav'], seed);
      const offer = watchOffer(w);
      const pickup = w.pickup();
      const fares = new Set<number>();
      w.beforeTick = () => {
        if (w.player.mActive) fares.add(w.player.mFare);
        if (w.player.mActive && w.ticks % 60 === 0) w.driver.impact = true;
      };
      const drop = w.toDest(9)!;
      expect(w.count('bump')).toBeGreaterThanOrEqual(3);
      expect(drop.fare).toBeLessThan(pickup.fare);
      expect(drop.fare).toBeGreaterThanOrEqual(Math.round((pickup.fare * RULES.bargainMin) / 100));
      expect(drop.note).toEqual({ id: 'haggled', meter: pickup.fare, paid: drop.fare });
      expect(w.player.coins).toBe(drop.fare + drop.tip);
      // The HUD keeps showing the meter fare. What he pays is only settled at the drop.
      expect([...fares]).toEqual([pickup.fare]);
      expect(offer.min).toBeGreaterThanOrEqual(RULES.bargainMin);
      expect(offer.max).toBeLessThan(100);
      expect(w.specials()).toHaveLength(0);
    }
  });

  it('tips on what he pays, not on the meter', () => {
    let told = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const w = new World(['molbhav'], seed);
      const pickup = w.pickup();
      // Smooth but brisk: a short ride is over before he has come all the way up.
      const drop = w.toDest(12)!;
      expect(drop.satisfaction).toBeGreaterThan(50);
      expect(drop.tip).toBe(tipFor(drop.fare, drop.satisfaction));
      expect(w.player.coins).toBe(drop.fare + drop.tip);
      if (drop.fare < pickup.fare && drop.tip !== tipFor(pickup.fare, drop.satisfaction)) told++;
    }
    // Enough rides in which the two ways of working out the tip give different coins.
    expect(told).toBeGreaterThanOrEqual(3);
  });

  it('moves the offer by the stated amounts', () => {
    const w = new World(['molbhav'], 7);
    watchOffer(w);
    w.pickup();
    // Standing still neither helps nor hurts, and 60 is not low enough to grumble about.
    w.park(5);
    expect(w.player.mMeter).toBe(60);
    expect(w.says.some((m) => m.moment === 'upset')).toBe(false);
    w.driver.hardBrake = true;
    w.park(0.5);
    expect(w.player.mMeter).toBe(54);
    // An impact takes 15, but the offer stops at the floor.
    w.driver.impact = true;
    w.park(0.5);
    expect(w.player.mMeter).toBe(RULES.bargainMin);
    // Below 55 he grumbles, and keeps the offer where it is while the auto stands.
    w.park(4);
    expect(w.says.some((m) => m.moment === 'upset')).toBe(true);
    expect(w.player.mMeter).toBe(RULES.bargainMin);
    // Ten seconds of steady driving win back 14 points.
    w.cruise(10, 5);
    w.park(0.25);
    expect(w.player.mMeter).toBe(64);
  });
});

describe('Confused Chacha', () => {
  interface Trip {
    w: World;
    pickup: Pickup;
    drop: Drop;
    reroutes: Reroute[];
  }

  /** A calm ride that turns round whenever he changes his mind, with the bookkeeping checked on every tick. */
  function calmTrip(seed: number): Trip {
    const w = new World(['chacha'], seed);
    const pickup = w.pickup();
    let fare = pickup.fare;
    let seen = 0;
    w.afterTick = () => {
      if (!w.player.mActive) return;
      expect(w.player.mFare).toBeGreaterThanOrEqual(fare);
      fare = w.player.mFare;
      const reroutes = w.events.filter((m): m is Reroute => m.e === 'reroute');
      expect(w.player.mCount).toBe(reroutes.length);
      if (reroutes.length > seen) {
        seen = reroutes.length;
        const ev = reroutes.at(-1)!;
        const dest = city.pickups.find((p) => p.label === ev.destLabel && Math.hypot(p.rx - w.player.mDestX, p.rz - w.player.mDestZ) < 0.01);
        expect(dest, 'state points at the announced destination').toBeDefined();
        expect(w.player.mDestLabel).toBe(ev.destLabel);
        expect(w.player.mFare).toBe(ev.fare);
        expect(w.specials()).toHaveLength(seen);
        expect(w.specials().at(-1)!.mood).toBe('neutral');
      }
    };
    const drop = w.toDest()!;
    expect(drop, `seed ${seed}`).toBeDefined();
    return { w, pickup, drop, reroutes: w.events.filter((m): m is Reroute => m.e === 'reroute') };
  }

  it('charges no more than the planned route for a leg, so circling before a change earns nothing', () => {
    let proven = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = new World(['chacha'], seed);
      const pickup = w.pickup();
      const dest = { x: w.player.mDestX, z: w.player.mDestZ };
      const planned = shortestRoute(city, w.pos.x, w.pos.z, dest.x, dest.z).length;
      let driven = 0;
      let last = { ...w.pos };
      let atChange: { driven: number; next: number } | undefined;
      w.afterTick = () => {
        driven += Math.hypot(w.pos.x - last.x, w.pos.z - last.z);
        last = { x: w.pos.x, z: w.pos.z };
        if (!atChange && w.count('reroute') === 1) {
          atChange = { driven, next: shortestRoute(city, w.pos.x, w.pos.z, w.player.mDestX, w.player.mDestZ).length };
        }
      };
      // The long way round: first to the stand farthest from where he wants to go, then back towards it.
      const away = [...city.pickups].sort(
        (a, b) => Math.hypot(b.rx - dest.x, b.rz - dest.z) - Math.hypot(a.rx - dest.x, a.rz - dest.z),
      )[0]!;
      w.driveTo(away.rx, away.rz, 9, () => w.count('reroute') > 0);
      w.driveTo(dest.x, dest.z, 9, () => w.count('reroute') > 0);
      if (!atChange) continue;
      const ev = w.last('reroute')!;
      // The stand he was picked up at is a few metres from where the auto stood, hence the small allowance.
      expect(ev.fare, `seed ${seed}`).toBeLessThanOrEqual(Math.max(pickup.fare, fareFor(planned + 10 + atChange.next)));
      if (atChange.driven > planned + 150) {
        expect(ev.fare, `seed ${seed}`).toBeLessThan(fareFor(atChange.driven + atChange.next));
        proven++;
      }
    }
    // Enough of the rides really did go the long way for the limit to have mattered.
    expect(proven).toBeGreaterThanOrEqual(4);
  });

  it('changes the destination once or twice, and events, counter and state agree', () => {
    const changes = new Map<number, number>();
    for (let seed = 1; seed <= 24; seed++) {
      const { w, pickup, drop, reroutes } = calmTrip(seed);
      changes.set(reroutes.length, (changes.get(reroutes.length) ?? 0) + 1);
      expect(reroutes.length).toBeLessThanOrEqual(2);
      // The fare only ever goes up, and what is paid is the last fare shown.
      let fare = pickup.fare;
      for (const r of reroutes) {
        expect(r.fare).toBeGreaterThanOrEqual(fare);
        fare = r.fare;
      }
      expect(drop.fare).toBe(fare);
      expect(w.player.coins).toBe(drop.fare + drop.tip);
      // He was driven straight to wherever he asked, so his patience held.
      expect(drop.note).toEqual(reroutes.length ? { id: 'rerouted', times: reroutes.length } : { id: 'noReroute' });
    }
    expect(changes.get(1) ?? 0).toBeGreaterThan(0);
    expect(changes.get(2) ?? 0).toBeGreaterThan(0);
    // A change needs room: only a ride that starts close to its destination can go without one.
    expect(changes.get(0) ?? 0).toBeLessThan(8);
  });

  it('does not get out at the old destination', () => {
    let tried = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = new World(['chacha'], seed);
      w.pickup();
      const old = { x: w.player.mDestX, z: w.player.mDestZ };
      const arrived = w.driveTo(old.x, old.z, 9, () => w.count('reroute') > 0);
      if (arrived) continue;
      tried++;
      // Put the auto straight on the old spot. No second change can come this soon, so the test stays exact.
      w.driver.state.x = old.x;
      w.driver.state.z = old.z;
      w.park(3);
      expect(w.count('drop')).toBe(0);
      expect(w.player.mActive).toBe(true);
      expect(Math.hypot(w.player.mDestX - old.x, w.player.mDestZ - old.z)).toBeGreaterThanOrEqual(80);

      const drop = w.toDest();
      expect(drop).toBeDefined();
      expect(w.player.coins).toBe(drop!.fare + drop!.tip);
    }
    expect(tried).toBeGreaterThanOrEqual(4);
  });

  it('allows six seconds to turn round after a change', () => {
    let judged = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const w = new World(['chacha'], seed);
      w.pickup();
      if (w.driveTo(w.player.mDestX, w.player.mDestZ, 9, () => w.count('reroute') > 0)) continue;
      const dest = { x: w.player.mDestX, z: w.player.mDestZ };
      const far = [...city.pickups].sort((a, b) => Math.hypot(b.rx - dest.x, b.rz - dest.z) - Math.hypot(a.rx - dest.x, a.rz - dest.z))[0]!;
      let last = Math.hypot(dest.x - w.pos.x, dest.z - w.pos.z);
      let away = 0;
      w.afterTick = () => {
        const d = Math.hypot(dest.x - w.pos.x, dest.z - w.pos.z);
        if (d > last + 0.2) away += DT;
        last = d;
      };
      // Keep going the wrong way for five seconds: he has not finished explaining yet.
      const patience = w.player.mMeter;
      const turnAt = w.ticks + 100;
      w.driveTo(far.rx, far.rz, 9, () => w.ticks >= turnAt);
      if (away < 3) continue;
      expect(w.player.mMeter, `seed ${seed}`).toBeGreaterThanOrEqual(patience);

      // Still the wrong way after that: now it costs.
      const before = w.player.mMeter;
      away = 0;
      const until = w.ticks + 120;
      w.driveTo(far.rx, far.rz, 9, () => w.ticks >= until);
      if (away < 4 || w.count('reroute') > 1) continue;
      expect(w.player.mMeter, `seed ${seed}`).toBeLessThan(before - 10);
      judged++;
    }
    expect(judged).toBeGreaterThanOrEqual(3);
  });

  it('loses patience when driven the wrong way, and says so', () => {
    const w = new World(['chacha'], 3);
    w.pickup();
    expect(w.player.mMeter).toBe(80);
    const dest = { x: w.player.mDestX, z: w.player.mDestZ };
    let last = Math.hypot(dest.x - w.pos.x, dest.z - w.pos.z);
    let awayTicks = 0;
    w.afterTick = () => {
      const d = Math.hypot(dest.x - w.pos.x, dest.z - w.pos.z);
      if (d > last + 0.2) awayTicks++;
      last = d;
    };
    // Head for the corner of the map that is furthest from where he wants to go.
    const far = [...city.pickups].sort((a, b) => Math.hypot(b.rx - dest.x, b.rz - dest.z) - Math.hypot(a.rx - dest.x, a.rz - dest.z))[0]!;
    w.driveTo(far.rx, far.rz, 9);
    expect(w.count('reroute')).toBe(0);
    expect(awayTicks * DT).toBeGreaterThan(6);
    // Five points a second of driving away, two a second back for the stretches that happened to lead nearer.
    expect(w.player.mMeter).toBeLessThan(80 - 20);

    // Parked for a long time: the rest of his patience drains and he complains.
    w.park(45);
    expect(w.player.mMeter).toBe(0);
    expect(w.says.some((m) => m.moment === 'upset')).toBe(true);

  });

  it('says his patience broke when it is low at the drop', () => {
    const w = new World(['chacha'], 3);
    w.pickup();
    // Drive him nearly there, turning round for every change, and then keep him waiting a few metres short.
    const near = () => Math.hypot(w.player.mDestX - w.pos.x, w.player.mDestZ - w.pos.z) < 25;
    for (let leg = 0; leg < 6 && !near(); leg++) {
      const x = w.player.mDestX;
      const z = w.player.mDestZ;
      w.driveTo(x, z, 9, () => near() || w.player.mDestX !== x || w.player.mDestZ !== z);
    }
    expect(near()).toBe(true);
    w.park(55);
    expect(w.count('drop')).toBe(0);
    expect(w.player.mMeter).toBe(0);
    const changes = w.count('reroute');

    const before = w.player.mSatisfaction;
    const drop = w.toDest()!;
    expect(w.count('reroute')).toBe(changes);
    expect(drop.note).toEqual({ id: 'lostPatience' });
    // Patience near zero costs close to (0 - 50) x 0.3 = 15 satisfaction.
    expect(before - drop.satisfaction).toBeGreaterThanOrEqual(12);
    expect(before - drop.satisfaction).toBeLessThanOrEqual(16);
    expect(w.player.coins).toBe(drop.fare + drop.tip);
  });

  it('gains patience on the way there and loses 15 on an impact', () => {
    const w = new World(['chacha'], 3);
    w.pickup();
    w.park(2);
    expect(w.player.mMeter).toBe(80);
    w.driver.impact = true;
    w.park(0.5);
    expect(w.player.mMeter).toBe(65);
    w.driveTo(w.player.mDestX, w.player.mDestZ, 9, () => w.ticks % 20 === 0 && w.player.mMeter >= 70);
    expect(w.player.mMeter).toBeGreaterThanOrEqual(70);
  });
});

describe('Bhukkad Bhai', () => {
  it('eats once per food stall, twice at most, and nothing at other stalls', () => {
    const w = new World(['bhukkad'], 2);
    w.pickup();
    const dest = { x: w.player.mDestX, z: w.player.mDestZ };
    const [a, b, c] = loneFoodStalls([dest], 3) as [Stall, Stall, Stall];
    const other = loneOtherStall([dest]);
    const stopAt = (s: Stall, seconds: number) => {
      const k = kerb(s);
      w.driveTo(k.x, k.z);
      w.park(seconds);
    };
    expect(w.player.mMeter).toBeGreaterThanOrEqual(55);

    // Books or paan do not fill a stomach.
    stopAt(other, 4);
    expect(w.count('snack')).toBe(0);
    expect(w.player.mCount).toBe(0);

    const hungry = w.player.mMeter;
    const before = w.player.mSatisfaction;
    stopAt(a, RULES.snackHold + 0.3);
    expect(w.count('snack')).toBe(1);
    expect(w.last('snack')).toEqual({ e: 'snack', stall: a.kind, count: 1 } satisfies Snack);
    expect(w.player.mCount).toBe(1);
    expect(w.player.mMeter).toBeLessThan(hungry);
    expect(w.player.mMeter).toBeLessThanOrEqual(12);
    expect(w.player.mSatisfaction).toBeGreaterThan(before);
    expect(w.specials()).toHaveLength(1);
    expect(w.specials()[0]!.mood).toBe('happy');

    // Staying put, or coming back to the same stall later, is not a second snack.
    w.park(5);
    expect(w.count('snack')).toBe(1);
    stopAt(other, 2);
    stopAt(a, 5);
    expect(w.count('snack')).toBe(1);

    stopAt(b, RULES.snackHold + 0.3);
    expect(w.last('snack')).toEqual({ e: 'snack', stall: b.kind, count: 2 } satisfies Snack);
    expect(w.player.mCount).toBe(2);
    expect(w.player.mMeter).toBeLessThanOrEqual(2);

    // He is full: a third stall changes nothing.
    stopAt(c, 5);
    expect(w.count('snack')).toBe(2);
    expect(w.player.mCount).toBe(2);
    expect(w.specials()).toHaveLength(2);

    const drop = w.toDest()!;
    expect(drop.note).toEqual({ id: 'twoSnacks' });
    expect(w.player.coins).toBe(drop.fare + drop.tip);
    expect(w.player.mCount).toBe(0);
  });

  it('needs the auto to stay stopped for the whole hold', () => {
    const w = new World(['bhukkad'], 2);
    w.pickup();
    const [a] = loneFoodStalls([{ x: w.player.mDestX, z: w.player.mDestZ }], 1) as [Stall];
    const k = kerb(a);
    w.driveTo(k.x, k.z);
    // Three short stops with a crawl in between never add up to one snack.
    for (let i = 0; i < 3; i++) {
      w.park(RULES.snackHold - 0.3);
      w.driver.state.v = 3;
      w.tick();
    }
    expect(w.count('snack')).toBe(0);
    w.park(RULES.snackHold + 0.1);
    expect(w.count('snack')).toBe(1);
    expect(w.toDest()!.note).toEqual({ id: 'oneSnack' });
  });

  it('is disappointed when the ride had no snack', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = new World(['bhukkad'], seed);
      w.pickup();
      w.driveTo(w.player.mDestX, w.player.mDestZ, 12);
      w.park(0.5);
      const before = w.player.mSatisfaction;
      w.park(1);
      const drop = w.last('drop')!;
      expect(drop, `seed ${seed}`).toBeDefined();
      expect(w.count('snack')).toBe(0);
      expect(drop.note).toEqual({ id: 'noSnack' });
      // 15 for the missing snack. A little more can go while he sits there starving.
      expect(before - drop.satisfaction).toBeGreaterThanOrEqual(14);
      expect(before - drop.satisfaction).toBeLessThanOrEqual(18);
      expect(w.player.coins).toBe(drop.fare + drop.tip);
    }
  });

  it('complains and loses satisfaction once he is starving', () => {
    const w = new World(['bhukkad'], 2);
    w.pickup();
    const spot = kerb(loneOtherStall([{ x: w.player.mDestX, z: w.player.mDestZ }]));
    w.driveTo(spot.x, spot.z);
    // 55 rising by 1.3 a second is full after about 35 seconds.
    w.park(36);
    expect(w.player.mMeter).toBe(100);
    const upsetBefore = w.says.filter((m) => m.moment === 'upset').length;
    const before = w.player.mSatisfaction;
    w.park(10);
    expect(w.player.mMeter).toBe(100);
    // 1.2 a second for ten seconds. The general bonus for a jolt-free half minute can give 2 of it back.
    expect(before - w.player.mSatisfaction).toBeGreaterThanOrEqual(9);
    expect(before - w.player.mSatisfaction).toBeLessThanOrEqual(13);
    expect(w.says.filter((m) => m.moment === 'upset').length).toBeGreaterThan(upsetBefore);
  });
});

describe('signature lines of the first three passengers', () => {
  it('jaldi warns once, when a quarter of the time is left', () => {
    for (const seed of [1, 2, 3]) {
      const w = new World(['jaldi'], seed);
      const pickup = w.pickup();
      let saidAt = -1;
      w.afterTick = () => {
        if (saidAt < 0 && w.specials().length) saidAt = w.rideTime;
      };
      w.cruise(pickup.timeLimit + 10, 4);
      expect(w.specials()).toHaveLength(1);
      expect(w.specials()[0]!.mood).toBe('upset');
      // In the first tick in which less than a quarter of the time is left, and not a tick earlier.
      expect(saidAt).toBeGreaterThan(pickup.timeLimit * 0.75 - 1e-6);
      expect(saidAt).toBeLessThanOrEqual(pickup.timeLimit * 0.75 + DT + 1e-6);
    }
  });

  it('jaldi says nothing special when he arrives with time to spare', () => {
    const w = new World(['jaldi'], 1);
    w.pickup();
    const drop = w.toDest(13)!;
    expect(drop.note).toEqual({ id: 'early' });
    expect(w.specials()).toHaveLength(0);
  });

  it('pinky cheers when the thrill is full, and again only after a real lull', () => {
    const w = new World(['pinky'], 1);
    w.pickup();
    expect(w.player.mMeter).toBeLessThanOrEqual(30);
    expect(w.specials()).toHaveLength(0);
    w.cruise(8, 14);
    expect(w.player.mMeter).toBe(100);
    expect(w.specials()).toHaveLength(1);
    expect(w.specials()[0]!.mood).toBe('happy');
    // Staying at full speed does not repeat it.
    w.cruise(5, 14);
    expect(w.specials()).toHaveLength(1);
    // A dip to about 75 and back is not a new thrill.
    w.cruise(5, 3);
    expect(w.player.mMeter).toBeGreaterThan(60);
    w.cruise(4, 14);
    expect(w.player.mMeter).toBe(100);
    expect(w.specials()).toHaveLength(1);
    // Below 60 and back up is.
    w.cruise(10, 3);
    expect(w.player.mMeter).toBeLessThan(60);
    w.cruise(6, 14);
    expect(w.specials()).toHaveLength(2);
  });

  it('neend snores after twelve seconds of deep sleep, and not again for thirty', () => {
    const w = new World(['neend'], 1);
    w.pickup();
    const at: number[] = [];
    w.afterTick = () => {
      if (w.specials().length > at.length) at.push(w.rideTime);
    };
    w.cruise(80, 5);
    expect(at.length).toBeGreaterThanOrEqual(2);
    // Not forced: it waits for whatever he was mumbling to finish, so a few seconds late is fine.
    expect(at[0]).toBeGreaterThanOrEqual(12);
    expect(at[0]).toBeLessThan(16);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(30);
    for (const m of w.specials()) expect(m.mood).toBe('happy');
    expect(w.count('woke')).toBe(0);
  });

  it('neend does not snore while a horn keeps his sleep light', () => {
    const w = new World(['neend'], 1);
    w.pickup();
    w.beforeTick = () => {
      // One honk every ten seconds: never enough to wake him, always enough to disturb.
      if (w.ticks % 200 === 0) w.driver.hornEdge = true;
    };
    w.cruise(60, 5);
    expect(w.count('woke')).toBe(0);
    expect(w.specials()).toHaveLength(0);
  });
});

describe('line memory', () => {
  for (const id of PERSONALITY_IDS) {
    it(`${id} does not repeat any of the last ${LINE_MEMORY} lines the driver heard from that type, across rides`, () => {
      const w = new World([id], 11);
      const rideOf: number[] = [];
      w.afterTick = () => {
        while (rideOf.length < w.says.length) rideOf.push(w.count('pickup'));
      };
      for (let n = 0; n < 25; n++) {
        w.pickup();
        // A few knocks on the way, so the bump and upset pools are exercised too.
        w.beforeTick = () => {
          if (w.player.mActive && w.ticks % 130 === 0) w.driver.impact = true;
        };
        expect(w.toDest()).toBeDefined();
        w.beforeTick = undefined;
      }
      expect(w.player.rides).toBe(25);

      let checked = 0;
      let acrossRides = 0;
      for (let i = 0; i < w.says.length; i++) {
        const say = w.says[i]!;
        expect(say.personality).toBe(id);
        const pool = PERSONALITIES[id].lines[say.moment];
        expect(pool).toContain(say.text);
        // With no more lines than the memory holds, a repeat cannot always be avoided.
        if (pool.length <= LINE_MEMORY) continue;
        const from = Math.max(0, i - LINE_MEMORY);
        const recent = w.says.slice(from, i).map((m) => m.text);
        expect(recent, `line ${i}: "${say.text}"`).not.toContain(say.text);
        checked++;
        if (rideOf[from] !== rideOf[i]) acrossRides++;
      }
      // The test means nothing if the pools are too small for it to have looked at anything.
      expect(checked).toBeGreaterThan(w.says.length * 0.9);
      expect(acrossRides).toBeGreaterThan(25);
    });
  }

  it('is forgotten when the driver leaves for good', () => {
    const w = new World(['pinky'], 4);
    const greets: string[] = [];
    for (let n = 0; n < 40; n++) {
      w.pickup();
      greets.push(w.says.filter((m) => m.moment === 'greet').at(-1)!.text);
      w.missions.abandon(ID);
      expect(w.missions.hasRide(ID)).toBe(false);
    }
    expect(greets).toHaveLength(40);
    // Each greeting was picked with an empty memory, so now and then one comes back within five.
    // With the memory kept, as in the tests above, that cannot happen.
    const repeats = greets.filter((g, i) => greets.slice(Math.max(0, i - LINE_MEMORY), i).includes(g)).length;
    expect(repeats).toBeGreaterThan(0);
  });
});

describe('closing the stand', () => {
  it('removes waiting passengers and brings them back when it reopens', () => {
    const w = new World(undefined, 1);
    w.park(1);
    expect(w.state.waiting.size).toBe(RULES.waitingPassengers);
    w.missions.setOpen(false);
    expect(w.state.waiting.size).toBe(0);
    w.park(10);
    expect(w.state.waiting.size).toBe(0);
    w.missions.setOpen(true);
    w.park(1);
    expect(w.state.waiting.size).toBe(RULES.waitingPassengers);
  });

  it('lets a ride that is under way finish and be paid', () => {
    for (const id of PERSONALITY_IDS) {
      const w = new World([id], 6);
      w.pickup();
      w.missions.setOpen(false);
      expect(w.state.waiting.size).toBe(0);
      expect(w.missions.hasRide(ID)).toBe(true);
      const drop = w.toDest();
      expect(drop, id).toBeDefined();
      expect(w.player.coins).toBe(drop!.fare + drop!.tip);
      expect(w.player.coins).toBeGreaterThan(0);
      expect(w.state.waiting.size).toBe(0);
      // Parked at the kerb with the stand closed: nobody new gets in.
      w.park(5);
      expect(w.count('pickup')).toBe(1);
    }
  });

  it('gives up the ride of a driver who left', () => {
    const w = new World(['chacha'], 1);
    w.pickup();
    w.missions.abandon(ID);
    expect(w.missions.hasRide(ID)).toBe(false);
    w.driveTo(w.player.mDestX, w.player.mDestZ);
    w.park(3);
    expect(w.count('drop')).toBe(0);
    expect(w.player.coins).toBe(0);
  });
});
