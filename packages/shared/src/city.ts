import { makeRng } from './rng.ts';

/**
 * Purana Bazaar, the first slice of Masti Nagar.
 *
 * Everything here is generated from one seed, so the client (which draws it)
 * and the server (which validates driving on it) always agree.
 * Coordinates: x east, z south, y up. Units are metres.
 */

export type RoadKind = 'main' | 'street' | 'lane' | 'gali';
export type Axis = 'x' | 'z';

export interface RoadLine {
  id: number;
  name: string;
  /** 'x' runs east-west at z = c. 'z' runs north-south at x = c. */
  axis: Axis;
  c: number;
  from: number;
  to: number;
  width: number;
  kind: RoadKind;
  tram?: boolean;
}

export interface RoadNode {
  id: number;
  x: number;
  z: number;
  edges: number[];
  /** Distance from the centre at which lanes stop and the junction begins. */
  radius: number;
}

export interface RoadEdge {
  id: number;
  a: number;
  b: number;
  line: number;
  axis: Axis;
  length: number;
  width: number;
  kind: RoadKind;
}

/** Direction a building front faces: 0 = +x, 1 = -x, 2 = +z, 3 = -z. */
export type Face = 0 | 1 | 2 | 3;

export interface Building {
  id: number;
  x: number;
  z: number;
  /** Size along x. */
  w: number;
  /** Size along z. */
  d: number;
  h: number;
  floors: number;
  style: number;
  face: Face;
  shop: number;
  landmark?: 'ghanta-ghar';
}

export type StallKind = 'chai' | 'samosa' | 'fruit' | 'paan' | 'books';

export interface Stall {
  id: number;
  x: number;
  z: number;
  face: Face;
  kind: StallKind;
  name: string;
}

export interface Tree {
  x: number;
  z: number;
  size: number;
}

export interface PickupPoint {
  id: number;
  /** Where the passenger stands, on the footpath. */
  x: number;
  z: number;
  /** Closest point on the road centre line. */
  rx: number;
  rz: number;
  edge: number;
  face: Face;
  label: string;
}

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface City {
  seed: number;
  name: string;
  /** Drivable world is [-half, half] on both axes. */
  half: number;
  lines: RoadLine[];
  nodes: RoadNode[];
  edges: RoadEdge[];
  buildings: Building[];
  stalls: Stall[];
  trees: Tree[];
  pickups: PickupPoint[];
}

export const FOOTPATH: Record<RoadKind, number> = { main: 2.2, street: 2.0, lane: 1.4, gali: 0.5 };
export const FLOOR_HEIGHT = 3.2;
export const CITY_SEED = 20261229;

const STALL_NAMES: Record<StallKind, string[]> = {
  chai: ['Sharma Ji Chai Corner', 'Cha-O-Adda', 'Kulhad Junction'],
  samosa: ['Garam Samosa Wala', 'Bhola Kachori Bhandar', 'Chatpata Chaat Point'],
  fruit: ['Taaza Phal Thela', 'Mausami Juice Centre'],
  paan: ['Banarasi Paan Palace', 'Meetha Paan Ghar'],
  books: ['Boi Ghar', 'Purani Kitab Dukaan'],
};

function line(
  id: number,
  name: string,
  axis: Axis,
  c: number,
  from: number,
  to: number,
  width: number,
  kind: RoadKind,
  tram = false,
): RoadLine {
  return { id, name, axis, c, from, to, width, kind, tram };
}

export function roadRect(l: RoadLine, pad = 0): Rect {
  const h = l.width / 2 + pad;
  return l.axis === 'x'
    ? { x0: l.from - h, x1: l.to + h, z0: l.c - h, z1: l.c + h }
    : { x0: l.c - h, x1: l.c + h, z0: l.from - h, z1: l.to + h };
}

export function rectsOverlap(a: Rect, b: Rect, margin = 0): boolean {
  return a.x0 < b.x1 + margin && a.x1 > b.x0 - margin && a.z0 < b.z1 + margin && a.z1 > b.z0 - margin;
}

export function buildingRect(b: { x: number; z: number; w: number; d: number }): Rect {
  return { x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 };
}

let cached: City | undefined;

export function getCity(): City {
  cached ??= generateCity(CITY_SEED);
  return cached;
}

export function generateCity(seed: number): City {
  const rng = makeRng(seed);

  const lines: RoadLine[] = [
    line(0, 'Ghanta Ghar Road', 'x', 0, -140, 140, 10, 'main'),
    line(1, 'Chai Patti Lane', 'x', -78, -140, 140, 6.5, 'lane'),
    line(2, 'Mishti Gali', 'x', 82, -140, 74, 6, 'lane'),
    line(3, 'Station Road', 'x', -140, -140, 140, 8, 'street'),
    line(4, 'Nadi Kinara Road', 'x', 140, -140, 140, 8, 'street'),
    line(5, 'Tram Line Road', 'z', 0, -140, 140, 9, 'main', true),
    line(6, 'Dhobi Lane', 'z', -82, -140, 140, 6, 'lane'),
    line(7, 'Kitab Bazaar Road', 'z', 74, -140, 82, 6, 'lane'),
    line(8, 'Pashchim Road', 'z', -140, -140, 140, 8, 'street'),
    line(9, 'Purab Road', 'z', 140, -140, 140, 8, 'street'),
    line(10, 'Chor Gali', 'z', 38, 0, 82, 4, 'gali'),
    line(11, 'Billi Gali', 'z', -40, -78, 0, 4, 'gali'),
  ];

  // --- nodes: every crossing of an east-west line with a north-south line ---
  const nodes: RoadNode[] = [];
  const nodeAt = new Map<string, number>();
  const onLine = new Map<number, number[]>();
  const eps = 0.01;
  for (const h of lines.filter((l) => l.axis === 'x')) {
    for (const v of lines.filter((l) => l.axis === 'z')) {
      const crosses = v.c >= h.from - eps && v.c <= h.to + eps && h.c >= v.from - eps && h.c <= v.to + eps;
      if (!crosses) continue;
      const key = `${v.c}|${h.c}`;
      let id = nodeAt.get(key);
      if (id === undefined) {
        id = nodes.length;
        nodes.push({ id, x: v.c, z: h.c, edges: [], radius: 0 });
        nodeAt.set(key, id);
      }
      for (const l of [h, v]) {
        const list = onLine.get(l.id) ?? [];
        if (!list.includes(id)) list.push(id);
        onLine.set(l.id, list);
      }
    }
  }

  // --- edges: consecutive nodes along each line ---
  const edges: RoadEdge[] = [];
  for (const l of lines) {
    const ids = (onLine.get(l.id) ?? []).slice();
    ids.sort((p, q) => (l.axis === 'x' ? nodes[p]!.x - nodes[q]!.x : nodes[p]!.z - nodes[q]!.z));
    for (let i = 0; i + 1 < ids.length; i++) {
      const a = nodes[ids[i]!]!;
      const b = nodes[ids[i + 1]!]!;
      const e: RoadEdge = {
        id: edges.length,
        a: a.id,
        b: b.id,
        line: l.id,
        axis: l.axis,
        length: Math.hypot(b.x - a.x, b.z - a.z),
        width: l.width,
        kind: l.kind,
      };
      edges.push(e);
      a.edges.push(e.id);
      b.edges.push(e.id);
    }
  }
  for (const n of nodes) {
    let maxHalf = 0;
    for (const eid of n.edges) maxHalf = Math.max(maxHalf, edges[eid]!.width / 2);
    n.radius = maxHalf + 1.5;
  }

  // --- lots: buildings and stalls along both sides of every edge ---
  const roadRects = lines.map((l) => roadRect(l, FOOTPATH[l.kind] + 0.05));
  const buildings: Building[] = [];
  const stalls: Stall[] = [];
  const taken: Rect[] = [];

  const free = (r: Rect) => !roadRects.some((rr) => rectsOverlap(r, rr)) && !taken.some((t) => rectsOverlap(r, t, -0.05));

  // The clock tower is placed first so ordinary lots flow around it.
  const tower: Building = { id: 0, x: 12.6, z: -13.2, w: 6.5, d: 6.5, h: 30, floors: 8, style: 0, face: 2, shop: 0, landmark: 'ghanta-ghar' };
  buildings.push(tower);
  taken.push(buildingRect(tower));

  const stallKinds: StallKind[] = ['chai', 'samosa', 'fruit', 'paan', 'books'];
  const usedStallNames = new Set<string>();

  for (const e of edges) {
    const l = lines[e.line]!;
    const a = nodes[e.a]!;
    const b = nodes[e.b]!;
    const fp = FOOTPATH[l.kind];
    const lo = (l.axis === 'x' ? a.x : a.z) + 1;
    const hi = (l.axis === 'x' ? b.x : b.z) - 1;
    for (const side of [1, -1] as const) {
      let cursor = lo;
      let guard = 0;
      while (cursor < hi - 5 && guard++ < 400) {
        const wantStall = l.kind !== 'gali' && rng.chance(0.13);
        if (wantStall) {
          const along = cursor + 2.4;
          const lateral = l.c + side * (l.width / 2 + fp + 1.5);
          const sx = l.axis === 'x' ? along : lateral;
          const sz = l.axis === 'x' ? lateral : along;
          const r: Rect =
            l.axis === 'x'
              ? { x0: sx - 2.2, x1: sx + 2.2, z0: sz - 1.4, z1: sz + 1.4 }
              : { x0: sx - 1.4, x1: sx + 1.4, z0: sz - 2.2, z1: sz + 2.2 };
          if (free(r)) {
            const kind = rng.pick(stallKinds);
            const options = STALL_NAMES[kind].filter((n) => !usedStallNames.has(n));
            const name = options.length ? rng.pick(options) : rng.pick(STALL_NAMES[kind]);
            usedStallNames.add(name);
            const face: Face = l.axis === 'x' ? (side > 0 ? 3 : 2) : side > 0 ? 1 : 0;
            stalls.push({ id: stalls.length, x: sx, z: sz, face, kind, name });
            taken.push(r);
            cursor += 4.9;
            continue;
          }
        }
        const frontage = rng.range(6.5, 12.5);
        const depth = l.kind === 'gali' ? rng.range(6, 8.5) : rng.range(8, 12.5);
        const floors = l.kind === 'main' ? rng.int(3, 5) : l.kind === 'gali' ? rng.int(2, 3) : rng.int(2, 4);
        if (cursor + frontage > hi) break;
        const along = cursor + frontage / 2;
        const lateral = l.c + side * (l.width / 2 + fp + depth / 2 + 0.08);
        const bld: Building = {
          id: buildings.length,
          x: l.axis === 'x' ? along : lateral,
          z: l.axis === 'x' ? lateral : along,
          w: l.axis === 'x' ? frontage : depth,
          d: l.axis === 'x' ? depth : frontage,
          h: floors * FLOOR_HEIGHT + rng.range(0.3, 0.9),
          floors,
          style: rng.int(0, 5),
          face: l.axis === 'x' ? (side > 0 ? 3 : 2) : side > 0 ? 1 : 0,
          shop: rng.int(0, 15),
        };
        const r = buildingRect(bld);
        if (free(r)) {
          buildings.push(bld);
          taken.push(r);
          cursor += frontage + (rng.chance(0.12) ? rng.range(1.5, 2.6) : rng.range(0, 0.35));
        } else {
          cursor += 1.5;
        }
      }
    }
  }

  // --- trees in the courtyards behind the building rows ---
  const trees: Tree[] = [];
  const half = 165;
  for (let i = 0; i < 260 && trees.length < 46; i++) {
    const x = rng.range(-half + 12, half - 12);
    const z = rng.range(-half + 12, half - 12);
    const r: Rect = { x0: x - 1.6, x1: x + 1.6, z0: z - 1.6, z1: z + 1.6 };
    if (!free(r)) continue;
    if (lines.some((l) => rectsOverlap(r, roadRect(l, FOOTPATH[l.kind] + 2.5)))) continue;
    trees.push({ x, z, size: rng.range(0.8, 1.35) });
    taken.push(r);
  }

  // --- pickup points on the footpath edge ---
  const pickups: PickupPoint[] = [];
  for (const e of edges) {
    if (e.length < 45) continue;
    const l = lines[e.line]!;
    const a = nodes[e.a]!;
    const b = nodes[e.b]!;
    const fractions = e.length > 100 ? [0.3, 0.7] : [rng.range(0.35, 0.65)];
    for (const f of fractions) {
      const side = rng.chance(0.5) ? 1 : -1;
      const along = (l.axis === 'x' ? a.x : a.z) + (l.axis === 'x' ? b.x - a.x : b.z - a.z) * f;
      const lateral = l.c + side * (l.width / 2 + Math.min(FOOTPATH[l.kind], 1.2) * 0.6);
      const x = l.axis === 'x' ? along : lateral;
      const z = l.axis === 'x' ? lateral : along;
      const rx = l.axis === 'x' ? along : l.c;
      const rz = l.axis === 'x' ? l.c : along;
      let label = l.name;
      let best = 26;
      for (const s of stalls) {
        const dist = Math.hypot(s.x - x, s.z - z);
        if (dist < best) {
          best = dist;
          label = `${s.name}, ${l.name}`;
        }
      }
      if (Math.hypot(x - tower.x, z - tower.z) < 40) label = `Ghanta Ghar, ${l.name}`;
      const face: Face = l.axis === 'x' ? (side > 0 ? 3 : 2) : side > 0 ? 1 : 0;
      pickups.push({ id: pickups.length, x, z, rx, rz, edge: e.id, face, label });
    }
  }

  return { seed, name: 'Purana Bazaar', half, lines, nodes, edges, buildings, stalls, trees, pickups };
}

/** Unit vector for the direction a face points. */
export function faceDir(face: Face): { x: number; z: number } {
  return face === 0 ? { x: 1, z: 0 } : face === 1 ? { x: -1, z: 0 } : face === 2 ? { x: 0, z: 1 } : { x: 0, z: -1 };
}
