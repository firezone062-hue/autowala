import * as THREE from 'three/webgpu';

export type RGB = [number, number, number];
type V3 = [number, number, number];

export interface BoxOpts {
  color?: RGB;
  /** Multiplier applied to the bottom edge of side faces: cheap baked ambient occlusion. */
  ao?: number;
  /** Metres per texture repeat along the width of side faces. Omit for 0..1. */
  uvU?: number;
  /** Same as uvU but for faces that run along z. Defaults to uvU. */
  uvUz?: number;
  /** Metres per texture repeat up the height of side faces. Omit for 0..1. */
  uvV?: number;
  top?: boolean;
  bottom?: boolean;
  sides?: boolean;
  topColor?: RGB;
}

const WHITE: RGB = [1, 1, 1];

/**
 * Merges many simple shapes into one geometry with vertex colours.
 * A whole street of buildings becomes a handful of draw calls.
 */
export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  /** a, b, c, d run counter-clockwise seen from outside, starting bottom-left. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: [number, number, number, number] = [0, 0, 1, 1], bottom: RGB = WHITE, top: RGB = bottom): this {
    const base = this.vertexCount;
    this.pos.push(...a, ...b, ...c, ...d);
    this.nor.push(...n, ...n, ...n, ...n);
    this.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    this.col.push(...bottom, ...bottom, ...top, ...top);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  tri(a: V3, b: V3, c: V3, n: V3, color: RGB): this {
    const base = this.vertexCount;
    this.pos.push(...a, ...b, ...c);
    this.nor.push(...n, ...n, ...n);
    this.uv.push(0, 0, 1, 0, 0.5, 1);
    this.col.push(...color, ...color, ...color);
    this.idx.push(base, base + 1, base + 2);
    return this;
  }

  /** Axis-aligned box centred at (cx, cy, cz). */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, o: BoxOpts = {}): this {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    const color = o.color ?? WHITE;
    const ao = o.ao ?? 1;
    const low: RGB = [color[0] * ao, color[1] * ao, color[2] * ao];
    const v1 = o.uvV ? sy / o.uvV : 1;
    const ux = o.uvU ? sx / o.uvU : 1;
    const uz = o.uvUz ? sz / o.uvUz : o.uvU ? sz / o.uvU : 1;
    if (o.sides !== false) {
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [0, 0, ux, v1], low, color);
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [0, 0, ux, v1], low, color);
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [0, 0, uz, v1], low, color);
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [0, 0, uz, v1], low, color);
    }
    if (o.top !== false) {
      const tc = o.topColor ?? color;
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [0, 0, ux, uz], tc, tc);
    }
    if (o.bottom) {
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0, ux, uz], low, low);
    }
    return this;
  }

  /** Appends any geometry, transformed and tinted with one colour. */
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, color: RGB): this {
    const base = this.vertexCount;
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const t = geo.getAttribute('uv');
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
      this.col.push(color[0], color[1], color[2]);
    }
    const index = geo.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.vertexCount > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Shared unit primitives for GeoBuilder.add(). */
export const PRIM = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 10),
  pyramid: new THREE.ConeGeometry(0.5, 1, 4),
  ball: new THREE.IcosahedronGeometry(0.5, 1),
  blob: new THREE.IcosahedronGeometry(0.5, 0),
};

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

/**
 * Places a unit primitive: scaled, rotated, positioned in a local frame, then
 * moved by `base` (the object's own transform in the world).
 */
export function prim(
  b: GeoBuilder,
  geo: THREE.BufferGeometry,
  base: THREE.Matrix4 | null,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: RGB,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  _p.set(x, y, z);
  _q.setFromEuler(_e.set(rx, ry, rz));
  _s.set(sx, sy, sz);
  _m.compose(_p, _q, _s);
  if (base) _m.premultiply(base);
  b.add(geo, _m, color);
}

export function rgb(hex: number): RGB {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

export function tint(c: RGB, f: number): RGB {
  return [c[0] * f, c[1] * f, c[2] * f];
}
