import { CONVOY, PHOTO_SPOTS, RULES, convoyBonus, largestGroup, type ConvoyEventMsg } from '@autowala/shared';
import type { Driver } from '../rooms/drivers.ts';
import type { MastiState } from '../rooms/state.ts';

export interface ConvoyIO {
  /** Sends to one player. */
  to(sessionId: string, msg: ConvoyEventMsg): void;
  /** Sends to everybody in the room. */
  all(msg: ConvoyEventMsg): void;
}

/**
 * Convoy mode: drive together, get paid together.
 *
 * Every tick the server works out who is in the group from validated positions. Distance only
 * counts while the group is rolling, bonuses go only to autos that are in the group at that
 * moment, and a group photo needs the whole group parked on the spot. Nothing here reads a
 * claim from a client.
 */
export class Convoy {
  private phase: 'off' | 'countdown' | 'on' = 'off';
  private countdown = 0;
  private metres = 0;
  private nextBonus: number = CONVOY.bonusEvery;
  private photos = 0;
  private aloneFor = 0;
  private readonly photoHold = new Map<number, number>();
  private readonly last = new Map<string, { x: number; z: number }>();

  constructor(
    private readonly state: MastiState,
    private readonly io: ConvoyIO,
  ) {}

  get active(): boolean {
    return this.phase !== 'off';
  }

  start(by: string): void {
    if (this.active) return;
    this.phase = 'countdown';
    this.countdown = CONVOY.countdown;
    this.metres = 0;
    this.nextBonus = CONVOY.bonusEvery;
    this.photos = 0;
    this.aloneFor = 0;
    this.photoHold.clear();
    this.last.clear();
    this.state.players.forEach((p) => {
      p.cCoins = 0;
      p.cIn = false;
    });
    this.state.convoy = 'countdown';
    this.state.cCount = CONVOY.countdown;
    this.state.cMetres = 0;
    this.state.cPhotos = 0;
    this.state.cGroup = 0;
    this.io.all({ e: 'countdown', by });
  }

  end(reason: 'host' | 'alone'): void {
    if (!this.active) return;
    this.phase = 'off';
    const metres = Math.floor(this.metres);
    const photos = PHOTO_SPOTS.filter((s) => (this.photos & (1 << s.id)) !== 0).length;
    this.state.players.forEach((p, sessionId) => {
      this.io.to(sessionId, { e: 'end', reason, metres, photos, coins: p.cCoins });
      p.cIn = false;
    });
    this.state.convoy = '';
    this.state.cCount = 0;
    this.state.cGroup = 0;
  }

  forget(sessionId: string): void {
    this.last.delete(sessionId);
  }

  update(dt: number, drivers: Map<string, Driver>): void {
    if (this.phase === 'off') return;
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const count = Math.max(0, Math.ceil(this.countdown));
      if (this.state.cCount !== count) this.state.cCount = count;
      if (this.countdown > 0) return;
      this.phase = 'on';
      this.state.convoy = 'on';
      this.io.all({ e: 'start' });
    }

    // Members are players whose connection is up and whose position the server has accepted.
    const members: Driver[] = [];
    for (const d of drivers.values()) {
      const p = this.state.players.get(d.sessionId);
      if (p && p.connected && d.hasState) members.push(d);
    }

    if (members.length < CONVOY.minPlayers) {
      this.aloneFor += dt;
      if (this.aloneFor >= CONVOY.aloneGrace) {
        this.end('alone');
        return;
      }
    } else {
      this.aloneFor = 0;
    }

    const group = largestGroup(
      members.map((d) => d.state),
      CONVOY.linkDistance,
    ).map((i) => members[i]!);
    const inGroup = new Set(group.map((d) => d.sessionId));
    this.state.players.forEach((p, sessionId) => {
      const now = inGroup.has(sessionId);
      if (p.cIn !== now) p.cIn = now;
    });

    // Distance: the average ground covered by the autos in the group, while it is really moving.
    // One tick of movement is capped, so a forced reset cannot be counted as driving.
    const cap = 30 * dt;
    let moved = 0;
    for (const d of group) {
      const prev = this.last.get(d.sessionId);
      if (prev) moved += Math.min(cap, Math.hypot(d.state.x - prev.x, d.state.z - prev.z));
    }
    for (const d of members) this.last.set(d.sessionId, { x: d.state.x, z: d.state.z });
    if (group.length >= CONVOY.minPlayers) {
      const mean = moved / group.length;
      if (mean / dt >= CONVOY.minSpeed) this.metres += mean;
    }

    while (group.length >= CONVOY.minPlayers && this.metres >= this.nextBonus) {
      this.nextBonus += CONVOY.bonusEvery;
      this.pay(group, convoyBonus(group.length), (coins) => ({ e: 'bonus', coins }));
    }

    for (const spot of PHOTO_SPOTS) {
      if ((this.photos & (1 << spot.id)) !== 0) continue;
      const posed =
        group.length >= CONVOY.minPlayers &&
        group.every((d) => Math.hypot(d.state.x - spot.x, d.state.z - spot.z) <= CONVOY.photoRadius && Math.abs(d.state.v) < RULES.stopSpeed);
      if (!posed) {
        this.photoHold.delete(spot.id);
        continue;
      }
      const held = (this.photoHold.get(spot.id) ?? 0) + dt;
      this.photoHold.set(spot.id, held);
      if (held < CONVOY.photoHold) continue;
      this.photos |= 1 << spot.id;
      this.photoHold.delete(spot.id);
      this.state.cPhotos = this.photos;
      this.pay(group, CONVOY.photoCoins, (coins) => ({ e: 'photo', spot: spot.id, coins }));
      // Everyone else in the room sees the spot disappear and hears about it, but is not paid.
      this.state.players.forEach((_p, sessionId) => {
        if (!inGroup.has(sessionId)) this.io.to(sessionId, { e: 'photo', spot: spot.id, coins: 0 });
      });
    }

    const metres = Math.floor(this.metres);
    if (this.state.cMetres !== metres) this.state.cMetres = metres;
    if (this.state.cGroup !== group.length) this.state.cGroup = group.length;
  }

  /** The only place a convoy grants coins. */
  private pay(group: Driver[], coins: number, msg: (coins: number) => ConvoyEventMsg): void {
    for (const d of group) {
      const p = this.state.players.get(d.sessionId);
      if (!p) continue;
      p.coins += coins;
      p.cCoins += coins;
      this.io.to(d.sessionId, msg(coins));
    }
  }
}
