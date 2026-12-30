/**
 * Drives one complete ride in a real browser, using keyboard input only:
 * join → drive to a waiting passenger → stop → pick up → drive to the destination → drop → get paid.
 *
 * The autopilot follows the destination in the mission, not the one read at pickup, so it also
 * finishes a ride with Confused Chacha, who changes his mind on the way. With Bhukkad Bhai on
 * board it stops at food stalls it passes. After the drop it checks that a passenger line was voiced.
 *
 *   npm run build && npm start        (in another terminal)
 *   npm run test:browser
 *
 * Options (environment): PASSENGER=chacha (or jaldi, neend, pinky, molbhav, bhukkad) picks up that
 * kind of passenger, waiting up to a minute for one to appear. GAME_LANG=bn (or hinglish, hi; the
 * default is en) plays in that language and prints what the passenger said. CRASH=1 swerves into the roadside
 * mid-ride and reports the passenger's reaction. WEBGL=1 forces the WebGL 2 fallback. HEADED=1
 * shows the browser window.
 */
import { BASE, SHOTS as out, assertServerUp, launch } from './launch.mjs';

await assertServerUp();
const query = process.env.WEBGL ? '?webgl' : '';
const tag = process.env.WEBGL ? 'ride-webgl' : 'ride';
const wanted = process.env.PASSENGER ?? '';
const lang = process.env.GAME_LANG ?? 'en';
/** How two toasts this script counts begin in each language. */
const REROUTE_TITLE = { en: 'Destination changed', hinglish: 'Manzil badal', hi: 'मंज़िल बदल', bn: 'গন্তব্য বদলে' }[lang];
const SNACK_LINE = { en: 'Snack ', hinglish: 'Snack ', hi: 'स्नैक ', bn: 'জলখাবার ' }[lang];
if (!REROUTE_TITLE) { console.error(`GAME_LANG must be en, hinglish, hi or bn, not "${lang}".`); process.exit(2); }
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack ?? ''}`));
await page.goto(BASE + query, { waitUntil: 'load' });
await page.click(`.lang [data-lang=${lang}]`);
await page.fill('#driver-name', 'Robo Driver');
await page.click('button[type=submit]');
await page.waitForSelector('.hud', { timeout: 40000 });
// Toasts disappear after a few seconds, so every one that is ever shown is written down as it appears.
await page.evaluate(() => {
  window.__toasts = [];
  window.__said = [];
  // Reaction clips (only with a local pack in the build): which one answered which moment.
  window.__memes = [];
  let memesPlayed = 0;
  setInterval(() => {
    const m = window.__aw?.audio.stats().memes;
    if (m && m.played > memesPlayed) {
      memesPlayed = m.played;
      window.__memes.push(`${m.last.event} → ${m.last.id} (${m.last.lang})`);
    }
  }, 100);
  const seen = new WeakSet();
  const scan = () => {
    // the subtitle bubble: who spoke and what the player read
    const bubble = document.querySelector('.bubble')?.textContent ?? '';
    if (bubble && window.__said.at(-1) !== bubble) window.__said.push(bubble);
    for (const el of document.querySelectorAll('.toast')) {
      if (seen.has(el)) continue;
      seen.add(el);
      window.__toasts.push({ title: el.querySelector('.toast-title')?.textContent ?? '', lines: [...el.querySelectorAll('.toast-line')].map((l) => l.textContent ?? '') });
    }
  };
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
});
await page.waitForTimeout(1500);

const held = new Set();
const key = async (code, on) => {
  if (on && !held.has(code)) { held.add(code); await page.keyboard.down(code); }
  else if (!on && held.has(code)) { held.delete(code); await page.keyboard.up(code); }
};
const release = async () => { for (const c of [...held]) await key(c, false); };
const dbg = () => page.evaluate(() => window.__aw.debug());
let crashPending = !!process.env.CRASH;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (d) => (a, b) => Math.hypot(a.x - d.x, a.z - d.z) - Math.hypot(b.x - d.x, b.z - d.z);

/** Waypoints from the auto to a point: the road route moved into the driving lane, then a stop 3 m short of the point. */
async function plan(tx, tz) {
  const route = await page.evaluate(([x, z]) => window.__aw.routeTo(x, z), [tx, tz]);
  const end = route[route.length - 1];
  // final stop: 3 m from the target towards the road
  const dl = Math.hypot(end.x - tx, end.z - tz) || 1;
  const k = Math.min(3, dl) / dl;
  const final = { x: tx + (end.x - tx) * k, z: tz + (end.z - tz) * k };
  const pts = [];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.5) continue;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    pts.push({ x: b.x + dz * 1.8, z: b.z - dx * 1.8 });
  }
  pts.push(final);
  return { tx, tz, pts, routeLength: route.length };
}

/** Brakes to a standstill and stays there until `until` is true or `ms` have passed. Returns the last reading. */
async function standStill(ms, until) {
  await release();
  const t0 = Date.now();
  let d = await dbg();
  while (Date.now() - t0 < ms && !until(d)) {
    // S is brake first and reverse after, so it is let go as soon as the auto is nearly stopped
    await key('KeyS', d.speedKmh > 3);
    await page.waitForTimeout(50);
    d = await dbg();
  }
  await key('KeyS', false);
  return d;
}

// Bhukkad Bhai: food stalls the client still offers (it shows none once he is full), and the ones already tried.
let stalls = null;
const triedStalls = new Set();
const stallKey = (s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`;
const loadStalls = () => page.evaluate(() => window.__aw.mapData().stalls.map((s) => ({ x: s.x, z: s.z, kind: s.kind ?? '?' })));

/**
 * Drives to wherever `target(d)` points. When the target moves (Confused Chacha), a new route is
 * planned from where the auto is. Ends when `done(d)` is true.
 */
async function driveTo(target, label, done) {
  let p = null, i = 0, stuck = 0, t0 = Date.now(), lastShot = 0;
  while (Date.now() - t0 < 150000) {
    const d = await dbg();
    if (crashPending && d.mission && d.speedKmh > 27) {
      // a real crash at speed: swerve off the road and see what the passenger thinks of it
      crashPending = false;
      const m0 = d.mission; let top = d.speedKmh, hit = null;
      await key('KeyA', false); await key('KeyS', false); await key('KeyW', true); await key('KeyD', true);
      for (let t = 0; t < 80; t++) { const c = await dbg(); top = Math.max(top, c.speedKmh); if (c.speedKmh < top - 15) { hit = c; break; } await page.waitForTimeout(40); }
      await key('KeyW', false); await key('KeyD', false);
      await page.waitForTimeout(700);
      const c = await dbg();
      console.log(`crash: ${top.toFixed(0)} km/h → ${hit ? hit.speedKmh.toFixed(0) : '?'} km/h | satisfaction ${m0.satisfaction} → ${c.mission?.satisfaction} | meter ${m0.meter} → ${c.mission?.meter} | bubble: ${await page.locator('.bubble').textContent().catch(() => '(none)')} | toasts: ${(await page.locator('.toast-title').allTextContents()).join(', ')}`);
      await page.screenshot({ path: `${out}${tag}-crash.png` });
      stuck = 100; continue;
    }
    if (await done(d)) { await release(); return d; }

    const t = target(d);
    if (!p || Math.hypot(t.x - p.tx, t.z - p.tz) > 0.5) {
      if (p) console.log(`${label}: destination moved to (${t.x.toFixed(0)}, ${t.z.toFixed(0)}) "${d.mission?.destLabel ?? ''}", fare ₹${d.mission?.fare ?? '?'}; planning again`);
      p = await plan(t.x, t.z);
      i = 0; stuck = 0; t0 = Date.now(); // a new destination gets a fresh time allowance
      console.log(`${label}: route ${p.routeLength} pts, target (${t.x.toFixed(0)}, ${t.z.toFixed(0)})`);
    }

    // A hungry passenger: stop once at each food stall the route passes, as a player would.
    if (d.mission?.personality === 'bhukkad') {
      stalls ??= await loadStalls();
      const st = stalls.find((s) => !triedStalls.has(stallKey(s)) && Math.hypot(s.x - d.x, s.z - d.z) < 9);
      if (st) {
        triedStalls.add(stallKey(st));
        const before = d.mission;
        const began = Date.now();
        const after = await standStill(4500, (c) => !c.mission || c.mission.count > before.count);
        console.log(`snack stop at a ${st.kind} stall (${st.x.toFixed(0)}, ${st.z.toFixed(0)}), ${Math.hypot(st.x - after.x, st.z - after.z).toFixed(1)} m away: snacks ${before.count} → ${after.mission?.count ?? '-'}, hunger ${before.meter} → ${after.mission?.meter ?? '-'}`);
        await page.screenshot({ path: `${out}${tag}-snack-${triedStalls.size}.png` });
        stalls = await loadStalls();
        t0 += Date.now() - began; // time spent eating does not count against the drive
        stuck = 0; continue;
      }
    }

    const last = i === p.pts.length - 1;
    const pt = p.pts[i];
    const dist = Math.hypot(pt.x - d.x, pt.z - d.z);
    if (!last && dist < 6) { i++; continue; }
    const err = wrap(Math.atan2(pt.x - d.x, pt.z - d.z) - d.yaw);
    const v = d.speedKmh;
    let want = Math.abs(err) > 0.5 ? 10 : Math.abs(err) > 0.2 ? 18 : 30;
    if (last) want = Math.min(want, Math.max(0, dist * 1.6));
    if (last && dist < 2.2) want = 0;
    if (stuck > 60) { // back out for a moment
      await key('KeyW', false); await key('KeyS', true);
      await key('KeyA', err < 0); await key('KeyD', err > 0);
      await page.waitForTimeout(1600);
      await key('KeyS', false); await key('KeyA', false); await key('KeyD', false);
      stuck = 0; continue;
    }
    await key('KeyA', err > 0.06);
    await key('KeyD', err < -0.06);
    await key('KeyW', v < want - 1);
    await key('KeyS', v > want + 4 && v > 2);
    stuck = want > 3 && Math.abs(v) < 1 ? stuck + 1 : 0;
    if (Date.now() - lastShot > 12000 && d.mission) { lastShot = Date.now(); await page.screenshot({ path: `${out}${tag}-mid-${Math.round((Date.now() - t0) / 1000)}.png` }); }
    await page.waitForTimeout(50);
  }
  await release();
  throw new Error(label + ' timed out');
}

/** The waiting passenger to go for: the nearest of the wanted kind, or simply the nearest. */
async function choosePassenger() {
  const t0 = Date.now();
  let told = false;
  for (;;) {
    const d = await dbg();
    const pool = wanted ? d.waiting.filter((w) => w.personality === wanted) : d.waiting;
    if (pool.length) return pool.slice().sort(near(d))[0];
    const waited = Date.now() - t0;
    if (wanted && !told) { told = true; console.log(`no "${wanted}" is waiting right now (${d.waiting.map((w) => w.personality).join(', ') || 'nobody'}); waiting up to 60 s for one`); }
    if (d.waiting.length && (!wanted || waited > 60000)) {
      if (wanted) console.log(`still no "${wanted}"; taking the nearest passenger instead`);
      return d.waiting.slice().sort(near(d))[0];
    }
    if (waited > 90000) throw new Error('no passenger is waiting anywhere');
    await page.waitForTimeout(1000);
  }
}

let result = 'FAIL';
try {
  let picked = null;
  for (let tries = 0; tries < 4 && !picked?.mission; tries++) {
    const t = await choosePassenger();
    console.log(tries ? 'next passenger' : 'chosen passenger', JSON.stringify(t));
    picked = await driveTo(() => t, 'to pickup', async (d) => !!d.mission || !d.waiting.some((q) => Math.abs(q.x - t.x) < 0.1 && Math.abs(q.z - t.z) < 0.1));
    if (!picked.mission) console.log('that passenger left; choosing another');
  }
  if (!picked?.mission) throw new Error('could not pick anyone up');
  const personality = picked.mission.personality;
  console.log('PICKED UP', personality, JSON.stringify(picked.mission));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}${tag}-pickup.png` });
  console.log('passenger card:', (await page.locator('.hud-tl .card').first().innerText().catch(() => '(none)')).replace(/\n+/g, ' | '));
  console.log('audio context:', await page.evaluate(() => window.__aw.audio.ctx?.state));
  // The destination is read from the mission on every step: Confused Chacha moves it mid-ride.
  let lastMission = picked.mission;
  const dropped = await driveTo(
    (d) => { if (d.mission) lastMission = d.mission; return { x: lastMission.destX, z: lastMission.destZ }; },
    'to drop',
    async (d) => !d.mission && d.rides > 0,
  );
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}${tag}-drop.png` });
  console.log('DROPPED', personality, 'coins', dropped.coins, 'rides', dropped.rides, 'fps', dropped.fps, 'scale', dropped.renderScale);
  console.log('last mission state:', JSON.stringify(lastMission));
  console.log('toast:', (await page.locator('.toast').allTextContents()).join(' | '));
  console.log('purse:', await page.locator('.purse').textContent());

  const toasts = await page.evaluate(() => window.__toasts);
  const show = (t) => [t.title, ...t.lines].join(' / ');
  const reroutes = toasts.filter((t) => t.title.startsWith(REROUTE_TITLE));
  const snacks = toasts.filter((t) => t.lines.some((l) => l.startsWith(SNACK_LINE)));
  console.log(`language: ${lang}\nall toasts:\n  ${toasts.map(show).join('\n  ')}`);
  console.log(`subtitles:\n  ${(await page.evaluate(() => window.__said)).join('\n  ')}`);
  const memePack = (await dbg()).audio?.memes?.clips ?? 0;
  if (memePack) console.log(`reaction clips heard (pack of ${memePack}; each moment has a chance, not a promise):\n  ${(await page.evaluate(() => window.__memes)).join('\n  ') || '(none)'}`);
  console.log(`reroute toasts: ${reroutes.length}${reroutes.length ? '\n  ' + reroutes.map(show).join('\n  ') : ''}`);
  console.log(`snack toasts: ${snacks.length}${snacks.length ? '\n  ' + snacks.map(show).join('\n  ') : ''}`);
  if (personality === 'chacha' && lastMission.count !== reroutes.length) console.log(`NOTE: Chacha changed the destination ${lastMission.count} time(s) but ${reroutes.length} toast(s) were seen`);
  if (personality === 'bhukkad' && lastMission.count !== snacks.length) console.log(`NOTE: Bhukkad Bhai had ${lastMission.count} snack(s) but ${snacks.length} toast(s) were seen`);

  // A passenger speaks at pickup at the latest, so by now at least one line must have been voiced.
  const audio = (await dbg()).audio;
  console.log('audio: spoken', audio?.spoken, '| last', JSON.stringify(audio?.lastSpoken), '| bus', JSON.stringify(audio?.bus), '| ambience', `${audio?.ambienceActive}/${audio?.ambienceSources}`);
  if (audio?.spoken > 0) result = 'PASS';
  else console.log('FAIL: no passenger line was voiced (debug().audio.spoken is not above 0)');
} catch (e) {
  console.log('ERROR', e.message);
  await release().catch(() => undefined);
  await page.screenshot({ path: `${out}${tag}-error.png` });
  console.log(JSON.stringify(await dbg()));
}
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
console.log('pause:', await page.locator('.fine').textContent().catch(() => '(none)'));
console.log('console problems:', logs.length ? '\n' + logs.join('\n') : 'none');
console.log('RESULT', result);
await browser.close();
process.exit(result === 'PASS' && !logs.some((l) => l.startsWith('[pageerror]')) ? 0 : 1);
