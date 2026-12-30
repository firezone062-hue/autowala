/**
 * Eight clients in one private room, all driving at once, against a running server.
 *
 *   npm start                 (in one terminal)
 *   npm run test:load         (in another)
 *
 * Checks that a full room works and measures what it costs: snapshot rate and jitter,
 * how far the server's picture of each auto is from the truth, and bytes per second
 * per client in both directions (WebSocket payload, without TCP and TLS overhead).
 */
import { Client, type Room } from '@colyseus/sdk';
import { MSG, NET, Q_POS, ROOM_NAME, getCity, packAutoState, shortestRoute, type ResetMsg, type RoomInfo, type SnapshotWire, type WelcomeMsg } from '@autowala/shared';

const url = process.env.SERVER_URL ?? `http://localhost:${NET.defaultPort}`;
const SECONDS = Number(process.env.SECONDS ?? 25);
const city = getCity();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}

interface Bot {
  room: Room;
  nid: number;
  pos: { x: number; z: number; yaw: number; v: number };
  clock: number;
  resets: ResetMsg[];
  snapTimes: number[];
  bytesIn: number;
  bytesOut: number;
  minPlayersSeen: number;
  worstError: number;
}

const bots: Bot[] = [];

function sizeOf(data: unknown): number {
  if (typeof data === 'string') return Buffer.byteLength(data);
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (ArrayBuffer.isView(data)) return data.byteLength;
  return 0;
}

async function join(i: number, code?: string): Promise<Bot> {
  const client = new Client(url);
  const options = { name: `Load Bot ${i + 1}`, pid: `loadbot${String(i).padStart(4, '0')}` };
  const room = code ? await client.joinById(code, options) : await client.create(ROOM_NAME, { ...options, private: true });
  const bot: Bot = { room, nid: 0, pos: { x: 0, z: 0, yaw: 0, v: 0 }, clock: 0, resets: [], snapTimes: [], bytesIn: 0, bytesOut: 0, minPlayersSeen: 99, worstError: 0 };
  const welcomed = new Promise<WelcomeMsg>((resolve) => room.onMessage(MSG.welcome, resolve));
  room.onMessage(MSG.reset, (m: ResetMsg) => bot.resets.push(m));
  room.onMessage('*', () => {});
  room.onMessage(MSG.snapshot, (m: SnapshotWire) => {
    if (!measuring) return;
    bot.snapTimes.push(performance.now());
    bot.minPlayersSeen = Math.min(bot.minPlayersSeen, m[1].length);
    // Compare what the server says about every other auto with where that bot really is.
    for (const p of m[1]) {
      const other = bots.find((b) => b.nid === p[0]);
      if (!other || other === bot) continue;
      const err = Math.hypot(p[1] / Q_POS - other.pos.x, p[3] / Q_POS - other.pos.z);
      bot.worstError = Math.max(bot.worstError, err);
    }
  });
  const w = await welcomed;
  bot.nid = w.nid;
  bot.pos = { x: w.spawn.x, z: w.spawn.z, yaw: w.spawn.yaw, v: 0 };

  // Count payload bytes on the socket itself.
  const ws = (room as any).connection.transport.ws as WebSocket;
  ws.addEventListener('message', (e: MessageEvent) => {
    if (measuring) bot.bytesIn += sizeOf(e.data);
  });
  const send = ws.send.bind(ws);
  ws.send = (data: any) => {
    if (measuring) bot.bytesOut += sizeOf(data);
    send(data);
  };
  return bot;
}

let measuring = false;
let running = true;

function report(bot: Bot): void {
  bot.clock += 50;
  bot.room.send(MSG.state, packAutoState({ t: bot.clock, x: bot.pos.x, y: 0.45, z: bot.pos.z, yaw: bot.pos.yaw, pitch: 0, roll: 0, v: bot.pos.v, steer: 0, flags: 0 }));
}

/** Drives from pickup point to pickup point for as long as the test runs. */
async function wander(bot: Bot, seed: number): Promise<void> {
  const dt = 0.05;
  const cruise = 10;
  let n = seed;
  while (running) {
    n = (n * 7 + 3) % city.pickups.length;
    const target = city.pickups[n]!;
    const points = shortestRoute(city, bot.pos.x, bot.pos.z, target.rx, target.rz).points;
    for (const p of points) {
      while (running) {
        const dx = p.x - bot.pos.x;
        const dz = p.z - bot.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.3) break;
        bot.pos.v = Math.min(cruise, bot.pos.v + 2.5 * dt);
        const step = Math.min(dist, bot.pos.v * dt);
        bot.pos.x += (dx / dist) * step;
        bot.pos.z += (dz / dist) * step;
        bot.pos.yaw = Math.atan2(dx, dz);
        report(bot);
        await sleep(50);
      }
    }
  }
}

try {
  console.log(`\nLoad test: ${NET.maxPlayers} clients in one private room for ${SECONDS} s`);
  const host = await join(0);
  bots.push(host);
  const code = (host.room.state as any).code as string;
  for (let i = 1; i < NET.maxPlayers; i++) bots.push(await join(i, code));
  await sleep(500);
  check(`${NET.maxPlayers} clients joined room ${code}`, (host.room.state as any).players.size === NET.maxPlayers, `${(host.room.state as any).players.size} players in state`);
  check('every client got its own number', new Set(bots.map((b) => b.nid)).size === NET.maxPlayers, bots.map((b) => b.nid).join(' '));

  const info = (await (await fetch(`${url}/api/rooms/${code}`)).json()) as RoomInfo;
  check('lookup reports the room as full', info.exists && info.full && info.players === NET.maxPlayers, JSON.stringify(info));
  let ninth: { code?: number; message?: string } | null = null;
  try {
    const extra = await new Client(url).joinById(code, { name: 'Ninth Bot' });
    await extra.leave();
  } catch (err) {
    ninth = err as { code?: number; message?: string };
  }
  check('a ninth client is refused', !!ninth, ninth ? `error ${ninth.code}: ${ninth.message}` : 'joined!');

  const drivers = bots.map((b, i) => wander(b, i * 13 + 1));
  await sleep(2000); // let everyone get rolling before measuring
  measuring = true;
  const t0 = performance.now();
  await sleep(SECONDS * 1000);
  measuring = false;
  const elapsed = (performance.now() - t0) / 1000;
  running = false;
  await Promise.all(drivers);

  const rates = bots.map((b) => b.snapTimes.length / elapsed);
  const gaps = bots.flatMap((b) => b.snapTimes.slice(1).map((t, i) => t - b.snapTimes[i]!)).sort((x, y) => x - y);
  const p95 = gaps[Math.floor(gaps.length * 0.95)] ?? 0;
  const maxGap = gaps[gaps.length - 1] ?? 0;
  const down = bots.map((b) => b.bytesIn / elapsed / 1024);
  const up = bots.map((b) => b.bytesOut / elapsed / 1024);
  const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const worst = Math.max(...bots.map((b) => b.worstError));

  check('every client receives about 20 snapshots a second', Math.min(...rates) >= NET.tickHz * 0.9, `${Math.min(...rates).toFixed(1)}–${Math.max(...rates).toFixed(1)} per second`);
  check('snapshots arrive evenly', p95 < 90 && maxGap < 250, `95% of gaps under ${p95.toFixed(0)} ms, longest ${maxGap.toFixed(0)} ms`);
  check('every snapshot carries all eight autos', Math.min(...bots.map((b) => b.minPlayersSeen)) === NET.maxPlayers, `fewest seen ${Math.min(...bots.map((b) => b.minPlayersSeen))}`);
  check("the server's picture of each auto is within 3 m of the truth", worst < 3, `worst ${worst.toFixed(2)} m at ${(10 * 3.6).toFixed(0)} km/h`);
  check('no honest driver was reset', bots.every((b) => b.resets.length === 0), `${bots.reduce((s, b) => s + b.resets.length, 0)} resets`);
  check('all eight are still in the room', (host.room.state as any).players.size === NET.maxPlayers);
  check('download per client is under 15 KB/s', Math.max(...down) < 15, `${avg(down).toFixed(1)} KB/s average, ${Math.max(...down).toFixed(1)} KB/s highest`);
  console.log(`\n  Measured over ${elapsed.toFixed(0)} s on this machine (loopback, no real network):`);
  console.log(`    download per client   ${avg(down).toFixed(2)} KB/s average, ${Math.max(...down).toFixed(2)} KB/s highest`);
  console.log(`    upload per client     ${avg(up).toFixed(2)} KB/s average`);
  console.log(`    server sends in total ${(avg(down) * bots.length).toFixed(1)} KB/s for the room`);
  console.log(`    snapshot rate         ${avg(rates).toFixed(1)} per second`);

  for (const b of bots) await b.room.leave();
} catch (err) {
  console.error(err);
  failures++;
}
console.log(failures === 0 ? '\nLoad test passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
