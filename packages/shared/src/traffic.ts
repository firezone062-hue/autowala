import type { City, RoadEdge, RoadNode } from './city.ts';

export interface TrafficType {
  id: string;
  length: number;
  width: number;
  height: number;
  /** Cruise speed on a main road, m/s. */
  speed: number;
  /** Relative share of the traffic mix. */
  weight: number;
}

export const TRAFFIC_TYPES: TrafficType[] = [
  { id: 'taxi', length: 4.1, width: 1.7, height: 1.5, speed: 8.5, weight: 4 },
  { id: 'car', length: 3.8, width: 1.65, height: 1.45, speed: 8, weight: 3 },
  { id: 'scooter', length: 1.9, width: 0.75, height: 1.5, speed: 9.5, weight: 4 },
  { id: 'auto', length: 2.7, width: 1.35, height: 1.75, speed: 7.5, weight: 3 },
  { id: 'thela', length: 2.6, width: 1.3, height: 1.4, speed: 2.4, weight: 2 },
];

export const KIND_SPEED: Record<RoadEdge['kind'], number> = { main: 1, street: 0.95, lane: 0.75, gali: 0.5 };

export interface Vec2 {
  x: number;
  z: number;
}

/** Unit direction of travel along an edge when leaving `from`. */
export function edgeDir(city: City, e: RoadEdge, from: number): Vec2 {
  const a = city.nodes[from]!;
  const b = city.nodes[e.a === from ? e.b : e.a]!;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
}

/** Left-hand traffic: the lane sits to the left of the direction of travel. */
export function leftOf(d: Vec2): Vec2 {
  return { x: d.z, z: -d.x };
}

export function laneOffset(e: RoadEdge): number {
  return e.width / 4;
}

/** Start and end of the lane for travelling an edge from `from` to its other node, trimmed at both junctions. */
export function laneSegment(city: City, e: RoadEdge, from: number): { start: Vec2; end: Vec2; dir: Vec2; length: number } {
  const na: RoadNode = city.nodes[from]!;
  const nb: RoadNode = city.nodes[e.a === from ? e.b : e.a]!;
  const dir = edgeDir(city, e, from);
  const left = leftOf(dir);
  const off = laneOffset(e);
  const ra = Math.min(na.radius, e.length * 0.45);
  const rb = Math.min(nb.radius, e.length * 0.45);
  const start = { x: na.x + dir.x * ra + left.x * off, z: na.z + dir.z * ra + left.z * off };
  const end = { x: nb.x - dir.x * rb + left.x * off, z: nb.z - dir.z * rb + left.z * off };
  return { start, end, dir, length: Math.hypot(end.x - start.x, end.z - start.z) };
}

/** Yaw for a direction, where forward is (sin yaw, cos yaw). */
export function yawOf(d: Vec2): number {
  return Math.atan2(d.x, d.z);
}
