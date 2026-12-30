import { AUTOS, RULES, distanceOffRoad, type AutoSpec, type AutoState, type City } from '@autowala/shared';

/** Server-side record of one player's auto. Only validated states are stored here. */
export interface Driver {
  sessionId: string;
  nid: number;
  spec: AutoSpec;
  state: AutoState;
  hasState: boolean;
  lastServerMs: number;
  /** Distance the auto may still cover, refilled over time at its top speed. */
  budget: number;
  strikes: number;
  rejected: number;
  lastValid: { x: number; z: number; yaw: number };
  /** Set while the server waits for the client to arrive at a forced position. */
  awaitingReset: boolean;
  stoppedFor: number;
  hornEdge: boolean;
  prevHorn: boolean;
  /** Events derived from the validated stream since the last simulation tick. */
  impact: boolean;
  hardBrake: boolean;
  hardBrakeRun: number;
  impactCooldown: number;
}

export function makeDriver(sessionId: string, nid: number, spawn: { x: number; z: number; yaw: number }, nowMs: number): Driver {
  return {
    sessionId,
    nid,
    spec: AUTOS.classic!,
    state: { t: 0, x: spawn.x, y: 0.5, z: spawn.z, yaw: spawn.yaw, pitch: 0, roll: 0, v: 0, steer: 0, flags: 0 },
    hasState: false,
    lastServerMs: nowMs,
    budget: 4,
    strikes: 0,
    rejected: 0,
    lastValid: { ...spawn },
    awaitingReset: false,
    stoppedFor: 0,
    hornEdge: false,
    prevHorn: false,
    impact: false,
    hardBrake: false,
    hardBrakeRun: 0,
    impactCooldown: 0,
  };
}

export type Verdict = { ok: true } | { ok: false; reason: 'stale' | 'bounds' | 'speed' | 'teleport' | 'awaiting-reset' };

/**
 * Checks one reported state against what the auto could physically have done.
 * The server never trusts the client's clock for distance: the budget refills on server time.
 */
export function validateState(driver: Driver, next: AutoState, nowMs: number, city: City): Verdict {
  const prev = driver.state;
  if (driver.hasState && next.t <= prev.t) return { ok: false, reason: 'stale' };

  if (driver.awaitingReset) {
    const near = Math.hypot(next.x - driver.lastValid.x, next.z - driver.lastValid.z) < 3.5;
    if (!near) return { ok: false, reason: 'awaiting-reset' };
    driver.awaitingReset = false;
    driver.budget = 4;
    driver.lastServerMs = nowMs;
    driver.state = next;
    driver.hasState = true;
    return { ok: true };
  }

  const limit = city.half + 3;
  if (Math.abs(next.x) > limit || Math.abs(next.z) > limit || next.y < -3 || next.y > 12) {
    return { ok: false, reason: 'bounds' };
  }

  const maxSpeed = driver.spec.topSpeed * RULES.speedTolerance;
  if (Math.abs(next.v) > maxSpeed) return { ok: false, reason: 'speed' };

  const dtServer = Math.min(1.5, Math.max(0, (nowMs - driver.lastServerMs) / 1000));
  const cap = maxSpeed * 1.5 + 2;
  const budget = Math.min(cap, driver.budget + maxSpeed * dtServer);
  const moved = Math.hypot(next.x - prev.x, next.z - prev.z);
  if (driver.hasState && moved > budget + 0.75) return { ok: false, reason: 'teleport' };

  // Accepted. Derive comfort events from the validated stream itself, not from client claims.
  if (driver.hasState) {
    const dtClient = Math.min(0.25, Math.max(0.02, (next.t - prev.t) / 1000));
    const decel = (Math.abs(prev.v) - Math.abs(next.v)) / dtClient;
    if (decel > RULES.impactDecel && Math.abs(prev.v) > 2.5) {
      driver.impact = true;
      driver.hardBrakeRun = 0;
    } else if (decel > RULES.hardBrakeDecel) {
      driver.hardBrakeRun++;
      if (driver.hardBrakeRun >= 3) {
        driver.hardBrake = true;
        driver.hardBrakeRun = 0;
      }
    } else {
      driver.hardBrakeRun = 0;
    }
  }
  const horn = (next.flags & 4) !== 0;
  if (horn && !driver.prevHorn) driver.hornEdge = true;
  driver.prevHorn = horn;

  driver.budget = Math.max(0, budget - moved);
  driver.lastServerMs = nowMs;
  driver.state = next;
  driver.hasState = true;
  // Remember the last spot that was on or near a road, for resets.
  if (distanceOffRoad(city, next.x, next.z) < 1) driver.lastValid = { x: next.x, z: next.z, yaw: next.yaw };
  return { ok: true };
}
