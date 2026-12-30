import * as THREE from 'three/webgpu';
import type { PersonalityId } from '@autowala/shared';
import { GeoBuilder, PRIM, prim, rgb, type RGB } from '../render/geo.ts';

export interface PersonLook {
  shirt: RGB;
  pants: RGB;
  skin: RGB;
  hair: RGB;
  /** Small extra that makes each passenger readable at a glance. */
  prop?: 'briefcase' | 'nightcap' | 'pigtails' | 'cap' | 'jhola' | 'umbrella' | 'tiffin';
}

const SKIN: RGB[] = [rgb(0xc68642), rgb(0x8d5524), rgb(0xe0ac69), rgb(0xa9714b)];

export const PASSENGER_LOOK: Record<PersonalityId, PersonLook> = {
  jaldi: { shirt: rgb(0xf4f4f4), pants: rgb(0x23304a), skin: SKIN[0], hair: rgb(0x151515), prop: 'briefcase' },
  neend: { shirt: rgb(0x4a78d6), pants: rgb(0xd8d2c0), skin: SKIN[3], hair: rgb(0x1c1410), prop: 'nightcap' },
  pinky: { shirt: rgb(0xe84a9c), pants: rgb(0x6a2c91), skin: SKIN[2], hair: rgb(0x1a0f0a), prop: 'pigtails' },
  molbhav: { shirt: rgb(0xc98a1b), pants: rgb(0x3b3b3b), skin: SKIN[1], hair: rgb(0x151515), prop: 'jhola' },
  chacha: { shirt: rgb(0x7a9a3a), pants: rgb(0xe8e2d0), skin: SKIN[0], hair: rgb(0xcfcfcf), prop: 'umbrella' },
  bhukkad: { shirt: rgb(0xe07b1f), pants: rgb(0x2f3e5c), skin: SKIN[3], hair: rgb(0x1c1410), prop: 'tiffin' },
};

export const DRIVER_LOOK: PersonLook = { shirt: rgb(0xb98a4e), pants: rgb(0x6b5a45), skin: SKIN[1], hair: rgb(0x111111), prop: 'cap' };

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

export interface Person {
  group: THREE.Group;
  /** Right arm pivot, for waving. */
  arm: THREE.Group;
}

/**
 * A simple stylised figure about 1.65 m tall, feet at y = 0, facing +Z.
 * Seated figures have their hips at y = 0.
 */
export function makePerson(look: PersonLook, seated = false): Person {
  const g = new GeoBuilder();
  const hip = seated ? 0 : 0.82;
  if (seated) {
    for (const x of [-0.11, 0.11]) {
      prim(g, PRIM.box, null, x, 0.06, 0.22, 0.15, 0.15, 0.46, look.pants);
      prim(g, PRIM.box, null, x, -0.18, 0.44, 0.13, 0.4, 0.14, look.pants);
    }
  } else {
    for (const x of [-0.1, 0.1]) prim(g, PRIM.box, null, x, 0.41, 0, 0.15, 0.82, 0.17, look.pants);
  }
  prim(g, PRIM.box, null, 0, hip + 0.3, 0, 0.4, 0.6, 0.24, look.shirt);
  prim(g, PRIM.cyl6, null, 0, hip + 0.64, 0, 0.12, 0.1, 0.12, look.skin);
  prim(g, PRIM.ball, null, 0, hip + 0.82, 0, 0.27, 0.3, 0.27, look.skin);
  prim(g, PRIM.ball, null, 0, hip + 0.88, -0.03, 0.29, 0.24, 0.28, look.hair);
  // left arm hangs (or rests on the lap when seated)
  prim(g, PRIM.box, null, -0.26, hip + 0.3, seated ? 0.1 : 0, 0.1, 0.56, 0.11, look.shirt, seated ? -0.7 : 0);
  if (look.prop === 'briefcase') prim(g, PRIM.box, null, -0.3, hip - (seated ? -0.12 : 0.1), seated ? 0.3 : 0.02, 0.1, 0.28, 0.4, rgb(0x4a2f1b));
  if (look.prop === 'nightcap') prim(g, PRIM.cone, null, 0.03, hip + 1.06, -0.04, 0.26, 0.3, 0.26, rgb(0xf2f2f2), -0.35);
  if (look.prop === 'cap') prim(g, PRIM.cyl, null, 0, hip + 0.98, 0.03, 0.3, 0.08, 0.34, rgb(0x3a3a3a));
  if (look.prop === 'pigtails') for (const x of [-0.17, 0.17]) prim(g, PRIM.ball, null, x, hip + 0.8, -0.08, 0.14, 0.2, 0.14, look.hair);
  if (look.prop === 'jhola') {
    // Cloth shoulder bag: the strap runs from the right shoulder across the chest to the bag at the left hip.
    const cloth = rgb(0xe9dfc4);
    prim(g, PRIM.box, null, -0.05, hip + 0.34, 0.125, 0.05, 0.66, 0.02, cloth, 0, 0, -0.74);
    prim(g, PRIM.box, null, -0.05, hip + 0.34, -0.125, 0.05, 0.66, 0.02, cloth, 0, 0, -0.74);
    if (seated) prim(g, PRIM.box, null, -0.31, 0.1, 0.2, 0.1, 0.28, 0.32, cloth);
    else prim(g, PRIM.box, null, -0.31, hip - 0.04, 0.02, 0.1, 0.32, 0.34, cloth);
    // a stitched band, so it reads as a bag and not as part of the trousers
    prim(g, PRIM.box, null, -0.315, seated ? 0.17 : hip + 0.04, seated ? 0.2 : 0.02, 0.1, 0.05, seated ? 0.33 : 0.35, rgb(0x8c2f39));
  }
  if (look.prop === 'umbrella') {
    // The spectacles his lines talk about, and a moustache the colour of his hair.
    const frame = rgb(0x1a1a1a);
    for (const x of [-0.06, 0.06]) {
      prim(g, PRIM.box, null, x, hip + 0.85, 0.125, 0.085, 0.07, 0.03, frame);
      // a pale lens inside the frame; without it they read as sunglasses
      prim(g, PRIM.box, null, x, hip + 0.85, 0.13, 0.055, 0.04, 0.03, rgb(0xdfe9ee));
    }
    prim(g, PRIM.box, null, 0, hip + 0.86, 0.13, 0.04, 0.015, 0.02, frame);
    prim(g, PRIM.box, null, 0, hip + 0.775, 0.13, 0.13, 0.03, 0.035, look.hair);
    // A furled black umbrella in the left hand, used as a walking stick: tip down, wooden crook on top.
    const tipY = seated ? -0.38 : 0;
    const z = seated ? 0.34 : 0.1;
    prim(g, PRIM.cone, null, -0.31, tipY + 0.38, z, 0.1, 0.76, 0.1, rgb(0x1d1d24), Math.PI);
    prim(g, PRIM.box, null, -0.31, tipY + 0.81, z, 0.035, 0.1, 0.035, rgb(0x6b4423));
    prim(g, PRIM.box, null, -0.31, tipY + 0.86, z - 0.04, 0.035, 0.035, 0.11, rgb(0x6b4423));
  }
  if (look.prop === 'tiffin') {
    // A three-tier steel tiffin: hanging from the left hand when standing, beside him on the seat when sitting.
    const y = seated ? 0.14 : hip - 0.16;
    const z = seated ? 0.3 : 0.02;
    const steel = rgb(0xc9ced6);
    const clasp = rgb(0x7d848f);
    prim(g, PRIM.cyl, null, -0.33, y, z, 0.2, 0.3, 0.2, steel);
    for (const dy of [-0.05, 0.05]) prim(g, PRIM.cyl, null, -0.33, y + dy, z, 0.215, 0.02, 0.215, clasp);
    prim(g, PRIM.box, null, -0.33, y + 0.17, z, 0.025, 0.05, 0.16, clasp);
  }

  const group = new THREE.Group();
  const body = new THREE.Mesh(g.build(), material);
  body.castShadow = true;
  group.add(body);

  const armGeo = new GeoBuilder();
  prim(armGeo, PRIM.box, null, 0, -0.26, 0, 0.1, 0.56, 0.11, look.shirt);
  prim(armGeo, PRIM.ball, null, 0, -0.58, 0, 0.11, 0.12, 0.11, look.skin);
  const arm = new THREE.Group();
  arm.position.set(0.26, hip + 0.56, 0);
  if (seated) arm.rotation.x = -0.7;
  const armMesh = new THREE.Mesh(armGeo.build(), material);
  armMesh.castShadow = true;
  arm.add(armMesh);
  group.add(arm);

  return { group, arm };
}
