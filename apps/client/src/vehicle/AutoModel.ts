import * as THREE from 'three/webgpu';
import { GeoBuilder, PRIM, prim, rgb, type RGB } from '../render/geo.ts';
import { autoDecalTexture } from '../render/textures.ts';
import { DRIVER_LOOK, makePerson } from '../world/people.ts';
import { WHEELS, WHEEL_RADIUS } from './AutoPhysics.ts';

export interface AutoColors {
  body: RGB;
  roof: RGB;
}

export const CLASSIC_COLORS: AutoColors = { body: rgb(0x0f7a3a), roof: rgb(0xf7c61a) };
export const TRAFFIC_AUTO_COLORS: AutoColors = { body: rgb(0x1a1a1c), roof: rgb(0xf2b705) };

const K: RGB = rgb(0x101113);
const SEAT: RGB = rgb(0x6a1a1a);
const METAL: RGB = rgb(0xa9adb3);
const AMBER: RGB = rgb(0xff9d1c);
const MARIGOLD: RGB = rgb(0xff8a00);

const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.25 });
const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.2 });
const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });

let wheelGeo: THREE.BufferGeometry | undefined;
function wheelGeometry(): THREE.BufferGeometry {
  if (wheelGeo) return wheelGeo;
  const g = new GeoBuilder();
  // The axle runs along x, so the wheel spins about x.
  prim(g, PRIM.cyl, null, 0, 0, 0, WHEEL_RADIUS * 2, 0.12, WHEEL_RADIUS * 2, K, 0, 0, Math.PI / 2);
  prim(g, PRIM.cyl, null, 0, 0, 0, WHEEL_RADIUS * 1.05, 0.13, WHEEL_RADIUS * 1.05, METAL, 0, 0, Math.PI / 2);
  prim(g, PRIM.box, null, 0, 0, 0, 0.14, 0.05, WHEEL_RADIUS * 1.5, rgb(0x55595e));
  wheelGeo = g.build();
  return wheelGeo;
}

let decal: THREE.Texture | undefined;

export class AutoModel {
  readonly group = new THREE.Group();
  /** Everything above the wheels. Leans to sell weight transfer. */
  readonly body = new THREE.Group();
  readonly wheels: THREE.Mesh[] = [];
  /** Where a passenger sits. */
  readonly passengerSeat = new THREE.Group();
  readonly headlight: THREE.SpotLight | null;
  private readonly headlampMat: THREE.MeshStandardMaterial;
  private readonly tailMat: THREE.MeshStandardMaterial;
  private readonly steerPivot = new THREE.Group();

  constructor(colors: AutoColors = CLASSIC_COLORS, opts: { withLight?: boolean; plate?: string } = {}) {
    const G = colors.body;
    const Y = colors.roof;
    const g = new GeoBuilder();

    // floor, tub and seats
    prim(g, PRIM.box, null, 0, -0.17, -0.2, 1.2, 0.07, 2.3, K);
    for (const x of [-0.6, 0.6]) {
      prim(g, PRIM.box, null, x, 0.12, -0.75, 0.06, 0.6, 1.15, G);
      prim(g, PRIM.box, null, x * 1.01, 0.41, -0.75, 0.07, 0.08, 1.17, Y);
    }
    prim(g, PRIM.box, null, 0, 0.12, -1.3, 1.26, 0.6, 0.06, G);
    prim(g, PRIM.box, null, 0, 0.41, -1.305, 1.27, 0.08, 0.07, Y);
    prim(g, PRIM.box, null, 0, 0.0, -1.1, 1.1, 0.35, 0.35, G);
    prim(g, PRIM.box, null, 0, 0.03, -0.72, 1.08, 0.16, 0.5, SEAT);
    prim(g, PRIM.box, null, 0, 0.38, -1.0, 1.08, 0.6, 0.12, SEAT);
    prim(g, PRIM.box, null, 0, 0.1, -0.12, 1.14, 0.55, 0.05, G);
    prim(g, PRIM.cyl6, null, 0, 0.42, -0.12, 0.04, 1.2, 0.04, METAL, 0, 0, Math.PI / 2);
    prim(g, PRIM.box, null, 0, 0.03, 0.08, 0.5, 0.14, 0.36, SEAT);

    // front cowl with a rounded nose
    prim(g, PRIM.box, null, 0, 0.02, 0.9, 0.86, 0.5, 0.62, G);
    prim(g, new THREE.CylinderGeometry(0.43, 0.43, 0.5, 14, 1, false, -Math.PI / 2, Math.PI), null, 0, 0.02, 1.2, 1, 1, 0.62, G);
    prim(g, PRIM.box, null, 0, 0.3, 0.86, 0.9, 0.06, 0.6, Y);
    prim(g, PRIM.box, null, 0, 0.2, 1.3, 0.5, 0.05, 0.3, Y);
    for (const x of [-0.5, 0.5]) prim(g, PRIM.box, null, x, -0.1, 0.35, 0.2, 0.1, 0.8, K);
    for (const x of [-0.33, 0.33]) prim(g, PRIM.box, null, x, 0.1, 1.24, 0.09, 0.08, 0.06, AMBER);

    // windscreen frame, pillars and roof
    for (const x of [-0.43, 0.43]) prim(g, PRIM.box, null, x, 0.8, 0.98, 0.05, 0.98, 0.05, K);
    prim(g, PRIM.box, null, 0, 1.27, 0.98, 0.92, 0.05, 0.05, K);
    prim(g, PRIM.box, null, 0.12, 0.62, 1.0, 0.4, 0.02, 0.02, K, 0, 0, 0.5);
    prim(g, PRIM.box, null, 0, 1.36, -0.2, 1.32, 0.07, 2.5, Y);
    prim(g, PRIM.box, null, 0, 1.32, 1.1, 1.2, 0.06, 0.24, Y, 0.3);
    prim(g, PRIM.box, null, 0, 0.88, -1.36, 1.3, 0.95, 0.05, K);
    prim(g, PRIM.box, null, 0, 1.08, -1.39, 0.5, 0.22, 0.02, rgb(0x8fa7b5));
    for (const x of [-0.65, 0.65]) {
      prim(g, PRIM.box, null, x, 1.25, -0.75, 0.03, 0.2, 1.2, K);
      prim(g, PRIM.box, null, x * 0.955, 0.88, -1.3, 0.05, 0.95, 0.05, K);
      prim(g, PRIM.box, null, x * 0.955, 0.88, -0.14, 0.04, 0.95, 0.04, K);
    }

    // rear mudguards, meter and a marigold garland across the windscreen
    for (const x of [-0.6, 0.6]) prim(g, PRIM.box, null, x, -0.02, -0.88, 0.16, 0.05, 0.52, K);
    prim(g, PRIM.box, null, -0.3, 0.52, 0.76, 0.12, 0.14, 0.1, rgb(0xc1121f));
    for (let i = 0; i < 9; i++) {
      const u = i / 8 - 0.5;
      prim(g, PRIM.blob, null, u * 0.78, 1.235 - Math.cos(u * Math.PI) * 0.045, 1.02, 0.055, 0.055, 0.055, MARIGOLD);
    }

    const bodyMesh = new THREE.Mesh(g.build(), paint);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.body.add(bodyMesh);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.9, 0.02), glass);
    screen.position.set(0, 0.8, 0.985);
    this.body.add(screen);

    // handlebar turns with the front wheel
    const bar = new GeoBuilder();
    prim(bar, PRIM.cyl6, null, 0, 0.3, 0, 0.04, 0.62, 0.04, METAL, 0, 0, Math.PI / 2);
    prim(bar, PRIM.cyl6, null, 0, 0.1, 0.05, 0.05, 0.5, 0.05, K, 0.25);
    for (const x of [-0.3, 0.3]) prim(bar, PRIM.cyl6, null, x, 0.3, 0, 0.06, 0.14, 0.06, K, 0, 0, Math.PI / 2);
    const barMesh = new THREE.Mesh(bar.build(), wheelMat);
    this.steerPivot.position.set(0, 0.32, 0.62);
    this.steerPivot.add(barMesh);
    this.body.add(this.steerPivot);

    // lamps
    this.headlampMat = new THREE.MeshStandardMaterial({ color: 0xfff6d5, emissive: 0xfff0b8, emissiveIntensity: 0, roughness: 0.2 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), this.headlampMat);
    lamp.scale.z = 0.5;
    lamp.position.set(0, 0.14, 1.5);
    this.body.add(lamp);
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x7a0c0c, emissive: 0xff1a1a, emissiveIntensity: 0, roughness: 0.4 });
    for (const x of [-0.5, 0.5]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.03), this.tailMat);
      tail.position.set(x, 0.25, -1.34);
      this.body.add(tail);
    }
    if (opts.withLight) {
      this.headlight = new THREE.SpotLight(0xfff0c8, 0, 34, 0.5, 0.6, 1.4);
      this.headlight.position.set(0, 0.2, 1.5);
      this.headlight.target.position.set(0, -0.4, 12);
      this.body.add(this.headlight, this.headlight.target);
    } else {
      this.headlight = null;
    }

    // slogan on the hood and fictional number plates
    decal ??= autoDecalTexture(opts.plate ?? 'MN 07 AW 1234');
    const dg = new GeoBuilder();
    dg.quad([0.52, 0.5, -1.392], [-0.52, 0.5, -1.392], [-0.52, 0.76, -1.392], [0.52, 0.76, -1.392], [0, 0, -1], [0, 0.5, 1, 1]);
    dg.quad([0.27, -0.1, -1.336], [-0.27, -0.1, -1.336], [-0.27, 0.04, -1.336], [0.27, 0.04, -1.336], [0, 0, -1], [0, 0, 1, 0.5]);
    dg.quad([-0.2, -0.2, 1.512], [0.2, -0.2, 1.512], [0.2, -0.1, 1.512], [-0.2, -0.1, 1.512], [0, 0, 1], [0, 0, 1, 0.5]);
    this.body.add(new THREE.Mesh(dg.build(), new THREE.MeshStandardMaterial({ map: decal, roughness: 0.6 })));

    const driver = makePerson(DRIVER_LOOK, true);
    driver.group.position.set(0, 0.2, 0.1);
    driver.arm.rotation.x = -1.15;
    this.body.add(driver.group);

    this.passengerSeat.position.set(0.12, 0.2, -0.72);
    this.body.add(this.passengerSeat);
    this.group.add(this.body);

    // wheels, front fork and front mudguard
    WHEELS.forEach((w) => {
      const wheel = new THREE.Mesh(wheelGeometry(), wheelMat);
      wheel.castShadow = true;
      wheel.position.set(w.x, w.y - 0.25, w.z);
      this.group.add(wheel);
      this.wheels.push(wheel);
    });
    const fork = new GeoBuilder();
    prim(fork, PRIM.box, null, 0, 0.22, 0, 0.2, 0.05, 0.56, G);
    for (const x of [-0.09, 0.09]) prim(fork, PRIM.box, null, x, 0.12, 0, 0.03, 0.3, 0.03, K);
    const forkMesh = new THREE.Mesh(fork.build(), paint);
    this.wheels[0].add(forkMesh);
    // The fork must not spin with the wheel, so it is counter-rotated each frame.
    this.forkMesh = forkMesh;
  }

  private readonly forkMesh: THREE.Mesh;

  /** Positions wheels from physics values and applies visual lean. */
  setPose(suspension: [number, number, number], spin: number, steer: number, lean: { roll: number; pitch: number }): void {
    WHEELS.forEach((w, i) => {
      const wheel = this.wheels[i];
      wheel.position.y = w.y - suspension[i];
      wheel.rotation.set(spin, w.front ? steer : 0, 0, 'YXZ');
    });
    this.forkMesh.rotation.x = -spin;
    this.steerPivot.rotation.y = steer;
    this.body.rotation.set(lean.pitch, 0, lean.roll);
  }

  setLights(headlights: boolean, braking: boolean): void {
    this.headlampMat.emissiveIntensity = headlights ? 2.4 : 0;
    if (this.headlight) this.headlight.intensity = headlights ? 150 : 0;
    this.tailMat.emissiveIntensity = braking ? 3 : headlights ? 0.6 : 0;
  }
}
