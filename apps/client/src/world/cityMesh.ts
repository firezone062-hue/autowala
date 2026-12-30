import * as THREE from 'three/webgpu';
import { FLOOR_HEIGHT, FOOTPATH, faceDir, makeRng, type Building, type City, type Face, type RoadLine, type Stall } from '@autowala/shared';
import { GeoBuilder, PRIM, prim, rgb, tint, type RGB } from '../render/geo.ts';
import {
  FACADE_STYLES,
  asphaltTexture,
  awningTexture,
  clockTexture,
  facadeTexture,
  footpathTexture,
  groundTexture,
  shopSignAtlas,
  shopTexture,
  stallSignAtlas,
} from '../render/textures.ts';

const EPS = 0.01;
const ROAD_UV = 7;

function perpLinesAt(city: City, l: RoadLine, along: number): RoadLine[] {
  return city.lines.filter((p) => p.axis !== l.axis && Math.abs(p.c - along) < EPS && l.c >= p.from - EPS && l.c <= p.to + EPS);
}

/** A line's surface runs to the far edge of the road it ends on. */
function lineExtent(city: City, l: RoadLine): [number, number] {
  const a = Math.max(0, ...perpLinesAt(city, l, l.from).map((p) => p.width / 2));
  const b = Math.max(0, ...perpLinesAt(city, l, l.to).map((p) => p.width / 2));
  return [l.from - a, l.to + b];
}

/** Rightward direction along a building front, seen from the street. */
function tangent(face: Face): { x: number; z: number } {
  return face === 2 ? { x: 1, z: 0 } : face === 3 ? { x: -1, z: 0 } : face === 0 ? { x: 0, z: -1 } : { x: 0, z: 1 };
}

interface Front {
  n: { x: number; z: number };
  t: { x: number; z: number };
  px: number;
  pz: number;
  frontage: number;
}

function frontOf(b: { x: number; z: number; w: number; d: number; face: Face }): Front {
  const n = faceDir(b.face);
  const halfDepth = (b.face < 2 ? b.w : b.d) / 2;
  return { n, t: tangent(b.face), px: b.x + n.x * halfDepth, pz: b.z + n.z * halfDepth, frontage: b.face < 2 ? b.d : b.w };
}

function frontQuad(
  g: GeoBuilder,
  f: Front,
  along: number,
  y0: number,
  y1: number,
  halfW: number,
  out0: number,
  out1: number,
  uv: [number, number, number, number],
  color: RGB = [1, 1, 1],
): void {
  const at = (s: number, y: number, out: number): [number, number, number] => [f.px + f.t.x * s + f.n.x * out, y, f.pz + f.t.z * s + f.n.z * out];
  g.quad(at(along - halfW, y0, out0), at(along + halfW, y0, out0), at(along + halfW, y1, out1), at(along - halfW, y1, out1), [f.n.x, 0.2, f.n.z], uv, color);
}

const AWNING_COLORS: RGB[] = [rgb(0xd1362f), rgb(0x2f7fd1), rgb(0xf2a91e), rgb(0x2f9d63), rgb(0xe0559a), rgb(0xf4f1de), rgb(0x7a4fd1)];
const BUNTING_COLORS: RGB[] = [rgb(0xff5d8f), rgb(0xffd23f), rgb(0x3ec1d3), rgb(0xff9a3c), rgb(0x6bd66b), rgb(0xb388ff)];
const CANOPY: Record<Stall['kind'], RGB> = {
  chai: rgb(0xc62828),
  samosa: rgb(0xef6c00),
  fruit: rgb(0x2e7d32),
  paan: rgb(0xad1457),
  books: rgb(0x1565c0),
};

export interface CityMesh {
  group: THREE.Group;
  /** Footpath walking lanes for ambient pedestrians. */
  walkways: { axis: 'x' | 'z'; c: number; from: number; to: number; inward: number }[];
}

export function buildCityMesh(city: City): CityMesh {
  const rng = makeRng(city.seed ^ 0x5151);
  const group = new THREE.Group();
  const roads = new GeoBuilder();
  const paths = new GeoBuilder();
  const marks = new GeoBuilder();
  const props = new GeoBuilder();
  const signs = new GeoBuilder();
  const stallSigns = new GeoBuilder();
  const awnings = new GeoBuilder();
  const bunting = new GeoBuilder();
  const clock = new GeoBuilder();
  const upper = FACADE_STYLES.map(() => new GeoBuilder());
  const shops = FACADE_STYLES.map(() => new GeoBuilder());
  const wires: number[] = [];
  const walkways: CityMesh['walkways'] = [];

  const hLines = city.lines.filter((l) => l.axis === 'x');
  const vLines = city.lines.filter((l) => l.axis === 'z');

  // ---------------------------------------------------------------- roads
  const roadQuad = (x0: number, x1: number, z0: number, z1: number) =>
    roads.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [0, 1, 0], [x0 / ROAD_UV, z1 / ROAD_UV, x1 / ROAD_UV, z0 / ROAD_UV]);

  for (const h of hLines) {
    const [a, b] = lineExtent(city, h);
    roadQuad(a, b, h.c - h.width / 2, h.c + h.width / 2);
  }
  for (const v of vLines) {
    const [a, b] = lineExtent(city, v);
    // East-west roads own the junction squares; north-south roads fill the gaps between them.
    const cuts = hLines
      .filter((h) => {
        const [ha, hb] = lineExtent(city, h);
        return v.c >= ha - EPS && v.c <= hb + EPS && h.c + h.width / 2 > a && h.c - h.width / 2 < b;
      })
      .map((h) => [h.c - h.width / 2, h.c + h.width / 2] as const)
      .sort((p, q) => p[0] - q[0]);
    let cursor = a;
    for (const [c0, c1] of cuts) {
      if (c0 > cursor + EPS) roadQuad(v.c - v.width / 2, v.c + v.width / 2, cursor, c0);
      cursor = Math.max(cursor, c1);
    }
    if (b > cursor + EPS) roadQuad(v.c - v.width / 2, v.c + v.width / 2, cursor, b);
  }

  // ---------------------------------------------------------------- footpaths, kerbs, centre lines
  const kerbYellow = rgb(0xe8c21a);
  const kerbBlack = rgb(0x1c1c1c);
  const kerbGrey = rgb(0x8d8779);
  const white = rgb(0xe9e6dc);

  for (const e of city.edges) {
    const l = city.lines[e.line];
    const na = city.nodes[e.a];
    const nb = city.nodes[e.b];
    const fp = FOOTPATH[l.kind];
    const lo = l.axis === 'x' ? na.x : na.z;
    const hi = l.axis === 'x' ? nb.x : nb.z;

    for (const side of [1, -1]) {
      const end = (coord: number, isLow: boolean): number => {
        const perps = perpLinesAt(city, l, coord);
        const open = perps.filter((p) => (side > 0 ? p.to > l.c + EPS : p.from < l.c - EPS));
        if (open.length) {
          const cut = Math.max(...open.map((p) => p.width / 2));
          return isLow ? coord + cut : coord - cut;
        }
        const isLineEnd = Math.abs(coord - (isLow ? l.from : l.to)) < EPS;
        if (isLineEnd && perps.length) {
          const ext = Math.max(...perps.map((p) => p.width / 2 + FOOTPATH[p.kind]));
          return isLow ? coord - ext : coord + ext;
        }
        return coord;
      };
      const s0 = end(lo, true);
      const s1 = end(hi, false);
      if (s1 - s0 < 0.2) continue;
      const mid = (s0 + s1) / 2;
      const len = s1 - s0;
      const lat = l.c + side * (l.width / 2 + fp / 2);
      if (l.axis === 'x') paths.box(mid, 0.065, lat, len, 0.13, fp, { uvU: 2, uvV: 2 });
      else paths.box(lat, 0.065, mid, fp, 0.13, len, { uvU: 2, uvV: 2 });

      // Kerb stones: the black-and-yellow paint is a main-road thing.
      const kLat = l.c + side * (l.width / 2 + 0.09);
      if (l.kind === 'main') {
        const n = Math.max(1, Math.round(len / 1.3));
        const seg = len / n;
        for (let i = 0; i < n; i++) {
          const c = s0 + seg * (i + 0.5);
          const col = i % 2 ? kerbBlack : kerbYellow;
          if (l.axis === 'x') props.box(c, 0.08, kLat, seg, 0.16, 0.18, { color: col });
          else props.box(kLat, 0.08, c, 0.18, 0.16, seg, { color: col });
        }
      } else if (l.kind !== 'gali') {
        if (l.axis === 'x') props.box(mid, 0.075, kLat, len, 0.15, 0.16, { color: kerbGrey });
        else props.box(kLat, 0.075, mid, 0.16, 0.15, len, { color: kerbGrey });
      }

      if (fp >= 1.2) {
        walkways.push({ axis: l.axis, c: l.c + side * (l.width / 2 + fp * 0.55), from: s0 + 1, to: s1 - 1, inward: side });
      }
    }

    // Dashed centre line between junctions.
    if (l.kind === 'main' || l.kind === 'street') {
      const from = lo + na.radius + 1.5;
      const to = hi - nb.radius - 1.5;
      for (let s = from; s + 2.4 < to; s += 6) {
        if (l.axis === 'x') marks.quad([s, 0.012, l.c + 0.08], [s + 2.4, 0.012, l.c + 0.08], [s + 2.4, 0.012, l.c - 0.08], [s, 0.012, l.c - 0.08], [0, 1, 0], [0, 0, 1, 1], white);
        else marks.quad([l.c - 0.08, 0.012, s + 2.4], [l.c + 0.08, 0.012, s + 2.4], [l.c + 0.08, 0.012, s], [l.c - 0.08, 0.012, s], [0, 1, 0], [0, 0, 1, 1], white);
      }
    }
  }

  // Zebra crossings on every arm of a main-road junction.
  for (const node of city.nodes) {
    const isMain = node.edges.some((id) => city.edges[id].kind === 'main');
    if (!isMain) continue;
    for (const id of node.edges) {
      const e = city.edges[id];
      if (e.kind === 'gali') continue;
      const other = city.nodes[e.a === node.id ? e.b : e.a];
      const dx = Math.sign(other.x - node.x);
      const dz = Math.sign(other.z - node.z);
      const dist = node.radius + 1.4;
      const half = e.width / 2 - 0.4;
      for (let o = -half; o < half; o += 1.0) {
        const cx = node.x + dx * dist + (dx === 0 ? o + 0.25 : 0);
        const cz = node.z + dz * dist + (dz === 0 ? o + 0.25 : 0);
        const sx = dx === 0 ? 0.5 : 2.4;
        const sz = dz === 0 ? 0.5 : 2.4;
        marks.quad(
          [cx - sx / 2, 0.012, cz + sz / 2],
          [cx + sx / 2, 0.012, cz + sz / 2],
          [cx + sx / 2, 0.012, cz - sz / 2],
          [cx - sx / 2, 0.012, cz - sz / 2],
          [0, 1, 0],
          [0, 0, 1, 1],
          white,
        );
      }
    }
  }

  // Tram rails set into the road.
  const steel = rgb(0x2b2d30);
  const sett = rgb(0x5a554d);
  for (const l of city.lines.filter((x) => x.tram)) {
    const [a, b] = lineExtent(city, l);
    for (const track of [-2.1, 2.1]) {
      marks.quad([l.c + track - 0.85, 0.008, b], [l.c + track + 0.85, 0.008, b], [l.c + track + 0.85, 0.008, a], [l.c + track - 0.85, 0.008, a], [0, 1, 0], [0, 0, 1, 1], sett);
      for (const rail of [-0.72, 0.72]) {
        const x = l.c + track + rail;
        marks.quad([x - 0.05, 0.016, b], [x + 0.05, 0.016, b], [x + 0.05, 0.016, a], [x - 0.05, 0.016, a], [0, 1, 0], [0, 0, 1, 1], steel);
      }
    }
  }

  // ---------------------------------------------------------------- buildings
  const signAtlas = shopSignAtlas();
  const roofGrey = rgb(0x8f8a82);
  const iron = rgb(0x26282b);
  const tank = rgb(0x1b1b1d);

  const buildOrdinary = (b: Building) => {
    const shade = rng.range(0.84, 1.06);
    const warm = rng.range(-0.03, 0.03);
    const col: RGB = [shade + warm, shade, shade - warm];
    const baysX = Math.max(1, Math.round(b.w / 3.2));
    const baysZ = Math.max(1, Math.round(b.d / 3.2));
    shops[b.style].box(b.x, FLOOR_HEIGHT / 2, b.z, b.w, FLOOR_HEIGHT, b.d, {
      uvU: b.w / Math.max(0.5, baysX / 2),
      uvUz: b.d / Math.max(0.5, baysZ / 2),
      uvV: FLOOR_HEIGHT,
      top: false,
      color: col,
      ao: 0.72,
    });
    const upperH = b.h - FLOOR_HEIGHT;
    upper[b.style].box(b.x, FLOOR_HEIGHT + upperH / 2, b.z, b.w, upperH, b.d, {
      uvU: b.w / baysX,
      uvUz: b.d / baysZ,
      uvV: FLOOR_HEIGHT,
      top: false,
      color: col,
      ao: 0.9,
    });
    const roof = tint(roofGrey, rng.range(0.8, 1.1));
    props.quad(
      [b.x - b.w / 2, b.h, b.z + b.d / 2],
      [b.x + b.w / 2, b.h, b.z + b.d / 2],
      [b.x + b.w / 2, b.h, b.z - b.d / 2],
      [b.x - b.w / 2, b.h, b.z - b.d / 2],
      [0, 1, 0],
      [0, 0, 1, 1],
      roof,
    );
    if (rng.chance(0.55)) {
      const tx = b.x + rng.range(-0.25, 0.25) * b.w;
      const tz = b.z + rng.range(-0.25, 0.25) * b.d;
      prim(props, PRIM.box, null, tx, b.h + 0.5, tz, 1.1, 1.0, 1.1, tint(roofGrey, 0.7));
      prim(props, PRIM.cyl, null, tx, b.h + 1.6, tz, 1.25, 1.2, 1.25, tank);
    }
    if (rng.chance(0.3)) {
      prim(props, PRIM.box, null, b.x - b.w * 0.22, b.h + 1.1, b.z + b.d * 0.2, 2.4, 2.2, 2.4, tint(rgb(new THREE.Color(FACADE_STYLES[b.style].wall).getHex()), 0.8 * shade));
    }

    const f = frontOf(b);
    const signHalf = Math.min(f.frontage / 2 - 0.5, 2.7);
    frontQuad(signs, f, 0, 2.78, 3.66, signHalf, 0.16, 0.16, signAtlas.rect(b.shop));
    prim(
      props,
      PRIM.box,
      null,
      f.px + f.n.x * 0.08,
      3.22,
      f.pz + f.n.z * 0.08,
      b.face < 2 ? 0.14 : signHalf * 2 + 0.16,
      1.0,
      b.face < 2 ? signHalf * 2 + 0.16 : 0.14,
      iron,
    );

    if (rng.chance(0.62)) {
      const half = f.frontage / 2 - 0.3;
      frontQuad(awnings, f, 0, 2.28, 2.72, half, 1.3, 0.06, [0, 0, (half * 2) / 0.9, 1], rng.pick(AWNING_COLORS));
    }

    if (b.floors >= 2 && rng.chance(0.5)) {
      const floor = rng.int(1, b.floors - 1);
      const along = rng.range(-0.25, 0.25) * f.frontage;
      const y = floor * FLOOR_HEIGHT + 0.06;
      const cx = f.px + f.t.x * along + f.n.x * 0.45;
      const cz = f.pz + f.t.z * along + f.n.z * 0.45;
      const wide = 2.5;
      const sx = b.face < 2 ? 0.9 : wide;
      const sz = b.face < 2 ? wide : 0.9;
      props.box(cx, y, cz, sx, 0.12, sz, { color: tint(roofGrey, 0.95), bottom: true });
      // railing
      const rx = f.px + f.t.x * along + f.n.x * 0.88;
      const rz = f.pz + f.t.z * along + f.n.z * 0.88;
      props.box(rx, y + 0.5, rz, b.face < 2 ? 0.05 : wide, 0.9, b.face < 2 ? wide : 0.05, { color: iron });
      if (rng.chance(0.6)) {
        // laundry hung over the railing
        for (let k = 0; k < 3; k++) {
          const s = along + (k - 1) * 0.7;
          const lx = f.px + f.t.x * s + f.n.x * 0.93;
          const lz = f.pz + f.t.z * s + f.n.z * 0.93;
          props.box(lx, y + 0.55, lz, b.face < 2 ? 0.03 : 0.5, 0.7, b.face < 2 ? 0.5 : 0.03, { color: rng.pick(BUNTING_COLORS) });
        }
      }
    }
  };

  const buildTower = (b: Building) => {
    const stone = rgb(0xd8c9a6);
    props.box(b.x, b.h / 2, b.z, b.w, b.h, b.d, { color: stone, ao: 0.72 });
    for (const y of [0.4, 8, 16, 21.4, 27.2]) props.box(b.x, y, b.z, b.w + 0.7, 0.45, b.d + 0.7, { color: tint(stone, 1.08), bottom: true });
    // arched door hints and slit windows
    for (const y of [4, 11.5, 18.5]) {
      for (const face of [0, 1, 2, 3] as Face[]) {
        const f = frontOf({ ...b, face });
        frontQuad(props, f, 0, y, y + 2.6, 0.55, 0.03, 0.03, [0, 0, 1, 1], rgb(0x2a2420));
      }
    }
    for (const face of [0, 1, 2, 3] as Face[]) {
      const f = frontOf({ ...b, face });
      frontQuad(clock, f, 0, 22.1, 26.9, 2.4, 0.05, 0.05, [0, 0, 1, 1]);
    }
    prim(props, PRIM.pyramid, null, b.x, b.h + 2.6, b.z, 10.2, 5.2, 10.2, rgb(0x8c3b2a), 0, Math.PI / 4);
    prim(props, PRIM.cyl, null, b.x, b.h + 6, b.z, 0.16, 2.4, 0.16, iron);
    prim(props, PRIM.ball, null, b.x, b.h + 7.2, b.z, 0.6, 0.6, 0.6, rgb(0xd9a521));
  };

  for (const b of city.buildings) {
    if (b.landmark) buildTower(b);
    else buildOrdinary(b);
  }

  // ---------------------------------------------------------------- stalls
  const stallNames = [...new Set(city.stalls.map((s) => s.name))];
  const stallAtlas = stallSignAtlas(stallNames);
  const wood = rgb(0x7a5230);
  const woodDark = rgb(0x4b321d);
  const steelLight = rgb(0xb9bcc0);
  const base = new THREE.Matrix4();
  const fruitColors: RGB[] = [rgb(0xf28c28), rgb(0xc62828), rgb(0xf2d024), rgb(0x6aa84f), rgb(0x8e44ad)];
  const bookColors: RGB[] = [rgb(0xb23a48), rgb(0x2a6f97), rgb(0xe9c46a), rgb(0x386641), rgb(0xf4f1de), rgb(0x6d597a)];

  for (const s of city.stalls) {
    const n = faceDir(s.face);
    base.makeRotationY(Math.atan2(n.x, n.z)).setPosition(s.x, 0.13, s.z);
    prim(props, PRIM.box, base, 0, 0.45, 0.55, 2.6, 0.9, 0.8, wood);
    prim(props, PRIM.box, base, 0, 0.6, -0.65, 2.6, 1.2, 0.5, woodDark);
    for (const px of [-1.45, 1.45]) for (const pz of [-0.95, 1.05]) prim(props, PRIM.box, base, px, 1.15, pz, 0.07, 2.3, 0.07, woodDark);
    prim(props, PRIM.box, base, 0, 2.36, 0.15, 3.3, 0.07, 2.7, CANOPY[s.kind], 0.13);
    prim(props, PRIM.box, base, 0, 2.05, 1.42, 3.3, 0.42, 0.04, tint(CANOPY[s.kind], 0.8));
    for (const sxp of [-1.9, 1.95]) prim(props, PRIM.cyl6, base, sxp, 0.24, 1.1, 0.34, 0.48, 0.34, rgb(0x2f6fd1));

    if (s.kind === 'chai') {
      prim(props, PRIM.box, base, -0.7, 0.98, 0.55, 0.5, 0.16, 0.5, rgb(0x3a3a3a));
      prim(props, PRIM.cyl, base, -0.7, 1.24, 0.55, 0.36, 0.36, 0.36, steelLight);
      prim(props, PRIM.cone, base, -0.7, 1.5, 0.55, 0.3, 0.16, 0.3, steelLight);
      for (let k = 0; k < 6; k++) prim(props, PRIM.cyl6, base, 0.1 + k * 0.17, 0.96, 0.75, 0.08, 0.11, 0.08, rgb(0xb8742a));
      for (let k = 0; k < 3; k++) prim(props, PRIM.cyl, base, 0.3 + k * 0.32, 1.32, -0.6, 0.24, 0.26, 0.24, rgb(0xe8d9b0));
    } else if (s.kind === 'samosa') {
      prim(props, PRIM.cyl, base, -0.6, 0.98, 0.55, 0.78, 0.16, 0.78, rgb(0x1a1a1a));
      prim(props, PRIM.cone, base, 0.45, 1.08, 0.55, 0.7, 0.36, 0.7, rgb(0xd9952c));
      prim(props, PRIM.box, base, 0.4, 1.24, -0.6, 0.9, 0.08, 0.36, rgb(0xf28c28));
    } else if (s.kind === 'fruit') {
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 3; j++) {
          const c = fruitColors[(i + j) % fruitColors.length];
          prim(props, PRIM.blob, base, -1.0 + i * 0.4, 0.99 + (j === 1 ? 0.08 : 0), 0.32 + j * 0.22, 0.24, 0.22, 0.24, c);
        }
      prim(props, PRIM.box, base, 0, 1.25, -0.6, 2.3, 0.1, 0.4, rgb(0xf2d024));
    } else if (s.kind === 'paan') {
      for (let k = 0; k < 4; k++) prim(props, PRIM.box, base, -0.9 + k * 0.28, 0.93, 0.6, 0.22, 0.05, 0.3, rgb(0x2e7d32));
      for (let k = 0; k < 5; k++) prim(props, PRIM.cyl, base, 0.2 + k * 0.24, 1.0, 0.6, 0.16, 0.2, 0.16, rng.pick(fruitColors));
      prim(props, PRIM.box, base, 0, 1.35, -0.6, 2.2, 0.3, 0.3, rgb(0xd4a017));
    } else {
      for (let k = 0; k < 9; k++) {
        const hgt = rng.range(0.12, 0.5);
        prim(props, PRIM.box, base, -1.1 + k * 0.27, 0.9 + hgt / 2, 0.55 + rng.range(-0.1, 0.1), 0.22, hgt, 0.32, rng.pick(bookColors), 0, rng.range(-0.2, 0.2));
      }
      for (let k = 0; k < 7; k++) prim(props, PRIM.box, base, -1.2 + k * 0.4, 1.78, 1.38, 0.3, 0.4, 0.02, rng.pick(bookColors));
    }

    const f = frontOf({ x: s.x, z: s.z, w: 2.9, d: 2.9, face: s.face });
    frontQuad(stallSigns, f, 0, 1.99, 2.41, 1.55, 0.03, 0.03, stallAtlas.rect(stallNames.indexOf(s.name)));
  }

  // ---------------------------------------------------------------- trees
  const bark = rgb(0x5b4130);
  const leaves: RGB[] = [rgb(0x3f7d3a), rgb(0x4f9a45), rgb(0x2f6b34), rgb(0x6aa84f)];
  for (const t of city.trees) {
    const s = t.size;
    prim(props, PRIM.cyl6, null, t.x, 1.5 * s, t.z, 0.5 * s, 3 * s, 0.5 * s, bark);
    for (let k = 0; k < 4; k++) {
      prim(
        props,
        PRIM.ball,
        null,
        t.x + rng.range(-1.2, 1.2) * s,
        (3.4 + rng.range(0, 1.6)) * s,
        t.z + rng.range(-1.2, 1.2) * s,
        rng.range(2.6, 3.8) * s,
        rng.range(2.0, 2.8) * s,
        rng.range(2.6, 3.8) * s,
        rng.pick(leaves),
        0,
        rng() * 3,
      );
    }
  }

  // ---------------------------------------------------------------- poles, wires, lamps, bunting
  const poleGrey = rgb(0x6f6a61);
  const lampWarm = rgb(0xfff2c4);
  const sag = (a: THREE.Vector3, b: THREE.Vector3, drop: number, steps = 6) => {
    let prev = a;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const p = new THREE.Vector3().lerpVectors(a, b, u);
      p.y -= Math.sin(u * Math.PI) * drop;
      wires.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
  };

  for (const e of city.edges) {
    const l = city.lines[e.line];
    if (l.kind === 'gali') continue;
    const na = city.nodes[e.a];
    const nb = city.nodes[e.b];
    const lo = (l.axis === 'x' ? na.x : na.z) + na.radius + 3;
    const hi = (l.axis === 'x' ? nb.x : nb.z) - nb.radius - 3;
    if (hi - lo < 10) continue;
    const at = (s: number, lat: number, y: number) => (l.axis === 'x' ? new THREE.Vector3(s, y, l.c + lat) : new THREE.Vector3(l.c + lat, y, s));

    // electric poles down one side
    const poleLat = l.width / 2 + 0.4;
    const count = Math.max(2, Math.round((hi - lo) / 27) + 1);
    let prevTop: THREE.Vector3 | null = null;
    for (let i = 0; i < count; i++) {
      const s = lo + ((hi - lo) * i) / (count - 1);
      const p = at(s, poleLat, 0);
      prim(props, PRIM.cyl6, null, p.x, 4.1, p.z, 0.22, 8.2, 0.22, poleGrey);
      prim(props, PRIM.box, null, p.x, 7.6, p.z, l.axis === 'x' ? 0.1 : 1.7, 0.1, l.axis === 'x' ? 1.7 : 0.1, woodDark);
      if (rng.chance(0.3)) prim(props, PRIM.box, null, p.x, 5.6, p.z, 0.7, 0.9, 0.7, rgb(0x7d8588));
      const top = at(s, poleLat, 7.7);
      if (prevTop) {
        for (const off of [-0.7, 0, 0.7]) {
          const o = l.axis === 'x' ? new THREE.Vector3(0, 0, off) : new THREE.Vector3(off, 0, 0);
          sag(prevTop.clone().add(o), top.clone().add(o), 0.55);
        }
      }
      // the famous tangle: service wires running to buildings across the street
      for (let k = 0; k < 3; k++) {
        sag(at(s, poleLat, rng.range(6.4, 7.5)), at(s + rng.range(-9, 9), -(l.width / 2 + FOOTPATH[l.kind] + 0.1), rng.range(4, 8.5)), rng.range(0.3, 0.9), 5);
      }
      prevTop = top;
    }

    // street lamps on the other side of main roads and streets
    if (l.kind === 'main' || l.kind === 'street') {
      const n = Math.max(1, Math.round((hi - lo) / 34));
      for (let i = 0; i < n; i++) {
        const s = lo + ((hi - lo) * (i + 0.5)) / n;
        const p = at(s, -(l.width / 2 + 0.45), 0);
        const arm = at(s, -(l.width / 2 - 0.9), 6.6);
        prim(props, PRIM.cyl6, null, p.x, 3.4, p.z, 0.16, 6.8, 0.16, rgb(0x33373b));
        prim(props, PRIM.box, null, (p.x + arm.x) / 2, 6.7, (p.z + arm.z) / 2, l.axis === 'x' ? 0.08 : 1.4, 0.08, l.axis === 'x' ? 1.4 : 0.08, rgb(0x33373b));
        prim(props, PRIM.box, null, arm.x, 6.6, arm.z, 0.5, 0.14, 0.5, lampWarm);
      }
    }

    // festival bunting strung across the narrower lanes
    if (l.kind === 'lane') {
      const reach = l.width / 2 + FOOTPATH[l.kind];
      for (let s = lo + 4; s < hi - 4; s += rng.range(15, 24)) {
        const a = at(s, -reach, 5.6);
        const b = at(s + rng.range(-2, 2), reach, 5.6);
        const flags = 14;
        let prev = a;
        for (let i = 1; i <= flags; i++) {
          const u = i / flags;
          const p = new THREE.Vector3().lerpVectors(a, b, u);
          p.y -= Math.sin(u * Math.PI) * 0.7;
          wires.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
          const mid = new THREE.Vector3().lerpVectors(prev, p, 0.5);
          bunting.tri([prev.x, prev.y, prev.z], [p.x, p.y, p.z], [mid.x, mid.y - 0.42, mid.z], [0, 0, 1], BUNTING_COLORS[i % BUNTING_COLORS.length]);
          prev = p;
        }
      }
    }
  }

  // ---------------------------------------------------------------- street life that stands still
  const cowColors: RGB[] = [rgb(0xf1ece2), rgb(0x8a5a3c), rgb(0x2b2b2b), rgb(0xd9c7a8)];
  const wide = city.edges.filter((e) => e.kind === 'main' || e.kind === 'street');
  for (let i = 0; i < 6; i++) {
    const e = rng.pick(wide);
    const l = city.lines[e.line];
    const na = city.nodes[e.a];
    const nb = city.nodes[e.b];
    const s = rng.range((l.axis === 'x' ? na.x : na.z) + 14, (l.axis === 'x' ? nb.x : nb.z) - 14);
    const lat = l.c + (rng.chance(0.5) ? 1 : -1) * (l.width / 2 + FOOTPATH[l.kind] * 0.5);
    const x = l.axis === 'x' ? s : lat;
    const z = l.axis === 'x' ? lat : s;
    if (city.pickups.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
    base.makeRotationY((l.axis === 'x' ? Math.PI / 2 : 0) + (rng.chance(0.5) ? Math.PI : 0)).setPosition(x, 0.13, z);
    const c = rng.pick(cowColors);
    prim(props, PRIM.box, base, 0, 0.95, 0, 0.6, 0.62, 1.5, c);
    prim(props, PRIM.box, base, 0, 1.15, 0.95, 0.36, 0.42, 0.5, c);
    prim(props, PRIM.box, base, 0, 1.02, 1.24, 0.26, 0.2, 0.18, tint(c, 0.75));
    prim(props, PRIM.ball, base, 0, 1.36, -0.2, 0.34, 0.26, 0.4, tint(c, 0.92));
    for (const hx of [-0.14, 0.14]) prim(props, PRIM.cone, base, hx, 1.46, 0.98, 0.07, 0.2, 0.07, rgb(0xd8d2c4));
    for (const lx of [-0.2, 0.2]) for (const lz of [-0.55, 0.55]) prim(props, PRIM.box, base, lx, 0.33, lz, 0.13, 0.66, 0.13, tint(c, 0.9));
  }
  // red post boxes and bins near stalls
  for (const s of city.stalls) {
    if (!rng.chance(0.35)) continue;
    const t = tangent(s.face);
    const x = s.x + t.x * 2.7;
    const z = s.z + t.z * 2.7;
    if (rng.chance(0.5)) {
      prim(props, PRIM.cyl, null, x, 0.73, z, 0.42, 1.2, 0.42, rgb(0xc1121f));
      prim(props, PRIM.ball, null, x, 1.33, z, 0.44, 0.3, 0.44, rgb(0x9d0d18));
    } else {
      prim(props, PRIM.cyl6, null, x, 0.55, z, 0.5, 0.84, 0.5, rgb(0x2a7f62));
    }
  }

  // ---------------------------------------------------------------- meshes
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, receive: boolean) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  };

  const gt = groundTexture();
  gt.repeat.set(70, 70);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  ground.receiveShadow = true;
  group.add(ground);

  add(roads.build(), new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.93 }), false, true);
  add(paths.build(), new THREE.MeshStandardMaterial({ map: footpathTexture(), vertexColors: true, roughness: 0.95 }), false, true);
  add(
    marks.build(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    false,
    true,
  );
  FACADE_STYLES.forEach((_s, i) => {
    if (upper[i].vertexCount) add(upper[i].build(), new THREE.MeshStandardMaterial({ map: facadeTexture(i), vertexColors: true, roughness: 0.92 }), true, true);
    if (shops[i].vertexCount) add(shops[i].build(), new THREE.MeshStandardMaterial({ map: shopTexture(i), vertexColors: true, roughness: 0.88 }), true, true);
  });
  add(props.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), true, true);
  add(signs.build(), new THREE.MeshStandardMaterial({ map: signAtlas.texture, roughness: 0.65 }), false, false);
  add(stallSigns.build(), new THREE.MeshStandardMaterial({ map: stallAtlas.texture, roughness: 0.65 }), false, false);
  add(clock.build(), new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.6 }), false, false);
  add(awnings.build(), new THREE.MeshStandardMaterial({ map: awningTexture(), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), true, false);
  add(bunting.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), false, false);

  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  const wireMesh = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x17181a }));
  wireMesh.matrixAutoUpdate = false;
  group.add(wireMesh);

  return { group, walkways };
}
