import { Room, ServerError, matchMaker, type Client } from 'colyseus';
import {
  CLOSE_REMOVED,
  CONVOY,
  FLAG,
  JOIN_REFUSED_REMOVED,
  MSG,
  NET,
  Q_ANG,
  Q_POS,
  Q_VEL,
  getCity,
  makeInviteCode,
  makeRng,
  nearestOnGraph,
  unpackAutoState,
  type JoinOptions,
  type NoticeMsg,
  type PlayerSnapWire,
  type ResetMsg,
  type SnapshotWire,
  type WelcomeMsg,
} from '@autowala/shared';
import { Convoy } from '../modes/convoy.ts';
import { PassengerMissions } from '../modes/passengerMissions.ts';
import { TrafficSim, type Obstacle } from '../sim/traffic.ts';
import { makeDriver, validateState, type Driver } from './drivers.ts';
import { MastiState, Player } from './state.ts';

const TRAFFIC_COUNT = 16;

function cleanPid(raw: unknown): string {
  return typeof raw === 'string' && /^[a-z0-9]{8,40}$/i.test(raw) ? raw : '';
}

function cleanName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  const trimmed = s.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16);
  return trimmed || `Auto Wala ${Math.floor(100 + Math.random() * 900)}`;
}

export class MastiRoom extends Room<{ state: MastiState }> {
  override maxClients = NET.maxPlayers;
  override patchRate = 100;
  override state = new MastiState();

  private readonly city = getCity();
  private readonly drivers = new Map<string, Driver>();
  private traffic!: TrafficSim;
  private missions!: PassengerMissions;
  private convoy!: Convoy;
  private readonly startedAt = Date.now();
  /** Install ids of players the host removed. They cannot join this room again. */
  private readonly removedPids = new Set<string>();
  /** Sessions being removed right now, so their seat is not held for a reconnect. */
  private readonly removing = new Set<string>();
  private readonly pids = new Map<string, string>();

  private now(): number {
    return Date.now() - this.startedAt;
  }

  override async onCreate(options: JoinOptions = {}): Promise<void> {
    // The invite code doubles as the room id, so friends join with joinById(code).
    let code = makeInviteCode();
    while ((await matchMaker.query({ roomId: code })).length > 0) code = makeInviteCode();
    this.roomId = code;
    this.state.code = code;
    if (options.private === true) {
      this.state.isPrivate = true;
      await this.setPrivate(true);
    }

    this.maxMessagesPerSecond = 60;
    this.traffic = new TrafficSim(this.city, TRAFFIC_COUNT, 11);
    this.missions = new PassengerMissions(this.city, this.state, makeRng(Date.now() & 0xffffff), {
      say: (sessionId, msg) => this.clientFor(sessionId)?.send(MSG.say, msg),
      ride: (sessionId, msg) => this.clientFor(sessionId)?.send(MSG.ride, msg),
    });
    this.convoy = new Convoy(this.state, {
      to: (sessionId, msg) => this.clientFor(sessionId)?.send(MSG.convoy, msg),
      all: (msg) => this.broadcast(MSG.convoy, msg),
    });

    this.onMessage(MSG.state, (client, raw) => this.onClientState(client, raw));
    this.onMessage(MSG.resetRequest, (client) => {
      const driver = this.drivers.get(client.sessionId);
      if (driver) this.forceReset(client, driver, 'requested');
    });
    this.onMessage(MSG.kick, (client, raw) => this.onKick(client, raw));
    this.onMessage(MSG.convoyStart, (client) => this.onConvoyStart(client));
    this.onMessage(MSG.convoyEnd, (client) => {
      if (!this.isHost(client)) return this.notice(client, { e: 'denied', why: 'not-host' });
      if (!this.convoy.active) return;
      this.convoy.end('host');
      this.missions.setOpen(true);
    });

    this.setSimulationInterval((dtMs) => this.tick(dtMs / 1000), 1000 / NET.tickHz);
  }

  private clientFor(sessionId: string): Client | undefined {
    return this.clients.find((c) => c.sessionId === sessionId);
  }

  private notice(client: Client, msg: NoticeMsg): void {
    client.send(MSG.notice, msg);
  }

  private isHost(client: Client): boolean {
    const p = this.state.players.get(client.sessionId);
    return !!p && p.nid === this.state.hostNid;
  }

  private freeNid(): number {
    const used = new Set<number>();
    for (const d of this.drivers.values()) used.add(d.nid);
    for (let i = 1; i <= NET.maxPlayers; i++) if (!used.has(i)) return i;
    return NET.maxPlayers;
  }

  /** The host is whoever has been here longest among the connected players. */
  private pickHost(): void {
    let best: { nid: number; name: string; connected: boolean } | undefined;
    this.state.players.forEach((p) => {
      if (!best || (p.connected && !best.connected) || (p.connected === best.connected && p.nid < best.nid)) best = { nid: p.nid, name: p.name, connected: p.connected };
    });
    const nid = best?.nid ?? 0;
    if (nid === this.state.hostNid) return;
    this.state.hostNid = nid;
    if (best) this.broadcast(MSG.notice, { e: 'host', nid, name: best.name } satisfies NoticeMsg);
  }

  override onAuth(_client: Client, options: JoinOptions = {}): boolean {
    const pid = cleanPid(options.pid);
    if (pid && this.removedPids.has(pid)) throw new ServerError(JOIN_REFUSED_REMOVED, 'removed from this room');
    return true;
  }

  override onJoin(client: Client, options: JoinOptions = {}): void {
    const nid = this.freeNid();
    // Line the autos up on the left lane of Ghanta Ghar Road, heading east.
    const spawn = { x: -58 - nid * 7, z: -2.5, yaw: Math.PI / 2 };
    const driver = makeDriver(client.sessionId, nid, spawn, this.now());
    this.drivers.set(client.sessionId, driver);
    this.pids.set(client.sessionId, cleanPid(options.pid));

    const player = new Player();
    player.nid = nid;
    player.name = cleanName(options.name);
    this.state.players.set(client.sessionId, player);
    if (this.state.hostNid === 0) this.state.hostNid = nid;

    const welcome: WelcomeMsg = { nid, serverTime: this.now(), spawn, code: this.state.code };
    client.send(MSG.welcome, welcome);
    this.broadcast(MSG.notice, { e: 'joined', name: player.name } satisfies NoticeMsg, { except: client });
  }

  override onDrop(client: Client): void {
    // A removed player gets no seat to come back to.
    if (this.removing.has(client.sessionId)) return;
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = false;
    // Hold the seat, score and passenger while the player reconnects.
    this.allowReconnection(client, NET.reconnectSeconds);
  }

  override onReconnect(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = true;
    const driver = this.drivers.get(client.sessionId);
    if (driver) {
      driver.lastServerMs = this.now();
      driver.budget = 4;
    }
  }

  override onLeave(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    const removed = this.removing.delete(client.sessionId);
    this.missions.abandon(client.sessionId);
    this.convoy.forget(client.sessionId);
    this.drivers.delete(client.sessionId);
    this.pids.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    if (player) this.broadcast(MSG.notice, { e: removed ? 'removed' : 'left', name: player.name } satisfies NoticeMsg);
    if (player && player.nid === this.state.hostNid) this.pickHost();
  }

  private onKick(client: Client, raw: unknown): void {
    if (!this.isHost(client)) return this.notice(client, { e: 'denied', why: 'not-host' });
    if (!this.state.isPrivate) return this.notice(client, { e: 'denied', why: 'not-private' });
    const nid = typeof raw === 'number' ? raw : -1;
    let targetId = '';
    this.state.players.forEach((p, sessionId) => {
      if (p.nid === nid) targetId = sessionId;
    });
    if (!targetId || targetId === client.sessionId) return this.notice(client, { e: 'denied', why: 'bad-target' });

    const pid = this.pids.get(targetId);
    if (pid) this.removedPids.add(pid);
    this.removing.add(targetId);
    const target = this.clientFor(targetId);
    if (target) {
      target.leave(CLOSE_REMOVED);
    } else {
      // The player is in the middle of a reconnect: there is no socket to close, so free the seat here.
      const player = this.state.players.get(targetId);
      this.removing.delete(targetId);
      this.missions.abandon(targetId);
      this.convoy.forget(targetId);
      this.drivers.delete(targetId);
      this.pids.delete(targetId);
      this.state.players.delete(targetId);
      if (player) this.broadcast(MSG.notice, { e: 'removed', name: player.name } satisfies NoticeMsg);
    }
  }

  private onConvoyStart(client: Client): void {
    if (!this.isHost(client)) return this.notice(client, { e: 'denied', why: 'not-host' });
    if (this.convoy.active) return;
    let connected = 0;
    this.state.players.forEach((p) => {
      if (p.connected) connected++;
    });
    if (connected < CONVOY.minPlayers) return this.notice(client, { e: 'denied', why: 'need-two' });
    this.missions.setOpen(false);
    this.convoy.start(this.state.players.get(client.sessionId)?.name ?? '');
  }

  private forceReset(client: Client, driver: Driver, reason: ResetMsg['reason']): void {
    const from = reason === 'requested' ? driver.state : driver.lastValid;
    const hit = nearestOnGraph(this.city, from.x, from.z);
    const edge = this.city.edges[hit.edge]!;
    const yaw = edge.axis === 'x' ? Math.PI / 2 : 0;
    driver.lastValid = { x: hit.x, z: hit.z, yaw };
    driver.awaitingReset = true;
    driver.strikes = 0;
    driver.state = { ...driver.state, x: hit.x, z: hit.z, yaw, v: 0 };
    const msg: ResetMsg = { x: hit.x, z: hit.z, yaw, reason };
    client.send(MSG.reset, msg);
  }

  private onClientState(client: Client, raw: unknown): void {
    const driver = this.drivers.get(client.sessionId);
    if (!driver) return;
    const next = unpackAutoState(raw);
    if (!next) return;
    const verdict = validateState(driver, next, this.now(), this.city);
    if (verdict.ok) {
      driver.strikes = Math.max(0, driver.strikes - 0.05);
      return;
    }
    if (verdict.reason === 'stale' || verdict.reason === 'awaiting-reset') return;
    driver.rejected++;
    driver.strikes++;
    if (driver.strikes >= 3) this.forceReset(client, driver, verdict.reason === 'bounds' ? 'out-of-bounds' : 'invalid-movement');
  }

  private tick(dt: number): void {
    const obstacles: Obstacle[] = [];
    for (const d of this.drivers.values()) {
      if (!d.hasState) continue;
      obstacles.push({ x: d.state.x, z: d.state.z, halfLength: 1.3, yaw: d.state.yaw, honking: (d.state.flags & FLAG.horn) !== 0 });
    }
    this.traffic.step(dt, obstacles);
    this.missions.update(dt, this.drivers, this.traffic.agents);
    const wasConvoy = this.convoy.active;
    this.convoy.update(dt, this.drivers);
    // The server ended it by itself (everyone else left): the passenger stand opens again.
    if (wasConvoy && !this.convoy.active) this.missions.setOpen(true);

    const players: PlayerSnapWire[] = [];
    for (const d of this.drivers.values()) {
      if (!d.hasState) continue;
      const s = d.state;
      players.push([
        d.nid,
        Math.round(s.x * Q_POS),
        Math.round(s.y * Q_POS),
        Math.round(s.z * Q_POS),
        Math.round(s.yaw * Q_ANG),
        Math.round(s.pitch * Q_ANG),
        Math.round(s.roll * Q_ANG),
        Math.round(s.v * Q_VEL),
        Math.round(s.steer * Q_ANG),
        s.flags,
      ]);
    }
    const snap: SnapshotWire = [this.now(), players, this.traffic.snapshot()];
    this.broadcast(MSG.snapshot, snap);
  }
}
