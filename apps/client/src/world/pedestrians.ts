import * as THREE from 'three/webgpu';
import { makeRng } from '@autowala/shared';
import type { CityMesh } from './cityMesh.ts';

interface Walker {
  axis: 'x' | 'z';
  c: number;
  from: number;
  span: number;
  inward: number;
  speed: number;
  phase: number;
  dodge: number;
}

const SHIRTS = [0xd1495b, 0xedae49, 0x00798c, 0x30638e, 0xf4f1de, 0x8f2d56, 0x7cb518, 0xff9f1c, 0x9b5de5];
const PANTS = [0x2b2d42, 0x5c677d, 0x6b4f3a, 0x3a5a40, 0xd8d2c0];
const SKIN = [0xc68642, 0x8d5524, 0xe0ac69, 0xa9714b];

/**
 * Ambient pedestrians on the footpaths. Their positions come from the shared
 * clock, so they cost the server nothing and every player sees the same crowd.
 * They are scenery only: they step aside for the auto and are never hit.
 */
export class Pedestrians {
  readonly group = new THREE.Group();
  private readonly walkers: Walker[] = [];
  private readonly legs: THREE.InstancedMesh;
  private readonly torso: THREE.InstancedMesh;
  private readonly head: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3(1, 1, 1);

  constructor(walkways: CityMesh['walkways'], count: number, seed: number) {
    const rng = makeRng(seed);
    const usable = walkways.filter((w) => w.to - w.from > 12);
    const n = usable.length ? count : 0;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    this.legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.82, 0.2), mat, n);
    this.torso = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.6, 0.24), mat, n);
    this.head = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.15, 1), mat, n);
    const color = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const w = rng.pick(usable);
      this.walkers.push({
        axis: w.axis,
        c: w.c + rng.range(-0.25, 0.25),
        from: w.from,
        span: w.to - w.from,
        inward: w.inward,
        speed: rng.range(0.9, 1.5),
        phase: rng.range(0, 1000),
        dodge: 0,
      });
      this.legs.setColorAt(i, color.setHex(rng.pick(PANTS)));
      this.torso.setColorAt(i, color.setHex(rng.pick(SHIRTS)));
      this.head.setColorAt(i, color.setHex(rng.pick(SKIN)));
    }
    for (const mesh of [this.legs, this.torso, this.head]) {
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  /** timeSec: shared server time. (px, pz): the player's auto, which walkers step away from. */
  update(timeSec: number, dt: number, px: number, pz: number): void {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      const d = (timeSec * w.speed + w.phase) % (w.span * 2);
      const forward = d < w.span;
      const along = w.from + (forward ? d : w.span * 2 - d);
      let x = w.axis === 'x' ? along : w.c;
      let z = w.axis === 'x' ? w.c : along;
      const near = Math.hypot(x - px, z - pz) < 3.2;
      w.dodge += ((near ? 1 : 0) - w.dodge) * Math.min(1, dt * 7);
      if (w.axis === 'x') z += w.inward * w.dodge * 0.9;
      else x += w.inward * w.dodge * 0.9;
      const yaw = w.axis === 'x' ? (forward ? Math.PI / 2 : -Math.PI / 2) : forward ? 0 : Math.PI;
      const bob = Math.abs(Math.sin(timeSec * w.speed * 4 + w.phase)) * 0.05 + w.dodge * 0.12;
      this.q.setFromAxisAngle(this.up, yaw);
      this.m.compose(this.p.set(x, 0.13 + 0.41 + bob, z), this.q, this.s);
      this.legs.setMatrixAt(i, this.m);
      this.m.compose(this.p.set(x, 0.13 + 1.12 + bob, z), this.q, this.s);
      this.torso.setMatrixAt(i, this.m);
      this.m.compose(this.p.set(x, 0.13 + 1.58 + bob, z), this.q, this.s);
      this.head.setMatrixAt(i, this.m);
    }
    this.legs.instanceMatrix.needsUpdate = true;
    this.torso.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
  }
}
