/**
 * Headless end-to-end check against a running server.
 *
 *   npm run dev:server        (in one terminal)
 *   npm run test:bots         (in another)
 *
 * 1. An honest bot drives to a passenger, picks them up, drives to the
 *    destination and must be paid by the server.
 * 2. A cheating bot teleports and speed-hacks. The server must refuse its
 *    states, force a reset and pay nothing.
 * 3. A third bot drops its socket mid-session and must get its seat back.
 * 4. Private rooms: matchmaking skips them, a friend joins by invite code, a wrong
 *    code is refused, only the host can remove a player, a removed player stays out,
 *    and the host role passes on when the host leaves.
 * 5. Convoy: only the host starts it, it needs two autos, it pays only while the
 *    autos really are together, and a group photo needs the whole group parked.
 */
import { Client, type Room } from '@colyseus/sdk';
import {
  CLOSE_REMOVED,
  CONVOY,
  JOIN_REFUSED_REMOVED,
  MSG,
  NET,
  PHOTO_SPOTS,
  ROOM_NAME,
  convoyBonus,
  getCity,
  packAutoState,
  shortestRoute,
  type AutoState,
  type ConvoyEventMsg,
  type NoticeMsg,
  type ResetMsg,
  type RideEventMsg,
  type RoomInfo,
  type SnapshotWire,
  type WelcomeMsg,
  Q_POS,
} from '@autowala/shared';

const url = process.env.SERVER_URL ?? `http://localhost:${NET.defaultPort}`;
const city = getCity();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}

interface Bot {
  room: Room;
  welcome: WelcomeMsg;
  pos: { x: number; z: number; yaw: number; v: number };
  clock: number;
  rideEvents: RideEventMsg[];
  resets: ResetMsg[];
  convoy: ConvoyEventMsg[];
  notices: NoticeMsg[];
  leftWith?: number;
  lastSnap?: SnapshotWire;
}

type Target = { kind: 'public' } | { kind: 'create' } | { kind: 'join'; code: string };

async function join(name: string, target: Target = { kind: 'public' }, pid = `bot${Math.random().toString(36).slice(2, 12)}`): Promise<Bot> {
  const client = new Client(url);
  const options = { name, pid };
  const room =
    target.kind === 'create'
      ? await client.create(ROOM_NAME, { ...options, private: true })
      : target.kind === 'join'
        ? await client.joinById(target.code, options)
        : await client.joinOrCreate(ROOM_NAME, options);
  const bot: Bot = {
    room,
    welcome: undefined as unknown as WelcomeMsg,
    pos: { x: 0, z: 0, yaw: 0, v: 0 },
    clock: 0,
    rideEvents: [],
    resets: [],
    convoy: [],
    notices: [],
  };
  const welcomed = new Promise<void>((resolve) => {
    room.onMessage(MSG.welcome, (m: WelcomeMsg) => {
      bot.welcome = m;
      bot.pos = { x: m.spawn.x, z: m.spawn.z, yaw: m.spawn.yaw, v: 0 };
      resolve();
    });
  });
  room.onMessage(MSG.ride, (m: RideEventMsg) => bot.rideEvents.push(m));
  room.onMessage(MSG.reset, (m: ResetMsg) => bot.resets.push(m));
  room.onMessage(MSG.snapshot, (m: SnapshotWire) => (bot.lastSnap = m));
  room.onMessage(MSG.say, () => {});
  room.onMessage(MSG.convoy, (m: ConvoyEventMsg) => bot.convoy.push(m));
  room.onMessage(MSG.notice, (m: NoticeMsg) => bot.notices.push(m));
  room.onLeave((code: number) => (bot.leftWith = code));
  await welcomed;
  return bot;
}

function send(bot: Bot, patch: Partial<AutoState> = {}): void {
  bot.clock += 50;
  const s: AutoState = { t: bot.clock, x: bot.pos.x, y: 0.45, z: bot.pos.z, yaw: bot.pos.yaw, pitch: 0, roll: 0, v: bot.pos.v, steer: 0, flags: 0, ...patch };
  bot.room.send(MSG.state, packAutoState(s));
}

/** Drives along a polyline with gentle acceleration, like a careful driver. */
async function drive(bot: Bot, points: { x: number; z: number }[], cruise = 9): Promise<void> {
  const dt = 0.05;
  for (let i = 1; i < points.length; i++) {
    const target = points[i]!;
    for (;;) {
      const dx = target.x - bot.pos.x;
      const dz = target.z - bot.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.3) break;
      const last = i === points.length - 1;
      const limit = last ? Math.sqrt(2 * 2.5 * dist) : cruise;
      bot.pos.v = Math.min(cruise, limit, bot.pos.v + 2.5 * dt);
      const step = Math.min(dist, Math.max(0.02, bot.pos.v * dt));
      bot.pos.x += (dx / dist) * step;
      bot.pos.z += (dz / dist) * step;
      bot.pos.yaw = Math.atan2(dx, dz);
      send(bot);
      await sleep(50);
    }
  }
  bot.pos.v = 0;
}

async function idle(bot: Bot, ms: number): Promise<void> {
  for (let t = 0; t < ms; t += 50) {
    send(bot);
    await sleep(50);
  }
}

function me(bot: Bot): any {
  return (bot.room.state as any).players.get(bot.room.sessionId);
}

async function honestRide(): Promise<void> {
  console.log('\nHonest bot: complete one ride');
  const bot = await join('Honest Bot');
  check('joined and received a spawn point', Number.isFinite(bot.welcome.spawn.x), `code ${bot.welcome.code}`);
  await idle(bot, 600);

  const waiting: any[] = [];
  (bot.room.state as any).waiting.forEach((w: any) => waiting.push(w));
  check('server placed waiting passengers', waiting.length > 0, `${waiting.length} waiting`);
  waiting.sort((a, b) => Math.hypot(a.x - bot.pos.x, a.z - bot.pos.z) - Math.hypot(b.x - bot.pos.x, b.z - bot.pos.z));
  const target = waiting[0];

  const toPickup = shortestRoute(city, bot.pos.x, bot.pos.z, target.x, target.z);
  await drive(bot, [{ x: bot.pos.x, z: bot.pos.z }, ...toPickup.points]);
  await idle(bot, 1800);
  const pickup = bot.rideEvents.find((e) => e.e === 'pickup');
  check('pickup granted after stopping beside the passenger', !!pickup, pickup && pickup.e === 'pickup' ? `${pickup.personality}, fare ${pickup.fare}` : '');
  if (!pickup || pickup.e !== 'pickup') {
    await bot.room.leave();
    return;
  }
  const p = me(bot);
  check('ride is in server state', p.mActive === true && p.mFare === pickup.fare);
  check('no coins before the drop', p.coins === 0);

  // Confused Chacha can change the destination while the bot is on its way, and then parking at the
  // old place ends nothing. So the bot heads for wherever the server says right now, and if that
  // did not end the ride it looks again and drives on. He changes his mind twice at most.
  let legs = 0;
  while (legs < 4 && !bot.rideEvents.some((e) => e.e === 'drop')) {
    legs++;
    const now = me(bot);
    const toDest = shortestRoute(city, bot.pos.x, bot.pos.z, now.mDestX, now.mDestZ);
    await drive(bot, [{ x: bot.pos.x, z: bot.pos.z }, ...toDest.points]);
    await idle(bot, 1800);
  }
  const drop = bot.rideEvents.find((e) => e.e === 'drop');
  const reroutes = bot.rideEvents.filter((e) => e.e === 'reroute').length;
  check('drop granted at the destination', !!drop, `${legs} drive${legs === 1 ? '' : 's'}, ${reroutes} destination change${reroutes === 1 ? '' : 's'}`);
  if (drop && drop.e === 'drop') {
    check('server paid fare plus tip', drop.coins === drop.fare + drop.tip && me(bot).coins === drop.coins, `fare ${drop.fare} + tip ${drop.tip}, ${drop.stars} stars, satisfaction ${drop.satisfaction}`);
    check('rating is 1 to 5 stars', drop.stars >= 1 && drop.stars <= 5);
    await idle(bot, 300);
    const after = me(bot);
    // If another passenger was waiting right at the destination, the parked bot is given that
    // ride at once. That is the game working, so it is accepted when a second pickup was announced.
    const pickups = bot.rideEvents.filter((e) => e.e === 'pickup').length;
    check('finished ride is counted and cleared from state', after.rides === 1 && (after.mActive === false || pickups === 2), `mActive ${after.mActive}, rides ${after.rides}, pickups ${pickups}`);
  }
  await bot.room.leave();
}

async function cheater(): Promise<void> {
  console.log('\nCheating bot: teleport and speed hack');
  const bot = await join('Cheater Bot');
  await idle(bot, 500);
  const start = { ...bot.pos };

  const waiting: any[] = [];
  (bot.room.state as any).waiting.forEach((w: any) => waiting.push(w));
  waiting.sort((a, b) => Math.hypot(b.x - start.x, b.z - start.z) - Math.hypot(a.x - start.x, a.z - start.z));
  const far = waiting[0];

  // Jump straight to a far passenger and pretend to be parked there.
  bot.pos = { x: far.x, z: far.z, yaw: 0, v: 0 };
  await idle(bot, 2200);
  check('teleport did not grant a pickup', !bot.rideEvents.some((e) => e.e === 'pickup'));
  check('server forced a reset', bot.resets.some((r) => r.reason === 'invalid-movement'));

  const mine = bot.lastSnap?.[1].find((s) => s[0] === bot.welcome.nid);
  const seenX = mine ? mine[1] / Q_POS : NaN;
  const seenZ = mine ? mine[3] / Q_POS : NaN;
  check('other players never saw the teleported position', Math.hypot(seenX - far.x, seenZ - far.z) > 20, `server has (${seenX.toFixed(0)}, ${seenZ.toFixed(0)})`);

  // Obey the reset, then claim an impossible speed.
  const reset = bot.resets[bot.resets.length - 1]!;
  bot.pos = { x: reset.x, z: reset.z, yaw: reset.yaw, v: 0 };
  await idle(bot, 400);
  const resetsBefore = bot.resets.length;
  for (let i = 0; i < 12; i++) {
    bot.pos.x += 2.2;
    send(bot, { v: 44 });
    await sleep(50);
  }
  await sleep(300);
  check('speed hack was rejected', bot.resets.length > resetsBefore);
  check('cheater earned nothing', me(bot).coins === 0);
  await bot.room.leave();
}

async function reconnect(): Promise<void> {
  console.log('\nReconnecting bot: drop the socket and come back');
  const bot = await join('Flaky Bot');
  // The SDK only auto-reconnects a room that has been up for 5 seconds.
  await idle(bot, 5600);
  const sessionId = bot.room.sessionId;
  let reconnected = false;
  bot.room.onReconnect(() => (reconnected = true));
  // Simulate a network failure, not a polite leave.
  (bot.room as any).connection.transport.ws?.close(4010);
  for (let t = 0; t < 8000 && !reconnected; t += 100) await sleep(100);
  check('client reconnected by itself', reconnected);
  await idle(bot, 500);
  const p = me(bot);
  check('same seat after reconnecting', bot.room.sessionId === sessionId && !!p && p.connected === true, p ? `nid ${p.nid}` : 'no player');
  await bot.room.leave();
}

/** Resolves to the error a join was refused with, or null when it unexpectedly succeeded. */
async function refused(name: string, target: Target, pid?: string): Promise<{ code?: number; message?: string } | null> {
  try {
    const bot = await join(name, target, pid);
    await bot.room.leave();
    return null;
  } catch (err) {
    return err as { code?: number; message?: string };
  }
}

async function until(cond: () => boolean, ms: number): Promise<boolean> {
  for (let t = 0; t < ms; t += 50) {
    if (cond()) return true;
    await sleep(50);
  }
  return cond();
}

const state = (bot: Bot): any => bot.room.state as any;

async function roomInfo(code: string): Promise<RoomInfo> {
  return (await (await fetch(`${url}/api/rooms/${code}`)).json()) as RoomInfo;
}

async function privateRooms(): Promise<void> {
  console.log('\nPrivate rooms: invite code, removal, host hand-over');
  const host = await join('Host Bot', { kind: 'create' });
  await idle(host, 300);
  const code = host.welcome.code;
  check('created room has a five-character invite code', /^[A-HJ-NP-Z2-9]{5}$/.test(code), code);
  check('room is marked private and the creator is host', state(host).isPrivate === true && state(host).hostNid === host.welcome.nid);

  const stranger = await join('Stranger Bot');
  check('quick play does not land in the private room', stranger.welcome.code !== code, `public room ${stranger.welcome.code}`);
  check('the public room is not marked private', state(stranger).isPrivate === false);
  await stranger.room.leave();

  const friendPid = 'friendpid0001';
  const friend = await join('Friend Bot', { kind: 'join', code }, friendPid);
  await idle(friend, 300);
  check('friend joined by invite code', friend.welcome.code === code && state(host).players.size === 2, `${state(host).players.size} players`);
  check('host was told that the friend arrived', host.notices.some((n) => n.e === 'joined' && n.name === 'Friend Bot'));

  const wrong = [...code].reverse().join('') === code ? 'ZZZZ9' : [...code].reverse().join('');
  const bad = await refused('Lost Bot', { kind: 'join', code: wrong });
  check('a wrong code is refused', !!bad, bad ? `error ${bad.code}: ${bad.message}` : 'joined!');

  const info = await roomInfo(code);
  check('lookup reports the room and its head count', info.exists && info.players === 2 && info.max === NET.maxPlayers && info.private && !info.full, JSON.stringify(info));
  check('lookup of an unknown code says it does not exist', (await roomInfo(wrong)).exists === false);

  // Only the host may remove a player.
  friend.room.send(MSG.kick, host.welcome.nid);
  await idle(host, 400);
  check('a guest cannot remove anyone', friend.notices.some((n) => n.e === 'denied' && n.why === 'not-host') && host.leftWith === undefined && state(host).players.size === 2);

  host.room.send(MSG.kick, friend.welcome.nid);
  await until(() => friend.leftWith !== undefined, 3000);
  await idle(host, 400);
  check('host removed the guest', friend.leftWith === CLOSE_REMOVED && state(host).players.size === 1, `close code ${friend.leftWith}, ${state(host).players.size} player(s) left`);
  check('host was told the guest was removed', host.notices.some((n) => n.e === 'removed' && n.name === 'Friend Bot'));
  const again = await refused('Friend Bot', { kind: 'join', code }, friendPid);
  check('the removed player cannot walk back in', !!again && again.code === JOIN_REFUSED_REMOVED, again ? `error ${again.code}` : 'joined!');

  const second = await join('Second Bot', { kind: 'join', code });
  await idle(second, 300);
  check('another friend can still join', state(second).players.size === 2);
  await host.room.leave();
  await until(() => state(second).hostNid === second.welcome.nid, 3000);
  check('host role passes on when the host leaves', state(second).hostNid === second.welcome.nid && second.notices.some((n) => n.e === 'host' && n.nid === second.welcome.nid));
  await second.room.leave();
  await sleep(300);
  check('an empty private room is closed', (await roomInfo(code)).exists === false);

  // A public room: nobody can be removed from it, host or not.
  const pubA = await join('Public A');
  const pubB = await join('Public B');
  await idle(pubA, 300);
  if (pubA.welcome.code === pubB.welcome.code) {
    const hostBot = state(pubA).hostNid === pubA.welcome.nid ? pubA : pubB;
    const other = hostBot === pubA ? pubB : pubA;
    hostBot.room.send(MSG.kick, other.welcome.nid);
    await idle(hostBot, 400);
    check('nobody can be removed from a public room', hostBot.notices.some((n) => n.e === 'denied' && n.why === 'not-private') && other.leftWith === undefined);
  } else {
    check('two quick-play bots share one public room', false, `${pubA.welcome.code} vs ${pubB.welcome.code}`);
  }
  await pubA.room.leave();
  await pubB.room.leave();
}

async function convoy(): Promise<void> {
  console.log('\nConvoy: paid only for really driving together');
  const a = await join('Convoy A', { kind: 'create' });
  await idle(a, 300);
  a.room.send(MSG.convoyStart);
  await idle(a, 300);
  check('a convoy cannot start with one auto', a.notices.some((n) => n.e === 'denied' && n.why === 'need-two') && state(a).convoy === '');

  const b = await join('Convoy B', { kind: 'join', code: a.welcome.code });
  await Promise.all([idle(a, 400), idle(b, 400)]);
  b.room.send(MSG.convoyStart);
  await Promise.all([idle(a, 300), idle(b, 300)]);
  check('a guest cannot start the convoy', b.notices.some((n) => n.e === 'denied' && n.why === 'not-host') && state(a).convoy === '');
  check('passengers are waiting before the convoy', state(a).waiting.size > 0, `${state(a).waiting.size} waiting`);

  a.room.send(MSG.convoyStart);
  await Promise.all([idle(a, 300), idle(b, 300)]);
  check('host started a countdown', state(b).convoy === 'countdown' && state(b).cCount > 0, `count ${state(b).cCount}`);
  check('the passenger stand closed for the convoy', state(a).waiting.size === 0);
  await Promise.all([idle(a, CONVOY.countdown * 1000 + 200), idle(b, CONVOY.countdown * 1000 + 200)]);
  check('convoy is on after the countdown', state(a).convoy === 'on' && b.convoy.some((m) => m.e === 'start'));
  check('both autos are in the group', me(a).cIn === true && me(b).cIn === true && state(a).cGroup === 2, `group ${state(a).cGroup}`);

  // Drive east together along Ghanta Ghar Road, one behind the other, past the 100 m mark.
  const lane = -2.5;
  await Promise.all([drive(a, [{ x: a.pos.x, z: lane }, { x: 52, z: lane }]), drive(b, [{ x: b.pos.x, z: lane }, { x: 45, z: lane }])]);
  await Promise.all([idle(a, 300), idle(b, 300)]);
  const pay = convoyBonus(2);
  const metres1 = state(a).cMetres;
  check('distance driven together is counted', metres1 >= 100 && metres1 <= 125, `${metres1} m`);
  check('both were paid the convoy bonus', me(a).coins === pay && me(b).coins === pay && a.convoy.some((m) => m.e === 'bonus' && m.coins === pay), `₹${me(a).coins} and ₹${me(b).coins}`);

  // Turn round and park the whole group on the Ghanta Ghar photo spot.
  const spot = PHOTO_SPOTS[0]!;
  await drive(a, [{ x: a.pos.x, z: lane }, { x: spot.x + 8, z: lane }]);
  await idle(a, CONVOY.photoHold * 1000 + 600);
  check('one auto alone on the spot is not a group photo', state(a).cPhotos === 0);
  await drive(b, [{ x: b.pos.x, z: lane }, { x: spot.x + 1, z: lane }]);
  await Promise.all([idle(a, CONVOY.photoHold * 1000 + 600), idle(b, CONVOY.photoHold * 1000 + 600)]);
  const photo = a.convoy.find((m) => m.e === 'photo');
  check('group photo taken once everyone is parked on the spot', state(a).cPhotos === 1 && !!photo && photo.e === 'photo' && photo.spot === 0 && photo.coins === CONVOY.photoCoins);
  const afterPhoto = me(a).coins;
  await Promise.all([idle(a, CONVOY.photoHold * 1000 + 400), idle(b, CONVOY.photoHold * 1000 + 400)]);
  check('the same spot pays only once', me(a).coins === afterPhoto && a.convoy.filter((m) => m.e === 'photo').length === 1);

  // One auto drives off alone. Once it is out of range nothing more may be counted or paid.
  await drive(a, [{ x: a.pos.x, z: lane }, { x: a.pos.x + 45, z: lane }]);
  await idle(a, 300);
  const metres2 = state(a).cMetres;
  const coins2 = me(a).coins;
  check('an auto that drives off is out of the group', me(a).cIn === false && me(b).cIn === false && state(a).cGroup === 0, `gap ${(a.pos.x - b.pos.x).toFixed(0)} m`);
  await drive(a, [{ x: a.pos.x, z: lane }, { x: a.pos.x + 60, z: lane }]);
  await idle(a, 300);
  check('driving apart earns no distance and no coins', state(a).cMetres === metres2 && me(a).coins === coins2, `${metres2} m → ${state(a).cMetres} m`);

  b.room.send(MSG.convoyEnd);
  await idle(a, 300);
  check('a guest cannot end the convoy', state(a).convoy === 'on');
  a.room.send(MSG.convoyEnd);
  await Promise.all([idle(a, 400), idle(b, 400)]);
  const end = b.convoy.find((m) => m.e === 'end');
  const expected = pay + CONVOY.photoCoins;
  check('host ended the convoy and everyone got the summary', state(a).convoy === '' && !!end && end.e === 'end' && end.reason === 'host' && end.photos === 1 && end.coins === expected, end ? JSON.stringify(end) : '');
  check('coins in the purse match what the convoy paid', me(a).coins === expected && me(b).coins === expected, `₹${me(a).coins} and ₹${me(b).coins}, expected ₹${expected}`);
  await until(() => state(a).waiting.size > 0, 4000);
  check('passengers come back after the convoy', state(a).waiting.size > 0);

  // A convoy whose other autos all leave is ended by the server.
  a.room.send(MSG.convoyStart);
  await Promise.all([idle(a, 500), idle(b, 500)]);
  await b.room.leave();
  const ended = await (async () => {
    for (let t = 0; t < (CONVOY.countdown + CONVOY.aloneGrace + 4) * 1000; t += 250) {
      await idle(a, 250);
      if (state(a).convoy === '') return true;
    }
    return false;
  })();
  check('server ends a convoy that is down to one auto', ended && a.convoy.some((m) => m.e === 'end' && m.reason === 'alone'));
  await a.room.leave();
}

const only = process.argv[2];
const suites: Record<string, () => Promise<void>> = { honestRide, cheater, reconnect, privateRooms, convoy };
try {
  for (const [name, run] of Object.entries(suites)) if (!only || only === name) await run();
} catch (err) {
  console.error(err);
  failures++;
}
console.log(failures === 0 ? '\nAll bot checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
