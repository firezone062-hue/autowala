import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { AutoSpec } from '@autowala/shared';

type Rapier = typeof RAPIER_NS;

export interface AutoInput {
  /** 0..1 */
  throttle: number;
  /** 0..1. Held at a standstill it becomes reverse. */
  brake: number;
  /** -1 (right) .. 1 (left) */
  steer: number;
  handbrake: boolean;
}

/** Wheel mounting points in chassis space. Index 0 is the single front wheel. */
export const WHEELS = [
  { x: 0, y: -0.05, z: 1.02, front: true },
  { x: -0.56, y: -0.05, z: -0.88, front: false },
  { x: 0.56, y: -0.05, z: -0.88, front: false },
] as const;
export const WHEEL_RADIUS = 0.2;

/** Low enough that hard braking and cornering are limited by tyre grip, so a wet road really matters. */
const BASE_FRICTION_SLIP = 0.51;
/** The torque curve reaches zero slightly above top speed, so drag settles the auto at its rated speed. */
const TOP_SPEED_MARGIN = 1.075;
const SIDE_STIFFNESS_FRONT = 1.0;
const SIDE_STIFFNESS_REAR = 0.88;

/**
 * Three-wheel auto-rickshaw on Rapier's raycast vehicle controller, with
 * arcade assists. It depends only on Rapier, so the same code runs in the
 * browser and in headless tests.
 *
 * Convention: the auto's forward axis is local +Z. Positive steering turns left.
 */
export class AutoPhysics {
  readonly body: RAPIER_NS.RigidBody;
  readonly controller: RAPIER_NS.DynamicRayCastVehicleController;

  /** Signed forward speed, m/s. */
  speed = 0;
  /** Sideways speed, m/s. Drives tyre squeal. */
  lateralSpeed = 0;
  steerAngle = 0;
  reversing = false;
  braking = false;
  /** 0..1, how hard the engine is working. Drives engine sound. */
  load = 0;
  /** Largest speed lost in a single step since last read. Drives impact effects. */
  impact = 0;
  wheelSpin = 0;
  /** Multiplies tyre grip: 1 dry, lower when wet. */
  surfaceGrip = 1;
  upsideDownFor = 0;

  private reverseTimer = 0;
  private prevSpeedAbs = 0;

  constructor(
    private readonly R: Rapier,
    private readonly world: RAPIER_NS.World,
    readonly spec: AutoSpec,
    spawn: { x: number; z: number; yaw: number },
  ) {
    const half = spawn.yaw / 2;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, 0.6, spawn.z)
      .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
      .setCanSleep(false)
      .setCcdEnabled(true)
      .setLinearDamping(0.04)
      .setAngularDamping(0.9);
    this.body = world.createRigidBody(desc);

    // Light upper shell plus a heavy low ballast keeps the centre of mass near the floor.
    world.createCollider(
      R.ColliderDesc.cuboid(0.62, 0.5, 1.3).setTranslation(0, 0.3, 0).setMass(spec.mass * 0.3).setFriction(0.25).setRestitution(0.15),
      this.body,
    );
    world.createCollider(
      R.ColliderDesc.cuboid(0.5, 0.06, 1.0).setTranslation(0, -0.13, 0).setMass(spec.mass * 0.7).setFriction(0.25),
      this.body,
    );

    this.controller = world.createVehicleController(this.body);
    const down = { x: 0, y: -1, z: 0 };
    const axle = { x: -1, y: 0, z: 0 };
    WHEELS.forEach((w, i) => {
      this.controller.addWheel({ x: w.x, y: w.y, z: w.z }, down, axle, spec.suspension.rest, WHEEL_RADIUS);
      this.controller.setWheelSuspensionStiffness(i, spec.suspension.stiffness);
      this.controller.setWheelSuspensionCompression(i, spec.suspension.compression);
      this.controller.setWheelSuspensionRelaxation(i, spec.suspension.relaxation);
      this.controller.setWheelMaxSuspensionTravel(i, spec.suspension.travel);
      this.controller.setWheelMaxSuspensionForce(i, 9000);
      this.controller.setWheelFrictionSlip(i, BASE_FRICTION_SLIP * spec.grip);
      this.controller.setWheelSideFrictionStiffness(i, w.front ? SIDE_STIFFNESS_FRONT : SIDE_STIFFNESS_REAR);
    });
  }

  /** Call once per fixed step, before world.step(). */
  step(dt: number, input: AutoInput): void {
    const spec = this.spec;
    const rot = this.body.rotation();
    const vel = this.body.linvel();
    // Forward and right vectors from the quaternion.
    const fx = 2 * (rot.x * rot.z + rot.w * rot.y);
    const fy = 2 * (rot.y * rot.z - rot.w * rot.x);
    const fz = 1 - 2 * (rot.x * rot.x + rot.y * rot.y);
    const rx = 1 - 2 * (rot.y * rot.y + rot.z * rot.z);
    const ry = 2 * (rot.x * rot.y + rot.w * rot.z);
    const rz = 2 * (rot.x * rot.z - rot.w * rot.y);
    const upY = 1 - 2 * (rot.x * rot.x + rot.z * rot.z);

    this.speed = vel.x * fx + vel.y * fy + vel.z * fz;
    this.lateralSpeed = vel.x * rx + vel.y * ry + vel.z * rz;
    const speedAbs = Math.abs(this.speed);
    this.impact = Math.max(this.impact, this.prevSpeedAbs - speedAbs);
    this.prevSpeedAbs = speedAbs;

    // --- drive and brake ---
    let engine = 0;
    let brake = 0;
    this.reversing = false;
    if (input.throttle > 0.01) {
      this.reverseTimer = 0;
      if (this.speed < -0.8) {
        brake = spec.brakeForce * input.throttle;
      } else {
        const r = Math.max(0, this.speed) / (spec.topSpeed * TOP_SPEED_MARGIN);
        engine = spec.driveForce * input.throttle * Math.max(0, 1 - r * r * r);
      }
    }
    if (input.brake > 0.01) {
      if (this.speed > 0.8) {
        brake = spec.brakeForce * input.brake;
        this.reverseTimer = 0;
      } else {
        this.reverseTimer += dt;
        if (this.reverseTimer > 0.22) {
          const r = Math.max(0, -this.speed) / spec.reverseSpeed;
          engine = -spec.driveForce * 0.6 * input.brake * Math.max(0, 1 - r * r * r);
          this.reversing = true;
        } else {
          brake = spec.brakeForce * input.brake;
        }
      }
    } else if (input.throttle <= 0.01) {
      this.reverseTimer = 0;
      // Engine braking when coasting.
      brake = 0.55;
    }
    this.braking = input.brake > 0.01 && !this.reversing;
    this.load = Math.min(1, Math.abs(engine) / spec.driveForce + (input.throttle > 0.01 ? 0.15 : 0));

    const grip = BASE_FRICTION_SLIP * spec.grip * this.surfaceGrip;
    const rearBrake = input.handbrake ? spec.brakeForce * 1.6 : brake;
    this.controller.setWheelEngineForce(0, 0);
    this.controller.setWheelEngineForce(1, engine / 2);
    this.controller.setWheelEngineForce(2, engine / 2);
    this.controller.setWheelBrake(0, brake * 0.7);
    this.controller.setWheelBrake(1, rearBrake);
    this.controller.setWheelBrake(2, rearBrake);
    this.controller.setWheelFrictionSlip(0, grip);
    this.controller.setWheelFrictionSlip(1, grip);
    this.controller.setWheelFrictionSlip(2, grip);
    const rearSide = SIDE_STIFFNESS_REAR * (input.handbrake ? 0.32 : 1) * Math.min(1, 0.55 + this.surfaceGrip * 0.45);
    this.controller.setWheelSideFrictionStiffness(1, rearSide);
    this.controller.setWheelSideFrictionStiffness(2, rearSide);

    // --- steering: tight at walking pace, calm at speed ---
    const sr = Math.min(1, speedAbs / spec.topSpeed);
    const maxAngle = spec.steerMaxLow + (spec.steerMaxHigh - spec.steerMaxLow) * sr;
    const target = Math.max(-1, Math.min(1, input.steer)) * maxAngle;
    this.steerAngle += (target - this.steerAngle) * Math.min(1, dt * 9);
    this.controller.setWheelSteering(0, this.steerAngle);

    // --- stability assists ---
    if (upY < 0.82) {
      // Righting torque: tips are fun for a moment, then the auto recovers.
      const k = this.spec.mass * 9 * dt * (0.82 - upY + 0.15);
      // Axis that rotates the auto's up vector back toward world up.
      const ux = 2 * (rot.x * rot.y - rot.w * rot.z);
      const uz = 2 * (rot.y * rot.z + rot.w * rot.x);
      this.body.applyTorqueImpulse({ x: uz * k, y: 0, z: -ux * k }, true);
    }
    this.upsideDownFor = upY < 0.25 ? this.upsideDownFor + dt : 0;

    this.controller.updateVehicle(dt);
    this.wheelSpin += (this.speed / WHEEL_RADIUS) * dt;
  }

  /** Reads and clears the largest single-step speed loss. */
  takeImpact(): number {
    const v = this.impact;
    this.impact = 0;
    return v;
  }

  wheelsOnGround(): number {
    let n = 0;
    for (let i = 0; i < 3; i++) if (this.controller.wheelIsInContact(i)) n++;
    return n;
  }

  suspensionLength(i: number): number {
    return this.controller.wheelSuspensionLength(i) ?? this.spec.suspension.rest;
  }

  yaw(): number {
    const q = this.body.rotation();
    return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
  }

  teleport(x: number, z: number, yaw: number): void {
    const half = yaw / 2;
    this.body.setTranslation({ x, y: 0.6, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steerAngle = 0;
    this.prevSpeedAbs = 0;
    this.impact = 0;
    this.upsideDownFor = 0;
  }
}
