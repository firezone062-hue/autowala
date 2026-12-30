import { Client, type Room } from '@colyseus/sdk';
import {
  CLOSE_REMOVED,
  JOIN_REFUSED_REMOVED,
  MSG,
  NET,
  Q_ANG,
  Q_POS,
  Q_VEL,
  ROOM_NAME,
  packAutoState,
  type AutoState,
  type ConvoyEventMsg,
  type JoinOptions,
  type NoticeMsg,
  type ResetMsg,
  type RideEventMsg,
  type SayMsg,
  type SnapshotWire,
  type WelcomeMsg,
} from '@autowala/shared';
import { installId, serverUrl, type RoomTarget } from './room.ts';

export interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  v: number;
  steer: number;
  flags: number;
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** A short history of one remote entity, sampled slightly in the past for smooth motion. */
export class Track {
  private readonly samples: Sample[] = [];
  type = 0;
  lastSeen = 0;

  push(s: Sample): void {
    this.samples.push(s);
    if (this.samples.length > 24) this.samples.shift();
    this.lastSeen = s.t;
  }

  latest(): Sample | undefined {
    return this.samples[this.samples.length - 1];
  }

  sample(t: number, out: Sample): boolean {
    const n = this.samples.length;
    if (!n) return false;
    const last = this.samples[n - 1];
    if (t >= last.t) {
      // Nothing newer yet: coast on the last velocity for a moment, then hold.
      const dt = Math.min(NET.maxExtrapolateMs, t - last.t) / 1000;
      Object.assign(out, last);
      out.x += Math.sin(last.yaw) * last.v * dt;
      out.z += Math.cos(last.yaw) * last.v * dt;
      return true;
    }
    for (let i = n - 2; i >= 0; i--) {
      const a = this.samples[i];
      if (a.t <= t) {
        const b = this.samples[i + 1];
        const u = (t - a.t) / Math.max(1, b.t - a.t);
        out.t = t;
        out.x = a.x + (b.x - a.x) * u;
        out.y = a.y + (b.y - a.y) * u;
        out.z = a.z + (b.z - a.z) * u;
        out.yaw = lerpAngle(a.yaw, b.yaw, u);
        out.pitch = lerpAngle(a.pitch, b.pitch, u);
        out.roll = lerpAngle(a.roll, b.roll, u);
        out.v = a.v + (b.v - a.v) * u;
        out.steer = a.steer + (b.steer - a.steer) * u;
        out.flags = b.flags;
        return true;
      }
    }
    Object.assign(out, this.samples[0]);
    return true;
  }
}

export type NetStatus = 'online' | 'reconnecting' | 'offline' | 'removed';

export interface NetEvents {
  onSay(msg: SayMsg): void;
  onRide(msg: RideEventMsg): void;
  onReset(msg: ResetMsg): void;
  onConvoy(msg: ConvoyEventMsg): void;
  onNotice(msg: NoticeMsg): void;
  onState(state: any, sessionId: string): void;
  onStatus(status: NetStatus): void;
  onTrafficHorn(id: number, type: number, x: number, z: number): void;
}

/** Why the server would not let the player into a room. */
export class JoinError extends Error {
  constructor(
    readonly reason: 'not-found' | 'full' | 'removed',
    readonly roomCode: string,
  ) {
    super(`join refused: ${reason}`);
    this.name = 'JoinError';
  }
}

export class Net {
  room!: Room;
  welcome!: WelcomeMsg;
  readonly players = new Map<number, Track>();
  readonly traffic = new Map<number, Track>();
  private offset: number | undefined;
  private readonly honking = new Set<number>();
  /** Bytes are not exposed by the SDK, so this counts messages for the debug readout. */
  snapshots = 0;

  constructor(private readonly events: NetEvents) {}

  async connect(name: string, target: RoomTarget): Promise<void> {
    const client = new Client(serverUrl());
    const options: JoinOptions = { name, pid: installId() };
    let room: Room;
    if (target.kind === 'create') {
      room = await client.create(ROOM_NAME, { ...options, private: true });
    } else if (target.kind === 'join') {
      try {
        room = await client.joinById(target.code, options);
      } catch (err) {
        const { code, message } = err as { code?: number; message?: string };
        if (code === JOIN_REFUSED_REMOVED) throw new JoinError('removed', target.code);
        if (code === 522) throw new JoinError(/locked/.test(message ?? '') ? 'full' : 'not-found', target.code);
        throw err;
      }
    } else {
      room = await client.joinOrCreate(ROOM_NAME, options);
    }
    this.room = room;

    const welcomed = new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('no welcome from the server')), 8000);
      room.onMessage(MSG.welcome, (m: WelcomeMsg) => {
        window.clearTimeout(timer);
        this.welcome = m;
        resolve();
      });
    });

    room.onMessage(MSG.snapshot, (m: SnapshotWire) => this.onSnapshot(m));
    room.onMessage(MSG.say, (m: SayMsg) => this.events.onSay(m));
    room.onMessage(MSG.ride, (m: RideEventMsg) => this.events.onRide(m));
    room.onMessage(MSG.reset, (m: ResetMsg) => this.events.onReset(m));
    room.onMessage(MSG.convoy, (m: ConvoyEventMsg) => this.events.onConvoy(m));
    room.onMessage(MSG.notice, (m: NoticeMsg) => this.events.onNotice(m));
    room.onStateChange((state: any) => this.events.onState(state, room.sessionId));
    room.onDrop(() => this.events.onStatus('reconnecting'));
    room.onReconnect(() => this.events.onStatus('online'));
    room.onLeave((code: number) => this.events.onStatus(code === CLOSE_REMOVED ? 'removed' : 'offline'));
    room.onError(() => this.events.onStatus('offline'));

    await welcomed;
    this.events.onStatus('online');
  }

  /** Best estimate of the server's clock, in ms. */
  serverNow(): number {
    return performance.now() + (this.offset ?? 0);
  }

  /** The moment in server time that remote entities are drawn at. */
  renderTime(): number {
    return this.serverNow() - NET.interpDelayMs;
  }

  private onSnapshot(m: SnapshotWire): void {
    this.snapshots++;
    const [t, players, traffic] = m;
    const sample = t - performance.now();
    // Follow the fastest packets quickly and ignore late ones, so jitter does not pull the clock back.
    if (this.offset === undefined) this.offset = sample;
    else this.offset += (sample - this.offset) * (sample > this.offset ? 0.3 : 0.01);

    const seenPlayers = new Set<number>();
    for (const p of players) {
      const nid = p[0];
      seenPlayers.add(nid);
      if (nid === this.welcome?.nid) continue;
      let track = this.players.get(nid);
      if (!track) this.players.set(nid, (track = new Track()));
      track.push({
        t,
        x: p[1] / Q_POS,
        y: p[2] / Q_POS,
        z: p[3] / Q_POS,
        yaw: p[4] / Q_ANG,
        pitch: p[5] / Q_ANG,
        roll: p[6] / Q_ANG,
        v: p[7] / Q_VEL,
        steer: p[8] / Q_ANG,
        flags: p[9],
      });
    }
    for (const nid of [...this.players.keys()]) if (!seenPlayers.has(nid)) this.players.delete(nid);

    for (const a of traffic) {
      const id = a[0];
      let track = this.traffic.get(id);
      if (!track) this.traffic.set(id, (track = new Track()));
      track.type = a[1];
      const x = a[2] / Q_POS;
      const z = a[3] / Q_POS;
      track.push({ t, x, y: 0, z, yaw: a[4] / Q_ANG, pitch: 0, roll: 0, v: a[5] / Q_VEL, steer: 0, flags: a[6] });
      const honk = (a[6] & 1) !== 0;
      if (honk && !this.honking.has(id)) this.events.onTrafficHorn(id, a[1], x, z);
      if (honk) this.honking.add(id);
      else this.honking.delete(id);
    }
  }

  sendState(s: AutoState): void {
    if (this.room?.connection?.isOpen) this.room.send(MSG.state, packAutoState(s));
  }

  requestReset(): void {
    this.room?.send(MSG.resetRequest);
  }

  /** Host only, private rooms only. The server checks both. */
  kick(nid: number): void {
    this.room?.send(MSG.kick, nid);
  }

  startConvoy(): void {
    this.room?.send(MSG.convoyStart);
  }

  endConvoy(): void {
    this.room?.send(MSG.convoyEnd);
  }

  /** A deliberate goodbye: the server frees the seat at once instead of holding it for a reconnect. */
  async leave(): Promise<void> {
    try {
      await this.room?.leave(true);
    } catch {
      /* already closed */
    }
  }
}
