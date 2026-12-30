import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { AUTOS } from '@autowala/shared';
import { AutoPhysics, type AutoInput } from '../src/vehicle/AutoPhysics.ts';

const DT = 1 / 60;
const spec = AUTOS.classic!;
const idle: AutoInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(2000, 0.5, 2000).setTranslation(0, -0.5, 0).setFriction(1));
  const auto = new AutoPhysics(RAPIER, world, spec, { x: 0, z: 0, yaw: 0 });
  const run = (seconds: number, input: AutoInput | ((t: number) => AutoInput), until?: () => boolean) => {
    const steps = Math.round(seconds / DT);
    for (let i = 0; i < steps; i++) {
      auto.step(DT, typeof input === 'function' ? input(i * DT) : input);
      world.step();
      if (until?.()) return (i + 1) * DT;
    }
    return seconds;
  };
  const upY = () => {
    const q = auto.body.rotation();
    return 1 - 2 * (q.x * q.x + q.z * q.z);
  };
  run(1.5, idle);
  return { world, auto, run, upY };
}

beforeAll(async () => {
  await RAPIER.init();
});

describe('classic auto physics', () => {
  it('settles on three wheels and stays level', () => {
    const { auto, upY } = makeWorld();
    expect(auto.wheelsOnGround()).toBe(3);
    expect(upY()).toBeGreaterThan(0.995);
    expect(Math.abs(auto.speed)).toBeLessThan(0.1);
  });

  it('drives forward along its own +Z axis and reports positive speed', () => {
    const { auto, run } = makeWorld();
    run(2, { ...idle, throttle: 1 });
    expect(auto.speed).toBeGreaterThan(2);
    expect(auto.body.translation().z).toBeGreaterThan(2);
  });

  it('reaches 40 km/h in roughly five seconds', () => {
    const { auto, run } = makeWorld();
    const t = run(12, { ...idle, throttle: 1 }, () => auto.speed >= 40 / 3.6);
    console.log(`0-40 km/h: ${t.toFixed(2)} s`);
    expect(t).toBeGreaterThan(3.5);
    expect(t).toBeLessThan(6.5);
  });

  it('tops out near 55 km/h', () => {
    const { auto, run } = makeWorld();
    run(30, { ...idle, throttle: 1 });
    const kmh = auto.speed * 3.6;
    console.log(`top speed: ${kmh.toFixed(1)} km/h`);
    expect(kmh).toBeGreaterThan(50);
    expect(kmh).toBeLessThan(58);
  });

  it('stops from top speed in a sensible distance', () => {
    const { auto, run } = makeWorld();
    run(30, { ...idle, throttle: 1 });
    const z0 = auto.body.translation().z;
    const t = run(8, { ...idle, brake: 1 }, () => auto.speed < 0.3);
    const dist = auto.body.translation().z - z0;
    console.log(`braking from top speed: ${dist.toFixed(1)} m in ${t.toFixed(2)} s`);
    expect(dist).toBeGreaterThan(9);
    expect(dist).toBeLessThan(16);
  });

  it('reverses when brake is held at a standstill, capped near 15 km/h', () => {
    const { auto, run } = makeWorld();
    run(8, { ...idle, brake: 1 });
    const kmh = auto.speed * 3.6;
    console.log(`reverse speed: ${kmh.toFixed(1)} km/h`);
    expect(auto.reversing).toBe(true);
    expect(kmh).toBeLessThan(-8);
    expect(kmh).toBeGreaterThan(-17);
  });

  it('positive steering turns left', () => {
    const { auto, run } = makeWorld();
    run(3, { ...idle, throttle: 0.6, steer: 1 });
    // Facing +Z, left is +X.
    expect(auto.body.translation().x).toBeGreaterThan(1);
    expect(auto.yaw()).toBeGreaterThan(0.3);
  });

  it('makes a tight U-turn at low speed', () => {
    const { auto, run } = makeWorld();
    let maxX = 0;
    run(9, { ...idle, throttle: 0.2, steer: 1 }, () => {
      maxX = Math.max(maxX, auto.body.translation().x);
      return false;
    });
    console.log(`turning circle diameter: ${maxX.toFixed(1)} m`);
    expect(maxX).toBeLessThan(7);
  });

  it('survives a slalom at 45 km/h without rolling over', () => {
    const { auto, run, upY } = makeWorld();
    run(8, { ...idle, throttle: 1 });
    let minUp = 1;
    run(8, (t) => ({ ...idle, throttle: 0.85, steer: Math.sin(t * 2.4) > 0 ? 1 : -1 }), () => {
      minUp = Math.min(minUp, upY());
      return false;
    });
    console.log(`slalom: lowest up-vector ${minUp.toFixed(3)}, exit speed ${(auto.speed * 3.6).toFixed(0)} km/h`);
    expect(minUp).toBeGreaterThan(0.6);
    expect(auto.wheelsOnGround()).toBeGreaterThan(1);
  });

  it('takes 30 to 60 percent longer to stop on a wet road', () => {
    const dry = makeWorld();
    dry.run(30, { ...idle, throttle: 1 });
    const d0 = dry.auto.body.translation().z;
    dry.run(8, { ...idle, brake: 1 }, () => dry.auto.speed < 0.3);
    const dryDist = dry.auto.body.translation().z - d0;

    const wet = makeWorld();
    wet.auto.surfaceGrip = 0.7;
    wet.run(30, { ...idle, throttle: 1 });
    const w0 = wet.auto.body.translation().z;
    wet.run(10, { ...idle, brake: 1 }, () => wet.auto.speed < 0.3);
    const wetDist = wet.auto.body.translation().z - w0;
    console.log(`dry ${dryDist.toFixed(1)} m, wet ${wetDist.toFixed(1)} m (+${((wetDist / dryDist - 1) * 100).toFixed(0)}%)`);
    expect(wetDist / dryDist).toBeGreaterThan(1.25);
    expect(wetDist / dryDist).toBeLessThan(1.7);
  });

  it('handbrake swings the tail out', () => {
    const plain = makeWorld();
    plain.run(5, { ...idle, throttle: 1 });
    plain.run(1.2, { ...idle, steer: 1 });
    const hb = makeWorld();
    hb.run(5, { ...idle, throttle: 1 });
    hb.run(1.2, { ...idle, steer: 1, handbrake: true });
    console.log(`yaw after 1.2 s: plain ${plain.auto.yaw().toFixed(2)} rad, handbrake ${hb.auto.yaw().toFixed(2)} rad`);
    expect(Math.abs(hb.auto.lateralSpeed) + Math.abs(hb.auto.yaw())).toBeGreaterThan(Math.abs(plain.auto.lateralSpeed) + Math.abs(plain.auto.yaw()));
  });
});
