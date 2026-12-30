import * as THREE from 'three/webgpu';
import { TRAFFIC_TYPES, makeRng } from '@autowala/shared';
import { GeoBuilder, PRIM, prim, rgb, tint, type RGB } from '../render/geo.ts';
import { makePerson, type PersonLook } from '../world/people.ts';
import { AutoModel, TRAFFIC_AUTO_COLORS } from './AutoModel.ts';
import { WHEEL_RADIUS } from './AutoPhysics.ts';

const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.3 });
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

const K: RGB = rgb(0x111214);
const GLASS: RGB = rgb(0x18222b);
const CAR_COLORS: RGB[] = [rgb(0xf2f2f2), rgb(0xb3261e), rgb(0x9aa3ad), rgb(0x2a5ea8), rgb(0x6d4c41), rgb(0x2e7d5b)];
const RIDER_SHIRTS: RGB[] = [rgb(0x3f88c5), rgb(0xf49d37), rgb(0xd72638), rgb(0x8cb369), rgb(0xf4f1de)];

function rider(seed: number): PersonLook {
  const rng = makeRng(seed);
  return { shirt: rng.pick(RIDER_SHIRTS), pants: rgb(0x2b2d42), skin: rgb(rng.pick([0xc68642, 0x8d5524, 0xa9714b])), hair: rgb(0x151515) };
}

function sedan(body: RGB, taxi: boolean, L: number, W: number): THREE.Group {
  const g = new GeoBuilder();
  prim(g, PRIM.box, null, 0, 0.56, 0, W, 0.5, L, body);
  prim(g, PRIM.box, null, 0, 1.05, -0.15, W - 0.22, 0.5, L * 0.5, body);
  // windows are dark panels sitting just proud of the cabin
  for (const x of [-(W / 2 - 0.1), W / 2 - 0.1]) prim(g, PRIM.box, null, x, 1.07, -0.15, 0.02, 0.34, L * 0.44, GLASS);
  prim(g, PRIM.box, null, 0, 1.07, -0.15 + L * 0.25, W - 0.42, 0.36, 0.02, GLASS);
  prim(g, PRIM.box, null, 0, 1.07, -0.15 - L * 0.25, W - 0.42, 0.36, 0.02, GLASS);
  prim(g, PRIM.box, null, 0, 0.36, L / 2, W + 0.04, 0.16, 0.12, rgb(0x33363a));
  prim(g, PRIM.box, null, 0, 0.36, -L / 2, W + 0.04, 0.16, 0.12, rgb(0x33363a));
  for (const x of [-(W / 2 - 0.3), W / 2 - 0.3]) {
    prim(g, PRIM.box, null, x, 0.62, L / 2 + 0.01, 0.3, 0.14, 0.03, rgb(0xfff3c4));
    prim(g, PRIM.box, null, x, 0.62, -L / 2 - 0.01, 0.3, 0.12, 0.03, rgb(0xb3131b));
  }
  for (const x of [-(W / 2 - 0.08), W / 2 - 0.08]) for (const z of [-L * 0.3, L * 0.3]) prim(g, PRIM.cyl, null, x, 0.3, z, 0.6, 0.2, 0.6, K, 0, 0, Math.PI / 2);
  if (taxi) {
    for (const x of [-(W / 2 + 0.005), W / 2 + 0.005]) prim(g, PRIM.box, null, x, 0.62, 0, 0.02, 0.12, L * 0.9, rgb(0x1f4fa3));
    prim(g, PRIM.box, null, 0, 1.38, -0.15, 0.5, 0.16, 0.2, rgb(0x111111));
    prim(g, PRIM.box, null, 0, 1.36, -0.15, 0.3, 0.1, 0.24, body);
  }
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(g.build(), paint);
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}

function scooter(seed: number): THREE.Group {
  const rng = makeRng(seed);
  const c = rng.pick(CAR_COLORS);
  const g = new GeoBuilder();
  for (const z of [-0.6, 0.62]) prim(g, PRIM.cyl, null, 0, 0.22, z, 0.44, 0.12, 0.44, K, 0, 0, Math.PI / 2);
  prim(g, PRIM.box, null, 0, 0.42, -0.25, 0.4, 0.34, 0.95, c);
  prim(g, PRIM.box, null, 0, 0.3, 0.2, 0.36, 0.08, 0.5, tint(c, 0.7));
  prim(g, PRIM.box, null, 0, 0.72, 0.58, 0.4, 0.75, 0.1, c, -0.25);
  prim(g, PRIM.box, null, 0, 0.66, -0.3, 0.34, 0.1, 0.7, rgb(0x2a2a2a));
  prim(g, PRIM.cyl6, null, 0, 1.08, 0.52, 0.04, 0.6, 0.04, rgb(0x777a7f), 0, 0, Math.PI / 2);
  prim(g, PRIM.ball, null, 0, 0.95, 0.66, 0.16, 0.16, 0.1, rgb(0xfff3c4));
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(g.build(), paint);
  mesh.castShadow = true;
  group.add(mesh);
  const p = makePerson(rider(seed + 3), true);
  p.group.position.set(0, 0.74, -0.28);
  p.arm.rotation.x = -1.2;
  group.add(p.group);
  // helmet
  const helmet = new THREE.Mesh(PRIM.ball, new THREE.MeshStandardMaterial({ color: rng.pick([0xd72638, 0x1b1b1b, 0xf2f2f2, 0x2a5ea8]), roughness: 0.3 }));
  helmet.scale.set(0.34, 0.34, 0.36);
  helmet.position.set(0, 0.74 + 0.84, -0.29);
  group.add(helmet);
  return group;
}

function thela(seed: number): THREE.Group {
  const rng = makeRng(seed);
  const wood = rgb(0x8a5a2b);
  const g = new GeoBuilder();
  prim(g, PRIM.box, null, 0, 0.78, 0.15, 1.3, 0.1, 2.0, wood);
  for (const x of [-0.72, 0.72]) {
    prim(g, PRIM.cyl, null, x, 0.42, 0.15, 0.84, 0.06, 0.84, rgb(0x3a2a1a), 0, 0, Math.PI / 2);
    prim(g, PRIM.cyl, null, x, 0.42, 0.15, 0.2, 0.08, 0.2, wood, 0, 0, Math.PI / 2);
  }
  for (const x of [-0.5, 0.5]) prim(g, PRIM.box, null, x, 0.9, -1.15, 0.05, 0.05, 0.7, wood);
  prim(g, PRIM.box, null, 0, 0.36, 1.0, 0.08, 0.72, 0.08, wood);
  const veg: RGB[] = [rgb(0xd62828), rgb(0x6aa84f), rgb(0x9b5de5), rgb(0xf2c14e), rgb(0xf28c28), rgb(0x2e7d32)];
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 6; j++) {
      prim(g, PRIM.blob, null, -0.45 + i * 0.3 + rng.range(-0.04, 0.04), 0.93 + rng.range(0, 0.12), -0.6 + j * 0.3, 0.26, 0.22, 0.26, veg[(i * 2 + j) % veg.length]);
    }
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(g.build(), matte);
  mesh.castShadow = true;
  group.add(mesh);
  const p = makePerson({ shirt: rgb(0xe9e2d0), pants: rgb(0x5a6b7a), skin: rgb(0x8d5524), hair: rgb(0x222222) });
  p.group.position.set(0, 0, -1.65);
  p.arm.rotation.x = -1.2;
  group.add(p.group);
  return group;
}

export interface TrafficModel {
  group: THREE.Group;
  /** Called every frame with distance travelled, for anything that should animate. */
  animate?: (spin: number) => void;
}

/** Builds the model for a traffic type. Origin is on the ground under the centre; forward is +Z. */
export function makeTrafficModel(typeIndex: number, seed: number): TrafficModel {
  const type = TRAFFIC_TYPES[typeIndex];
  const rng = makeRng(seed * 31 + 5);
  switch (type.id) {
    case 'taxi':
      return { group: sedan(rgb(0xf5c400), true, type.length, type.width) };
    case 'car':
      return { group: sedan(rng.pick(CAR_COLORS), false, type.length, type.width) };
    case 'scooter':
      return { group: scooter(seed) };
    case 'thela':
      return { group: thela(seed) };
    default: {
      const auto = new AutoModel(TRAFFIC_AUTO_COLORS);
      const group = new THREE.Group();
      // The auto model's origin is the chassis centre, which rides about 0.47 m above the road.
      auto.group.position.y = 0.3 + WHEEL_RADIUS - 0.03;
      group.add(auto.group);
      return { group, animate: (spin) => auto.setPose([0.22, 0.22, 0.22], spin, 0, { roll: 0, pitch: 0 }) };
    }
  }
}
