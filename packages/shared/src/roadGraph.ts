import type { City, RoadEdge } from './city.ts';

export interface GraphHit {
  edge: number;
  /** 0 at edge.a, 1 at edge.b */
  t: number;
  x: number;
  z: number;
  dist: number;
}

export interface Route {
  length: number;
  points: { x: number; z: number }[];
}

/** Closest point on any road centre line. */
export function nearestOnGraph(city: City, x: number, z: number): GraphHit {
  let best: GraphHit = { edge: 0, t: 0, x: 0, z: 0, dist: Infinity };
  for (const e of city.edges) {
    const a = city.nodes[e.a]!;
    const b = city.nodes[e.b]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < best.dist) best = { edge: e.id, t, x: px, z: pz, dist };
  }
  return best;
}

/** Distance from a point to the edge of the nearest road surface. Zero or negative means on the road. */
export function distanceOffRoad(city: City, x: number, z: number): number {
  const hit = nearestOnGraph(city, x, z);
  return hit.dist - city.edges[hit.edge]!.width / 2;
}

function edgeLengthTo(e: RoadEdge, t: number, toB: boolean): number {
  return toB ? e.length * (1 - t) : e.length * t;
}

/**
 * Shortest drive along road centre lines between two points.
 * The server uses the length for fares, so circling the block earns nothing extra.
 */
export function shortestRoute(city: City, ax: number, az: number, bx: number, bz: number): Route {
  const start = nearestOnGraph(city, ax, az);
  const end = nearestOnGraph(city, bx, bz);
  const se = city.edges[start.edge]!;
  const ee = city.edges[end.edge]!;

  if (start.edge === end.edge) {
    return {
      length: Math.abs(end.t - start.t) * se.length,
      points: [
        { x: start.x, z: start.z },
        { x: end.x, z: end.z },
      ],
    };
  }

  const n = city.nodes.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const done = new Array<boolean>(n).fill(false);
  dist[se.a] = edgeLengthTo(se, start.t, false);
  dist[se.b] = edgeLengthTo(se, start.t, true);

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      if (!done[i] && dist[i]! < bestD) {
        bestD = dist[i]!;
        u = i;
      }
    }
    if (u < 0) break;
    done[u] = true;
    for (const eid of city.nodes[u]!.edges) {
      const e = city.edges[eid]!;
      const v = e.a === u ? e.b : e.a;
      const nd = bestD + e.length;
      if (nd < dist[v]!) {
        dist[v] = nd;
        prev[v] = u;
      }
    }
  }

  const viaA = dist[ee.a]! + edgeLengthTo(ee, end.t, false);
  const viaB = dist[ee.b]! + edgeLengthTo(ee, end.t, true);
  const last = viaA <= viaB ? ee.a : ee.b;
  const chain: number[] = [];
  for (let u = last; u >= 0; u = prev[u]!) chain.push(u);
  chain.reverse();

  const points = [{ x: start.x, z: start.z }];
  for (const id of chain) points.push({ x: city.nodes[id]!.x, z: city.nodes[id]!.z });
  points.push({ x: end.x, z: end.z });
  return { length: Math.min(viaA, viaB), points };
}
