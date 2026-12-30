import {
  KIND_SPEED,
  TFLAG,
  TRAFFIC_TYPES,
  laneSegment,
  makeRng,
  yawOf,
  type City,
  type Rng,
  type TrafficSnapWire,
  type Vec2,
  Q_ANG,
  Q_POS,
  Q_VEL,
} from '@autowala/shared';

/** Anything traffic must not drive into: other agents and players' autos. */
export interface Obstacle {
  x: number;
  z: number;
  halfLength: number;
  honking: boolean;
  yaw: number;
}

interface Leg {
  pts: Vec2[];
  cum: number[];
  length: number;
  /** Node this leg leads into (edge leg) or passes through (turn leg). */
  node: number;
  turn: boolean;
  speedFactor: number;
}

export interface Agent {
  id: number;
  type: number;
  x: number;
  z: number;
  yaw: number;
  v: number;
  flags: number;
  leg: Leg;
  s: number;
  /** Edge being travelled (or just left, during a turn) and the node it started from. */
  edge: number;
  from: number;
  nextEdge: number;
  holdsNode: number;
  blockedFor: number;
  hurry: number;
  honkFor: number;
}

const ACCEL = 2.2;
const BRAKE = 6.5;

function makeLeg(pts: Vec2[], node: number, turn: boolean, speedFactor: number): Leg {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z));
  return { pts, cum, length: cum[cum.length - 1]!, node, turn, speedFactor };
}

function sampleLeg(leg: Leg, s: number): { x: number; z: number; dx: number; dz: number } {
  const d = Math.max(0, Math.min(leg.length, s));
  let i = 1;
  while (i < leg.cum.length - 1 && leg.cum[i]! < d) i++;
  const a = leg.pts[i - 1]!;
  const b = leg.pts[i]!;
  const seg = leg.cum[i]! - leg.cum[i - 1]! || 1;
  const f = (d - leg.cum[i - 1]!) / seg;
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, dx: (b.x - a.x) / seg, dz: (b.z - a.z) / seg };
}

/**
 * Server-run traffic. Agents follow lanes on the road graph, keep a gap to
 * whatever is ahead (including players), and take junctions one at a time.
 * There is no physics here, so it stays cheap.
 */
export class TrafficSim {
  readonly agents: Agent[] = [];
  private readonly nodeHolder: number[];
  private readonly rng: Rng;

  constructor(
    private readonly city: City,
    count: number,
    seed = 7,
  ) {
    this.rng = makeRng(seed);
    this.nodeHolder = new Array<number>(city.nodes.length).fill(-1);
    const weights = TRAFFIC_TYPES.flatMap((t, i) => new Array<number>(t.weight).fill(i));
    const usable = city.edges.filter((e) => e.length > 40 && e.kind !== 'gali');
    let tries = 0;
    while (this.agents.length < count && tries++ < count * 30) {
      const e = this.rng.pick(usable);
      const from = this.rng.chance(0.5) ? e.a : e.b;
      const leg = this.edgeLeg(e.id, from);
      const s = this.rng.range(4, Math.max(5, leg.length - 12));
      const p = sampleLeg(leg, s);
      if (this.agents.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 14)) continue;
      const agent: Agent = {
        id: this.agents.length + 1,
        type: this.rng.pick(weights),
        x: p.x,
        z: p.z,
        yaw: yawOf({ x: p.dx, z: p.dz }),
        v: 0,
        flags: 0,
        leg,
        s,
        edge: e.id,
        from,
        nextEdge: -1,
        holdsNode: -1,
        blockedFor: 0,
        hurry: 0,
        honkFor: 0,
      };
      this.agents.push(agent);
    }
  }

  private edgeLeg(edgeId: number, from: number): Leg {
    const e = this.city.edges[edgeId]!;
    const seg = laneSegment(this.city, e, from);
    const to = e.a === from ? e.b : e.a;
    return makeLeg([seg.start, seg.end], to, false, KIND_SPEED[e.kind]);
  }

  private chooseNext(agent: Agent): number {
    const node = this.city.nodes[agent.leg.node]!;
    const options = node.edges.filter((id) => id !== agent.edge);
    if (!options.length) return agent.edge;
    // Wider roads attract more traffic, so galis stay quiet.
    const weights = options.map((id) => this.city.edges[id]!.width ** 2);
    let r = this.rng() * weights.reduce((p, q) => p + q, 0);
    for (let i = 0; i < options.length; i++) {
      r -= weights[i]!;
      if (r <= 0) return options[i]!;
    }
    return options[options.length - 1]!;
  }

  private turnLeg(agent: Agent, nextEdge: number): Leg {
    const nodeId = agent.leg.node;
    const end = agent.leg.pts[agent.leg.pts.length - 1]!;
    const inDir = sampleLeg(agent.leg, agent.leg.length);
    const next = laneSegment(this.city, this.city.edges[nextEdge]!, nodeId);
    const straight = Math.abs(inDir.dx * next.dir.x + inDir.dz * next.dir.z) > 0.9;
    // Control point: where the two lane lines meet. For a straight crossing the midpoint does the job.
    const ctrl: Vec2 = straight
      ? { x: (end.x + next.start.x) / 2, z: (end.z + next.start.z) / 2 }
      : Math.abs(inDir.dx) > Math.abs(inDir.dz)
        ? { x: next.start.x, z: end.z }
        : { x: end.x, z: next.start.z };
    const pts: Vec2[] = [];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const w0 = (1 - u) * (1 - u);
      const w1 = 2 * (1 - u) * u;
      const w2 = u * u;
      pts.push({ x: end.x * w0 + ctrl.x * w1 + next.start.x * w2, z: end.z * w0 + ctrl.z * w1 + next.start.z * w2 });
    }
    return makeLeg(pts, nodeId, true, straight ? 0.8 : 0.5);
  }

  step(dt: number, players: Obstacle[]): void {
    for (const a of this.agents) {
      const type = TRAFFIC_TYPES[a.type]!;
      const hx = Math.sin(a.yaw);
      const hz = Math.cos(a.yaw);
      a.hurry = Math.max(0, a.hurry - dt);
      a.honkFor = Math.max(0, a.honkFor - dt);

      let target = type.speed * a.leg.speedFactor * (a.hurry > 0 ? 1.35 : 1);
      let blockedByPlayer = false;
      const lookahead = 5 + a.v * 1.3;

      const consider = (ox: number, oz: number, halfLen: number, isPlayer: boolean) => {
        const rx = ox - a.x;
        const rz = oz - a.z;
        const f = rx * hx + rz * hz;
        if (f <= 0 || f > lookahead + halfLen + type.length / 2) return;
        const lat = Math.abs(rx * hz - rz * hx);
        if (lat > type.width / 2 + 0.95) return;
        const gap = f - halfLen - type.length / 2;
        const allowed = Math.max(0, (gap - 1.4) * 1.3);
        if (allowed < target) {
          target = allowed;
          if (isPlayer && gap < 4) blockedByPlayer = true;
        }
      };
      for (const o of this.agents) if (o !== a) consider(o.x, o.z, TRAFFIC_TYPES[o.type]!.length / 2, false);
      for (const p of players) {
        consider(p.x, p.z, p.halfLength, true);
        // A player honking from behind makes this vehicle hurry up for a moment.
        if (p.honking) {
          const bx = a.x - p.x;
          const bz = a.z - p.z;
          const ahead = bx * Math.sin(p.yaw) + bz * Math.cos(p.yaw);
          const side = Math.abs(bx * Math.cos(p.yaw) - bz * Math.sin(p.yaw));
          if (ahead > 0 && ahead < 16 && side < 3) a.hurry = 3;
        }
      }

      // Junctions are taken one vehicle at a time.
      if (!a.leg.turn) {
        const remaining = a.leg.length - a.s;
        if (remaining < 7 + a.v * 1.2) {
          if (a.nextEdge < 0) a.nextEdge = this.chooseNext(a);
          const holder = this.nodeHolder[a.leg.node]!;
          if (holder === -1 || holder === a.id) {
            this.nodeHolder[a.leg.node] = a.id;
            a.holdsNode = a.leg.node;
          } else {
            target = Math.min(target, Math.max(0, (remaining - 0.6) * 1.5));
          }
        }
      }

      if (a.v < target) a.v = Math.min(target, a.v + ACCEL * dt);
      else a.v = Math.max(target, a.v - BRAKE * dt);
      a.flags = 0;
      if (a.v > target + 0.01 || (target < 0.3 && a.v < 0.3)) a.flags |= TFLAG.braking;

      if (a.v < 0.25) a.blockedFor += dt;
      else a.blockedFor = 0;
      if (blockedByPlayer && a.blockedFor > 2.5 && a.honkFor === 0 && this.rng.chance(dt * 0.9)) a.honkFor = 0.55;
      if (a.honkFor > 0) a.flags |= TFLAG.honk;

      a.s += a.v * dt;
      while (a.s >= a.leg.length) {
        const over = a.s - a.leg.length;
        if (a.leg.turn) {
          // Finished the junction: release it and start the next road.
          if (a.holdsNode >= 0 && this.nodeHolder[a.holdsNode] === a.id) this.nodeHolder[a.holdsNode] = -1;
          a.holdsNode = -1;
          const from = a.leg.node;
          a.edge = a.nextEdge;
          a.from = from;
          a.nextEdge = -1;
          a.leg = this.edgeLeg(a.edge, from);
        } else {
          if (this.nodeHolder[a.leg.node] !== a.id) {
            // Not allowed in yet. Wait at the stop line.
            a.s = a.leg.length - 0.001;
            a.v = 0;
            break;
          }
          if (a.nextEdge < 0) a.nextEdge = this.chooseNext(a);
          a.leg = this.turnLeg(a, a.nextEdge);
        }
        a.s = over;
      }

      const p = sampleLeg(a.leg, a.s);
      a.x = p.x;
      a.z = p.z;
      const want = Math.atan2(p.dx, p.dz);
      let diff = want - a.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.yaw += diff * Math.min(1, dt * 8);
    }

    // Safety valve: a junction held by a vehicle that has not moved for a long time is released.
    for (const a of this.agents) {
      if (a.blockedFor > 20 && a.holdsNode >= 0 && !a.leg.turn) {
        if (this.nodeHolder[a.holdsNode] === a.id) this.nodeHolder[a.holdsNode] = -1;
        a.holdsNode = -1;
        a.blockedFor = 0;
      }
    }
  }

  snapshot(): TrafficSnapWire[] {
    return this.agents.map((a) => [
      a.id,
      a.type,
      Math.round(a.x * Q_POS),
      Math.round(a.z * Q_POS),
      Math.round(a.yaw * Q_ANG),
      Math.round(a.v * Q_VEL),
      a.flags,
    ]);
  }
}
