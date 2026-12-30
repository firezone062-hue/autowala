/** Network timing shared by client and server. */
export const NET = {
  /** Server simulation and snapshot rate. */
  tickHz: 20,
  /** How often a client reports its own auto. */
  sendHz: 20,
  /** Remote entities are drawn this far in the past, in ms. */
  interpDelayMs: 130,
  /** Remote entities keep moving on their last velocity for at most this long, in ms. */
  maxExtrapolateMs: 250,
  maxPlayers: 8,
  reconnectSeconds: 30,
  defaultPort: 2567,
} as const;

export interface AutoSpec {
  id: string;
  name: string;
  /** kg, including driver */
  mass: number;
  /** m/s */
  topSpeed: number;
  /** m/s */
  reverseSpeed: number;
  /** Total drive force at standstill, N */
  driveForce: number;
  /** Brake value per wheel passed to the vehicle controller */
  brakeForce: number;
  steerMaxLow: number;
  steerMaxHigh: number;
  grip: number;
  /** 0..1, higher means bumps and braking bother passengers less */
  comfort: number;
  suspension: { rest: number; stiffness: number; compression: number; relaxation: number; travel: number };
}

const KMH = 1 / 3.6;

export const AUTOS: Record<string, AutoSpec> = {
  classic: {
    id: 'classic',
    name: 'Classic Hara-Peela',
    mass: 420,
    topSpeed: 55 * KMH,
    reverseSpeed: 15 * KMH,
    driveForce: 1200,
    brakeForce: 60,
    steerMaxLow: 0.72,
    steerMaxHigh: 0.14,
    grip: 1.0,
    comfort: 0.5,
    suspension: { rest: 0.25, stiffness: 28, compression: 2.6, relaxation: 3.2, travel: 0.18 },
  },
};

/** Rules the server enforces. The client reads them only to show hints. */
export const RULES = {
  pickupRadius: 6,
  dropRadius: 7,
  /** m/s. Below this the auto counts as stopped. */
  stopSpeed: 5 * KMH,
  /** Seconds the auto must stay stopped to pick up or drop. */
  stopHold: 1.0,
  baseFare: 20,
  farePer100m: 12,
  startSatisfaction: 70,
  waitingPassengers: 5,
  minRideDistance: 110,
  waitingLifetime: 100,
  /** Bhukkad Bhai: how close to a food stall the auto must stop (m), for how long (s), and how many snacks count. */
  snackRadius: 11,
  snackHold: 1.5,
  maxSnacks: 2,
  /** Mol-Bhav Master: share of the meter fare he offers at pickup, and the least he will ever pay, in percent. */
  bargainStart: 60,
  bargainMin: 50,
  /** Tolerance multiplier on top speed when validating movement. */
  speedTolerance: 1.3,
  /** Deceleration above this (m/s²) is read as an impact. */
  impactDecel: 16,
  /** Deceleration above this (m/s²) is read as hard braking. */
  hardBrakeDecel: 7,
} as const;

export const KMH_PER_MS = 3.6;
