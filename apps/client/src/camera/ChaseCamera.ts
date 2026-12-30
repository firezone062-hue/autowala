import type RAPIER_NS from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';

export type CameraMode = 'chase' | 'close' | 'driver';
const MODES: CameraMode[] = ['chase', 'close', 'driver'];

const PRESET: Record<'chase' | 'close', { dist: number; height: number; lookAhead: number; lookUp: number }> = {
  chase: { dist: 6.4, height: 2.9, lookAhead: 3.2, lookUp: 1.1 },
  close: { dist: 4.3, height: 1.9, lookAhead: 2.6, lookUp: 0.9 },
};

/** On a screen held upright the view is never narrower than this from side to side, in degrees. */
const MIN_SIDE_VIEW = 50;
/** However tall the screen, the view does not open further than this from top to bottom. */
const MAX_FOV = 86;

/**
 * The camera's field of view is measured top to bottom. On a wide screen that leaves plenty to
 * either side; on a phone held upright it would show a slot of road with no kerbs. This widens it
 * there, so the street's width stays in view. Wide screens get `fov` back unchanged.
 */
export function fovForAspect(fov: number, aspect: number): number {
  if (aspect >= 1) return fov;
  const rad = Math.PI / 180;
  const needed = (2 * Math.atan(Math.tan((MIN_SIDE_VIEW / 2) * rad) / aspect)) / rad;
  return Math.min(MAX_FOV, Math.max(fov, needed));
}

function angleDelta(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Follows the auto from behind, pulls in when a wall would block the view, and widens with speed. */
export class ChaseCamera {
  mode: CameraMode = 'chase';
  private yaw = 0;
  private dist = 6.4;
  private shake = 0;
  private started = false;
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly R: typeof RAPIER_NS,
    private readonly world: RAPIER_NS.World,
    private readonly exclude: RAPIER_NS.RigidBody,
  ) {}

  cycle(): CameraMode {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.started = false;
    return this.mode;
  }

  addShake(amount: number): void {
    this.shake = Math.min(0.5, this.shake + amount);
  }

  update(dt: number, p: THREE.Vector3, q: THREE.Quaternion, autoYaw: number, speed: number, topSpeed: number, lookBack: boolean): void {
    const cam = this.camera;
    const speedRatio = Math.min(1.2, Math.abs(speed) / topSpeed);
    const targetFov = fovForAspect((this.mode === 'driver' ? 74 : 60) + speedRatio * 9, cam.aspect);
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 4);
      cam.updateProjectionMatrix();
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);

    if (this.mode === 'driver') {
      this.tmp.set(0, 1.0, 0.22).applyQuaternion(q).add(p);
      cam.position.copy(this.tmp);
      this.tmp.set(0, 0.85, lookBack ? -8 : 10).applyQuaternion(q).add(p);
      cam.lookAt(this.tmp);
    } else {
      const preset = PRESET[this.mode];
      const wantYaw = autoYaw + (lookBack ? Math.PI : 0);
      if (!this.started) this.yaw = wantYaw;
      this.yaw += angleDelta(this.yaw, wantYaw) * Math.min(1, dt * (lookBack ? 14 : 4.2));

      const dist = preset.dist + speedRatio * 1.3;
      const pivotY = p.y + 1.25;
      const dx = -Math.sin(this.yaw) * dist;
      const dz = -Math.cos(this.yaw) * dist;
      const dy = p.y + preset.height - pivotY;
      const len = Math.hypot(dx, dy, dz);
      // Do not let a building come between the camera and the auto.
      let allowed = len;
      const hit = this.world.castRay(
        new this.R.Ray({ x: p.x, y: pivotY, z: p.z }, { x: dx / len, y: dy / len, z: dz / len }),
        len,
        true,
        undefined,
        undefined,
        undefined,
        this.exclude,
      );
      if (hit) allowed = Math.max(1.3, hit.timeOfImpact - 0.35);
      this.dist += (allowed - this.dist) * Math.min(1, dt * (allowed < this.dist ? 18 : 3));
      if (!this.started) this.dist = allowed;
      const k = this.dist / len;
      this.pos.set(p.x + dx * k, pivotY + dy * k, p.z + dz * k);
      this.look.set(p.x + Math.sin(this.yaw) * preset.lookAhead, p.y + preset.lookUp, p.z + Math.cos(this.yaw) * preset.lookAhead);
      cam.position.copy(this.pos);
      cam.lookAt(this.look);
    }
    this.started = true;

    if (this.shake > 0.001) {
      cam.position.x += (Math.random() - 0.5) * this.shake;
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.7;
      cam.position.z += (Math.random() - 0.5) * this.shake;
    }
  }
}
