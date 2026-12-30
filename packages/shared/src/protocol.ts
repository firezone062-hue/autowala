import type { StallKind } from './city.ts';
import type { LineMoment, PersonalityId } from './passengers.ts';

/** Bit flags sent with every auto state. */
export const FLAG = {
  brake: 1,
  lights: 2,
  horn: 4,
  handbrake: 8,
  reverse: 16,
} as const;

/** Traffic flags. */
export const TFLAG = {
  honk: 1,
  braking: 2,
} as const;

export const Q_POS = 100;
export const Q_ANG = 1000;
export const Q_VEL = 100;

export interface AutoState {
  /** Sender's clock, ms. */
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Signed forward speed, m/s. */
  v: number;
  steer: number;
  flags: number;
}

/** Quantised wire form of an auto state: integers only, so the message stays small. */
export type AutoStateWire = [t: number, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, v: number, steer: number, flags: number];

export function packAutoState(s: AutoState): AutoStateWire {
  return [
    Math.round(s.t),
    Math.round(s.x * Q_POS),
    Math.round(s.y * Q_POS),
    Math.round(s.z * Q_POS),
    Math.round(s.yaw * Q_ANG),
    Math.round(s.pitch * Q_ANG),
    Math.round(s.roll * Q_ANG),
    Math.round(s.v * Q_VEL),
    Math.round(s.steer * Q_ANG),
    s.flags | 0,
  ];
}

/** Returns null when the message is not a well-formed state. */
export function unpackAutoState(w: unknown): AutoState | null {
  if (!Array.isArray(w) || w.length !== 10) return null;
  for (const n of w) if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const a = w as number[];
  return {
    t: a[0]!,
    x: a[1]! / Q_POS,
    y: a[2]! / Q_POS,
    z: a[3]! / Q_POS,
    yaw: a[4]! / Q_ANG,
    pitch: a[5]! / Q_ANG,
    roll: a[6]! / Q_ANG,
    v: a[7]! / Q_VEL,
    steer: a[8]! / Q_ANG,
    flags: a[9]! | 0,
  };
}

/** [nid, x, y, z, yaw, pitch, roll, v, steer, flags] */
export type PlayerSnapWire = [number, number, number, number, number, number, number, number, number, number];
/** [id, type, x, z, yaw, v, flags] */
export type TrafficSnapWire = [number, number, number, number, number, number, number];
/** [serverTimeMs, players, traffic] */
export type SnapshotWire = [number, PlayerSnapWire[], TrafficSnapWire[]];

export interface WelcomeMsg {
  nid: number;
  serverTime: number;
  spawn: { x: number; z: number; yaw: number };
  code: string;
}

export interface ResetMsg {
  x: number;
  z: number;
  yaw: number;
  reason: 'requested' | 'invalid-movement' | 'out-of-bounds';
}

export interface SayMsg {
  personality: PersonalityId;
  text: string;
  mood: 'neutral' | 'happy' | 'upset';
  /** Lets the client pick how the line is voiced (a bump is a yelp, a snore is slow). */
  moment: LineMoment;
}

/**
 * Why a ride scored the way it did, one per passenger type. The server sends the reason and its
 * numbers; the client words it in the player's language.
 */
export type DropNote =
  | { id: 'early' | 'onTime' | 'sleptThrough' | 'thrill' | 'okFun' | 'dull' | 'fullMeter' | 'lostPatience' | 'noReroute' | 'noSnack' | 'oneSnack' | 'twoSnacks' }
  /** Jaldi Wale Bhaiya arrived this many seconds after the clock ran out. */
  | { id: 'late'; seconds: number }
  /** Neend Kumar was woken this many times. */
  | { id: 'woke'; times: number }
  /** Mol-Bhav Master paid `paid` against a meter fare of `meter`. */
  | { id: 'haggled'; meter: number; paid: number }
  /** Confused Chacha changed the destination this many times and the driver stayed calm. */
  | { id: 'rerouted'; times: number };

export type RideEventMsg =
  | { e: 'pickup'; personality: PersonalityId; destLabel: string; fare: number; routeLength: number; timeLimit: number }
  | {
      e: 'drop';
      personality: PersonalityId;
      fare: number;
      tip: number;
      stars: number;
      satisfaction: number;
      xp: number;
      coins: number;
      note: DropNote;
    }
  | { e: 'woke' }
  | { e: 'bump' }
  /** Confused Chacha changed his mind. The new destination is already in room state. */
  | { e: 'reroute'; destLabel: string; fare: number }
  /** Bhukkad Bhai got a snack at a stall. `count` is 1 or 2. */
  | { e: 'snack'; stall: StallKind; count: number };

/** What a client may send when it joins. Everything in it is treated as untrusted. */
export interface JoinOptions {
  name?: string;
  /** Only read when the room is created: a private room is skipped by matchmaking. */
  private?: boolean;
  /** Random id of this browser install. Used only so a removed player cannot walk straight back in. */
  pid?: string;
}

export type ConvoyEventMsg =
  | { e: 'countdown'; by: string }
  | { e: 'start' }
  | { e: 'bonus'; coins: number }
  | { e: 'photo'; spot: number; coins: number }
  | { e: 'end'; reason: 'host' | 'alone'; metres: number; photos: number; coins: number };

export type NoticeMsg =
  | { e: 'joined' | 'left' | 'removed'; name: string }
  | { e: 'host'; nid: number; name: string }
  | { e: 'denied'; why: 'not-host' | 'not-private' | 'need-two' | 'bad-target' };

/** Answer of GET /api/rooms/:code. */
export interface RoomInfo {
  exists: boolean;
  players: number;
  max: number;
  private: boolean;
  full: boolean;
}

/** Message names. */
export const MSG = {
  state: 's',
  snapshot: 'snap',
  welcome: 'welcome',
  reset: 'reset',
  resetRequest: 'reset_req',
  say: 'say',
  ride: 'ride',
  kick: 'kick',
  convoyStart: 'convoy_start',
  convoyEnd: 'convoy_end',
  convoy: 'convoy',
  notice: 'notice',
} as const;

/** WebSocket close code the server uses when the host removes a player. */
export const CLOSE_REMOVED = 4100;
/** Error code a join is refused with when that player was removed from this room earlier. */
export const JOIN_REFUSED_REMOVED = 4101;

export const ROOM_NAME = 'masti';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

/** Five-character invite code without look-alike characters (no 0, O, 1, I). */
export function makeInviteCode(random: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return s;
}

/** Upper-cases what a player typed or pasted and drops everything that cannot be part of a code. */
export function normalizeInviteCode(raw: string): string {
  let s = '';
  for (const ch of raw.toUpperCase()) if (CODE_ALPHABET.includes(ch)) s += ch;
  return s.slice(0, CODE_LENGTH);
}

export function isInviteCode(code: string): boolean {
  return code.length === CODE_LENGTH && normalizeInviteCode(code) === code;
}
