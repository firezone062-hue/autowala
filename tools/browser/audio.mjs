/**
 * Proves that every synthesised sound puts signal on the right mix bus, that the passenger
 * voices and the placed bazaar sounds behave as the engine says, and that nothing throws or
 * leaks. It cannot judge how anything sounds: that still needs a person with headphones.
 *
 *   npm run build && npm start        (in another terminal)
 *   node tools/browser/audio.mjs      → drives the running game's own engine (window.__aw.audio)
 *
 *   AUDIO_MODULE=1 BASE=http://localhost:5191/ node tools/browser/audio.mjs
 *                                     → loads only the engine module from a Vite dev server
 *   AUDIO_FULL=1                      → also voices every passenger at every moment (about 2 minutes more)
 */
import { BASE, assertServerUp, launch } from './launch.mjs';

const MODULE = !!process.env.AUDIO_MODULE;
const FULL = !!process.env.AUDIO_FULL;

if (MODULE) {
  const ok = await fetch(BASE).then((r) => r.ok, () => false);
  if (!ok) {
    console.error(`Nothing answers at ${BASE}. Start Vite first: npm run dev -w @autowala/client -- --port 5191 --strictPort`);
    process.exit(2);
  }
} else {
  await assertServerUp();
}

// The city is the same on both sides (fixed seed), so the stall positions can be read here.
const { getCity, PERSONALITIES } = await import('../../packages/shared/src/index.ts');
const city = getCity();
const tower = city.buildings.find((b) => b.landmark === 'ghanta-ghar');
const stallOf = (kind) => city.stalls.find((s) => s.kind === kind);
const expectedSources = city.stalls.length + city.trees.length + (tower ? 1 : 0);

const browser = await launch();
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); if (!ok) fails++; };
const problems = [];
const f3 = (v) => v.toFixed(3);

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  // With no game server behind the dev server, the landing page's own requests fail. That is not an audio problem.
  if (MODULE && /Failed to load resource|ERR_CONNECTION|WebSocket|fetch/i.test(m.text())) return;
  problems.push(`[error] ${m.text()}`);
});

// A dev server reloads the page whenever any source file is saved, which would wipe the engine
// in the middle of a measurement. Its live-reload socket is answered here and never speaks.
if (MODULE) await page.routeWebSocket(() => true, () => {});
await page.goto(BASE, { waitUntil: 'load' });
if (MODULE) {
  const how = await page.evaluate(async (cityCopy) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts');
    const a = new AudioEngine();
    a.start();
    window.__audio = a;
    // the game would hand over its own city; here it comes from the shared package through Vite
    try {
      const shared = await import('/@fs' + cityCopy.sharedPath);
      window.__city = shared.getCity();
      return 'city imported in the page';
    } catch (e) {
      window.__city = cityCopy.city;
      return 'city passed in from Node (' + e.message + ')';
    }
  }, { city, sharedPath: new URL('../../packages/shared/src/index.ts', import.meta.url).pathname });
  console.log(`module mode: ${how}`);
} else {
  await page.fill('#driver-name', 'Kaan');
  await page.click('button[type=submit]');
  await page.waitForSelector('.hud', { timeout: 40000 });
  await page.waitForTimeout(1200);
  await page.evaluate((c) => { window.__audio = window.__aw.audio; window.__city = window.__aw.city ?? c; }, city);
}

// ---------- helpers that live in the page ----------
await page.evaluate((isModule) => {
  const a = window.__audio;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const proto = Object.getPrototypeOf(a);
  const t = (window.__t = { a, sleep, drive: { speed: 0, braking: false } });
  // The test decides where the listener is. In the game the frame loop sets it every frame,
  // so its calls are turned into no-ops until the test is over.
  a.setListener = () => {};
  // The clock tower rings by itself every 40 to 60 s. A stroke in the middle of a measurement would be
  // counted as whatever was being measured, so until the end the bell rings only when the test asks.
  a.setAutoBell(false);
  // In the game, traffic queues behind the test's parked auto and honks at it. Those horns are real
  // sound sources and would be counted with whatever is being counted, so the game's own calls are
  // dropped until the end; the test honks through t.remoteHorn.
  if (!isModule) a.remoteHorn = () => {};
  t.remoteHorn = (...args) => proto.remoteHorn.apply(a, args);
  t.listen = (x, y, z) => proto.setListener.call(a, x, y, z, 0, 0, -1);
  t.release = () => {
    delete a.setListener;
    delete a.remoteHorn;
    a.setAutoBell(true);
    clearInterval(t.timer);
    for (const bus of Object.keys(t.savedBus ?? {})) a.setBusVolume(bus, t.savedBus[bus]);
  };
  // Nothing calls update() in module mode, and the ambience only chooses its sources from there.
  if (isModule) t.timer = setInterval(() => a.update(t.drive.speed, 15, 0, 0, 0, 0.033, t.drive.braking), 33);
  /**
   * Samples a bus level about every 16 ms; optionally watches a second bus for leaks.
   * In module mode it also reads the bus's spectrum and returns its centre of gravity in Hz
   * (how bright the sound is), averaged over the moments when the bus is sounding.
   */
  t.watch = async (bus, ms, other) => {
    const samples = [];
    let otherMax = 0;
    const tap = isModule ? a.taps[bus] : null;
    const bins = tap ? new Float32Array(tap.frequencyBinCount) : null;
    let centroidSum = 0;
    let centroidCount = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      const v = a.level(bus);
      samples.push(v);
      if (other) otherMax = Math.max(otherMax, a.level(other));
      if (tap && v > 0.03) {
        tap.getFloatFrequencyData(bins);
        let power = 0;
        let weighted = 0;
        for (let i = 1; i < bins.length; i++) {
          const p = 10 ** (bins[i] / 10);
          power += p;
          weighted += p * i;
        }
        if (power > 0) { centroidSum += (weighted / power) * (tap.context.sampleRate / tap.fftSize); centroidCount++; }
      }
      await sleep(16);
    }
    return { samples, dt: (performance.now() - t0) / samples.length / 1000, otherMax, centroid: centroidCount ? centroidSum / centroidCount : 0 };
  };
  /** Waits until a bus has been quiet for a moment. */
  t.quiet = async (bus, below, timeout) => {
    const t0 = performance.now();
    let calm = 0;
    while (performance.now() - t0 < timeout) {
      calm = a.level(bus) < below ? calm + 1 : 0;
      if (calm >= 4) return true;
      await sleep(16);
    }
    return false;
  };
  t.until = async (fn, timeout) => {
    const t0 = performance.now();
    while (performance.now() - t0 < timeout) {
      if (fn()) return true;
      await sleep(50);
    }
    return false;
  };
}, MODULE);

const stats = () => page.evaluate(() => window.__t.a.stats());
const watch = (bus, ms, other) => page.evaluate(([b, m, o]) => window.__t.watch(b, m, o), [bus, ms, other]);
const max = (xs) => xs.reduce((m, v) => Math.max(m, v), 0);
const mean = (xs) => xs.reduce((s, v) => s + v, 0) / Math.max(1, xs.length);
/** Seconds between the first and the last sample above a threshold. */
const span = (w, threshold) => {
  const first = w.samples.findIndex((v) => v > threshold);
  if (first < 0) return 0;
  return (w.samples.findLastIndex((v) => v > threshold) - first + 1) * w.dt;
};
const listen = (x, y, z) => page.evaluate(([px, py, pz]) => window.__t.listen(px, py, pz), [x, y, z]);

// ---------- context ----------
{
  const s = await stats();
  check('audio context is running', s.context === 'running', s.context);
  if (MODULE) check('all four buses start at full volume', Object.values(s.bus).every((v) => v === 1), JSON.stringify(s.bus));
  else {
    // The game applies the player's saved mix. Levels are measured at full volume and the mix is put back at the end.
    console.log(`      the game set the buses to ${JSON.stringify(s.bus)}`);
    await page.evaluate(async (saved) => {
      const t = window.__t;
      t.savedBus = saved;
      for (const bus of Object.keys(saved)) t.a.setBusVolume(bus, 1);
      await t.sleep(300);
    }, s.bus);
  }
}

// ---------- ambience ----------
if (MODULE) {
  // Far from everything and before the city is known: only the street murmur.
  await listen(9000, 1.5, 9000);
  const before = await stats();
  check('before initAmbience: no sources, nothing throws', before.ambienceSources === 0 && before.ambienceActive === 0);
  await page.evaluate(() => window.__t.a.initAmbience(window.__city));
} else {
  await listen(9000, 1.5, 9000);
}
{
  const s = await stats();
  check('ambience knows every stall, tree and the clock tower', s.ambienceSources === expectedSources, `${s.ambienceSources} of ${expectedSources}`);
}
const cap = (await stats()).ambienceCap;
const silentWorld = () => page.evaluate(() => window.__t.until(() => window.__t.a.stats().ambienceActive === 0, 10000));

// murmur only: the listener is kilometres away, and the tower is not ringing
let murmur = 0;
for (let tries = 0; tries < 3; tries++) {
  await silentWorld();
  const w = await watch('ambience', 1000);
  murmur = mean(w.samples);
  if ((await stats()).ambienceActive === 0) break;
}
check('street murmur is always there', murmur > 0.001, `mean peak ${f3(murmur)}`);

for (const [kind, label] of [['chai', 'kettle'], ['samosa', 'frying']]) {
  const stall = stallOf(kind);
  if (!stall) { check(`a ${kind} stall exists in the city`, false); continue; }
  await listen(stall.x + 0.5, 1.3, stall.z);
  await page.waitForTimeout(1300);
  const s = await stats();
  const w = await watch('ambience', 1000);
  check(`next to a ${kind} stall: sources become active`, s.ambienceActive > 0 && s.ambienceActive <= cap, `${s.ambienceActive} active (cap ${cap})`);
  check(`next to a ${kind} stall: the ${label} lifts the ambience bus above the murmur`, mean(w.samples) > murmur * 1.5, `${f3(mean(w.samples))} vs murmur ${f3(murmur)}`);
}

// occasional sounds (bell, chirp, clink) only come from active sources
{
  const tree = city.trees[0];
  await listen(tree.x, 1.5, tree.z);
  // Sounds started at the last stop may still be ringing, so a fixed starting count can be too high to beat.
  // What is looked for instead is the count going up, once the sources here have been picked.
  await page.waitForTimeout(1000);
  const fired = await page.evaluate(() => {
    let prev = Infinity;
    return window.__t.until(() => {
      const n = window.__t.a.stats().liveNodes;
      const up = n > prev;
      prev = n;
      return up;
    }, 18000);
  });
  check('near a tree: an occasional sound (chirp, bell or clink) is scheduled', fired);
}

// the clock tower, heard from 150 m straight above it: no stall is in range up there
if (tower) {
  await listen(tower.x, 150, tower.z);
  const calm = await silentWorld();
  const pre = mean((await watch('ambience', 500)).samples);
  await page.evaluate(() => window.__t.a.towerBell());
  const w = await watch('ambience', 900);
  const s = await stats();
  check('clock tower: rings alone when nothing else is near', calm && s.ambienceActive === 1, `${s.ambienceActive} active`);
  check('clock tower: the bell carries 125 m', mean(w.samples) > pre * 2, `${f3(mean(w.samples))} vs ${f3(pre)} before`);
}

// drive across the whole city, and jump about, with the bell ringing: the cap must hold
{
  const h = city.half;
  const result = await page.evaluate(async ([half, limit]) => {
    const { a, sleep, listen } = window.__t;
    let most = 0;
    let heard = 0;
    const look = () => { const n = a.stats().ambienceActive; most = Math.max(most, n); if (n > 0) heard++; };
    a.towerBell();
    for (let i = 0; i <= 80; i++) {
      const p = -half + (2 * half * i) / 80;
      listen(p, 1.5, p * 0.6);
      await sleep(75);
      look();
    }
    for (let i = 0; i < 40; i++) {
      listen((Math.random() * 2 - 1) * half, 1.5, (Math.random() * 2 - 1) * half);
      await sleep(i % 2 ? 60 : 560);
      look();
    }
    return { most, heard, limit };
  }, [h, cap]);
  check('active sources never exceed the cap while crossing the city', result.most <= cap && result.most > 0, `most ${result.most}, cap ${cap}, non-empty samples ${result.heard}/121`);
}
await listen(9000, 1.5, 9000);
await silentWorld();

// ---------- one-shots on the effects bus ----------
const SHOTS = [
  ['bump', 'a.bump(3)'], ['coins', 'a.coins()'], ['pickup', 'a.pickup()'], ['oops', 'a.oops()'], ['shutter', 'a.shutter()'],
  ['countdownBeep', 'a.countdownBeep(false)'], ['countdownBeep (final)', 'a.countdownBeep(true)'], ['convoyBonus', 'a.convoyBonus()'],
  ['meterClick', 'a.meterClick()'], ['stars(1)', 'a.stars(1)'], ['stars(3)', 'a.stars(3)'], ['stars(5)', 'a.stars(5)'], ['snack', 'a.snack()'], ['reroute', 'a.reroute()'],
];
const shotSpans = {};
for (const [name, call] of SHOTS) {
  const r = await page.evaluate(async (code) => {
    const { a, watch, quiet } = window.__t;
    const calmBefore = await quiet('effects', 0.003, 4000);
    new Function('a', code)(a);
    const w = await watch('effects', 450, 'voice');
    const fell = await quiet('effects', 0.003, 4000);
    return { calmBefore, w, fell };
  }, call);
  shotSpans[name] = span(r.w, 0.004);
  const clean = !MODULE || r.w.otherMax < 0.002;
  check(`${name}: sounds on the effects bus, then falls silent`, r.calmBefore && max(r.w.samples) > 0.01 && r.fell && clean, `peak ${f3(max(r.w.samples))}${clean ? '' : ', leaked to voice ' + f3(r.w.otherMax)}`);
}
{
  // stars are 110 ms apart, so five must last clearly longer than one
  const r = await page.evaluate(async () => {
    const { a, watch, quiet } = window.__t;
    const out = [];
    for (const n of [1, 5]) {
      await quiet('effects', 0.003, 4000);
      a.stars(n);
      out.push(await watch('effects', 1600));
    }
    await quiet('effects', 0.003, 4000);
    a.stars(0);
    out.push(await watch('effects', 300));
    return out;
  });
  check('stars: five stars ring longer than one, zero stars are silent', span(r[1], 0.004) > span(r[0], 0.004) + 0.3 && max(r[2].samples) < 0.003, `1★ ${span(r[0], 0.004).toFixed(2)} s, 5★ ${span(r[1], 0.004).toFixed(2)} s`);
}

// ---------- vehicle bus ----------
{
  const r = await page.evaluate(async () => {
    const { a, watch, sleep } = window.__t;
    const before = await watch('vehicle', 300);
    a.horn(true);
    await sleep(80);
    const during = await watch('vehicle', 300, 'effects');
    a.horn(false);
    await sleep(250);
    const pre2 = await watch('vehicle', 200);
    window.__t.remoteHorn(9003, 1.2, 9000, 0);
    const remote = await watch('vehicle', 300);
    return { before, during, pre2, remote };
  });
  check('own horn sounds on the vehicle bus', mean(r.during.samples) > mean(r.before.samples) + 0.03 && (!MODULE || r.during.otherMax < 0.003), `${f3(mean(r.before.samples))} → ${f3(mean(r.during.samples))}`);
  check("another vehicle's horn sounds on the vehicle bus", max(r.remote.samples) > max(r.pre2.samples) + 0.03, `${f3(max(r.pre2.samples))} → ${f3(max(r.remote.samples))}`);
}

// ---------- the recorded start-up (the only sound that is not synthesised) ----------
{
  if (!MODULE) {
    const s = await stats();
    check('pressing start played the start-up recording', ['playing', 'done'].includes(s.ignition.state) && s.ignition.seconds > 9 && s.ignition.seconds < 11, JSON.stringify(s.ignition));
  }
  const r = await page.evaluate(async () => {
    const { a, watch, sleep, until } = window.__t;
    // the one from the game's own start has to be over before it can be played again
    await until(() => ['none', 'done', 'missed', 'failed'].includes(a.stats().ignition.state), 14000);
    const before = await watch('vehicle', 500);
    a.ignition();
    const started = await until(() => a.stats().ignition.state === 'playing', 4000);
    await sleep(400); // the starter is heard a quarter of a second into the recording
    const during = await watch('vehicle', 1500);
    const t0 = performance.now();
    a.handOver();
    // the starter is never cut short (2.4 s), then the recording fades over 1.6 s
    const ended = await until(() => a.stats().ignition.state === 'done', 4000);
    const faded = (performance.now() - t0) / 1000;
    const after = await watch('vehicle', 500);
    return { before, during, after, started, ended, faded, seconds: a.stats().ignition.seconds };
  });
  const median = (xs) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] ?? 0;
  check('start-up recording: about 10 s long, and it sounds on the vehicle bus', r.started && r.seconds > 9 && r.seconds < 11 && mean(r.during.samples) > mean(r.before.samples) + 0.05, `${r.seconds.toFixed(2)} s, ${f3(mean(r.before.samples))} → ${f3(mean(r.during.samples))}`);
  check('start-up recording: handing over to the engine fades it out, after the starter has been heard', r.ended && r.faded > 1.5 && r.faded < 3.2 && median(r.after.samples) < median(r.before.samples) + 0.03, `gone ${r.faded.toFixed(2)} s after hand-over, ${f3(median(r.before.samples))} before, ${f3(median(r.after.samples))} after`);
}
if (MODULE) {
  // The squeak is too soft to pick out of the engine by level, so read its gain directly.
  const r = await page.evaluate(async () => {
    const { a, sleep, drive } = window.__t;
    const gain = () => a.brakeGain.gain.value;
    drive.speed = 10; drive.braking = true; await sleep(500);
    const braking = gain();
    drive.braking = false; await sleep(700);
    const released = gain();
    drive.speed = 1; drive.braking = true; await sleep(500);
    const crawling = gain();
    drive.speed = 0; drive.braking = false;
    return { braking, released, crawling };
  });
  check('brake squeak fades in when braking at speed', r.braking > 0.2, f3(r.braking));
  check('brake squeak fades out when the brake is released, and stays off when nearly still', r.released < 0.02 && r.crawling < 0.02, `released ${f3(r.released)}, crawling ${f3(r.crawling)}`);
}

// ---------- voices ----------
const PEOPLE = ['jaldi', 'neend', 'pinky', 'molbhav', 'chacha', 'bhukkad'];
const MOMENTS = ['greet', 'mid', 'happy', 'upset', 'bump', 'arriveGood', 'arriveBad', 'special'];
const GREET = 'Bhaiya, jaldi chalo! Train chhoot jayegi, meeting paanch minute mein hai!';
const BUMP = 'Arre arre! Sambhal ke!';
const say = (who, text, moment, ms) => page.evaluate(async ([p, line, m, time]) => {
  const { a, watch, quiet } = window.__t;
  await quiet('voice', 0.003, 4000);
  const before = a.stats().spoken;
  a.speak(p, line, m);
  const w = await watch('voice', time, 'effects');
  const s = a.stats();
  return { w, added: s.spoken - before, last: s.lastSpoken, live: s.liveNodes };
}, [who, text, moment, ms]);

const voiceNotes = [];
const brightness = {};
for (const who of PEOPLE) {
  const g = await say(who, GREET, 'greet', 2900);
  const b = await say(who, BUMP, 'bump', 1500);
  const gs = span(g.w, 0.01);
  const bs = span(b.w, 0.01);
  brightness[who] = g.w.centroid;
  voiceNotes.push(`${who}: greet ${g.last?.syllables} syl ${gs.toFixed(2)} s peak ${f3(max(g.w.samples))}${MODULE ? ` brightness ${Math.round(g.w.centroid)} Hz` : ''} · bump ${b.last?.syllables} syl ${bs.toFixed(2)} s peak ${f3(max(b.w.samples))}`);
  check(`${who}: speak() sounds on the voice bus`, max(g.w.samples) > 0.03 && (!MODULE || g.w.otherMax < 0.002), `peak ${f3(max(g.w.samples))}`);
  check(`${who}: counted in stats`, g.added === 1 && g.last?.personality === who && g.last?.moment === 'greet' && g.last?.syllables >= 2, JSON.stringify(g.last));
  check(`${who}: a line is never longer than about 2.5 s`, gs > 0.3 && gs <= 2.6, `${gs.toFixed(2)} s`);
  check(`${who}: a bump yelp is 2–3 syllables and shorter than a greeting`, b.last?.syllables >= 2 && b.last?.syllables <= 3 && bs > 0.05 && bs < gs, `${bs.toFixed(2)} s vs ${gs.toFixed(2)} s`);
}
console.log('  ' + voiceNotes.join('\n  '));
if (MODULE) {
  const b = brightness;
  check('heard spectrum: the two soft low voices (neend, bhukkad) are darker than the other four', ['jaldi', 'pinky', 'molbhav', 'chacha'].every((w) => b[w] > b.neend * 1.5 && b[w] > b.bhukkad * 1.5), PEOPLE.map((w) => `${w} ${Math.round(b[w])}`).join(', '));
}

{
  // Neend Kumar asleep: a snore, not chatter
  const z = await say('neend', 'Zzz... khrrr... zzz...', 'special', 2900);
  check('neend special: a snore is voiced and stays inside 2.5 s', max(z.w.samples) > 0.02 && span(z.w, 0.01) <= 2.6 && z.last?.moment === 'special', `${span(z.w, 0.01).toFixed(2)} s, peak ${f3(max(z.w.samples))}, ${z.last?.syllables} breaths`);
}
{
  // the same line is the same babble every time; another line is not
  const r = await page.evaluate(async () => {
    const { a, sleep } = window.__t;
    const count = (text) => { a.speak('chacha', text, 'mid'); return a.stats().lastSpoken.syllables; };
    const one = count('Beta, yeh wali gali hai ya woh wali?');
    await sleep(60);
    const again = count('Beta, yeh wali gali hai ya woh wali?');
    await sleep(60);
    const other = count('Ruko ruko.');
    return { one, again, other };
  });
  check('the same line always has the same syllables; a different line differs', r.one === r.again && r.other !== r.one, JSON.stringify(r));
}
{
  // a new line cuts the old one off instead of piling on top
  const r = await page.evaluate(async (line) => {
    const { a, sleep, until } = window.__t;
    // a pause inside a line is quiet too, so wait for the sources themselves to finish
    await until(() => a.stats().liveNodes === 0, 6000);
    const idle = a.stats().liveNodes;
    a.speak('molbhav', line, 'greet');
    await sleep(200);
    const one = a.stats().liveNodes - idle;
    for (let i = 0; i < 8; i++) { a.speak(i % 2 ? 'pinky' : 'molbhav', line, 'greet'); await sleep(120); }
    await sleep(200);
    const afterMany = a.stats().liveNodes - idle;
    return { idle, one, afterMany };
  }, GREET);
  check('a new line cuts the previous one: no pile-up of voices', r.one > 0 && r.afterMany <= r.one + 2, `one line holds ${r.one} sources, after nine in a row ${r.afterMany}`);
}
if (MODULE) {
  // What each line is going to sound like is planned by a pure function, so the script of every
  // real dialogue line can be checked: length, mood and who is talking.
  const rows = await page.evaluate(async (people) => {
    const { planLine } = await import('/src/audio/voice.ts');
    const semis = (a, b) => 12 * Math.log2(b / a);
    const avg = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
    const rows = [];
    for (const who of Object.keys(people)) for (const [moment, lines] of Object.entries(people[who].lines)) for (const line of lines) {
      const plan = planLine(who, line, moment);
      const third = Math.max(1, Math.floor(plan.length / 3));
      const last = plan[plan.length - 1];
      rows.push({
        who, moment, line, n: plan.length, end: last.t + last.on,
        rise: semis(plan[0].f0, last.f0),
        trend: semis(avg(plan.slice(0, third).map((s) => s.f0)), avg(plan.slice(-third).map((s) => s.f0))),
        spread: semis(Math.min(...plan.map((s) => s.f0)), Math.max(...plan.map((s) => s.f0))),
        pitch: avg(plan.map((s) => s.f0)), rate: plan.length / (last.t + last.on),
        snores: plan.some((s) => s.flutter > 0),
        same: JSON.stringify(plan) === JSON.stringify(planLine(who, line, moment)),
        key: JSON.stringify(plan),
      });
    }
    return rows;
  }, PERSONALITIES);
  const avg = (xs) => xs.reduce((s, v) => s + v, 0) / Math.max(1, xs.length);
  const of = (who, moment) => rows.filter((r) => r.who === who && (!moment || r.moment === moment));
  const awake = PEOPLE.filter((w) => w !== 'neend');
  const longest = rows.reduce((m, r) => (r.end > m.end ? r : m));
  check(`all ${rows.length} dialogue lines: 2–14 syllables and at most 2.5 s`, rows.every((r) => r.n >= 2 && r.n <= 14 && r.end <= 2.5), `longest ${longest.end.toFixed(2)} s (${longest.who} ${longest.moment})`);
  check('every line is planned the same way each time, and no two lines of a passenger alike', rows.every((r) => r.same) && PEOPLE.every((w) => new Set(of(w).map((r) => r.key)).size === of(w).length), `repeatable ${rows.filter((r) => r.same).length}/${rows.length}; distinct ${PEOPLE.map((w) => `${w} ${new Set(of(w).map((r) => r.key)).size}/${of(w).length}`).join(', ')}`);
  check('bump: 2–3 syllables, rising, for every passenger', rows.filter((r) => r.moment === 'bump').every((r) => r.n <= 3 && r.rise > 0), rows.filter((r) => r.moment === 'bump').map((r) => r.rise.toFixed(1)).join(' '));
  check('happy and arriveGood lines rise', awake.every((w) => avg(of(w, 'happy').map((r) => r.trend)) > 0) && PEOPLE.every((w) => avg(of(w, 'arriveGood').map((r) => r.trend)) > 0), PEOPLE.map((w) => `${w} +${avg(of(w, 'arriveGood').map((r) => r.trend)).toFixed(1)}`).join(', ') + ' semitones');
  check('upset and arriveBad lines fall', PEOPLE.every((w) => avg(of(w, 'upset').map((r) => r.trend)) < 0 && avg(of(w, 'arriveBad').map((r) => r.trend)) < 0), PEOPLE.map((w) => `${w} ${avg(of(w, 'upset').map((r) => r.trend)).toFixed(1)}`).join(', ') + ' semitones');
  check('arriveBad is slower than a greeting', PEOPLE.every((w) => avg(of(w, 'arriveBad').map((r) => r.rate)) < avg(of(w, 'greet').map((r) => r.rate))));
  check('special is the most animated delivery (widest pitch) for everyone awake', awake.every((w) => avg(of(w, 'special').map((r) => r.spread)) > avg(of(w, 'mid').map((r) => r.spread))), awake.map((w) => `${w} ${avg(of(w, 'special').map((r) => r.spread)).toFixed(1)} vs ${avg(of(w, 'mid').map((r) => r.spread)).toFixed(1)}`).join(', '));
  check('neend snores in mid, happy and special, and talks otherwise', of('neend').every((r) => r.snores === ['mid', 'happy', 'special'].includes(r.moment)) && rows.every((r) => r.who === 'neend' || !r.snores));
  const pitch = Object.fromEntries(PEOPLE.map((w) => [w, avg(of(w, 'greet').map((r) => r.pitch))]));
  const rate = Object.fromEntries(PEOPLE.map((w) => [w, avg(of(w, 'greet').map((r) => r.rate))]));
  check('six different voices: pitch runs pinky > jaldi > molbhav > chacha > bhukkad > neend', pitch.pinky > pitch.jaldi && pitch.jaldi > pitch.molbhav && pitch.molbhav > pitch.chacha && pitch.chacha > pitch.bhukkad && pitch.bhukkad > pitch.neend, PEOPLE.map((w) => `${w} ${Math.round(pitch[w])} Hz`).join(', '));
  check('jaldi talks fastest and neend slowest', PEOPLE.every((w) => w === 'jaldi' || rate.jaldi > rate[w]) && PEOPLE.every((w) => w === 'neend' || rate.neend < rate[w]), PEOPLE.map((w) => `${w} ${rate[w].toFixed(1)}/s`).join(', '));
}
if (FULL) {
  for (const who of PEOPLE) for (const moment of MOMENTS) {
    const r = await say(who, GREET, moment, 2800);
    const s = span(r.w, 0.01);
    check(`${who} / ${moment}: voiced, inside 2.5 s`, max(r.w.samples) > 0.02 && s <= 2.6, `${r.last?.syllables} syl, ${s.toFixed(2)} s, peak ${f3(max(r.w.samples))}`);
  }
}

// ---------- bus volumes ----------
{
  const r = await page.evaluate(async (line) => {
    const { a, watch, sleep, until } = window.__t;
    // Turn the voices down while nobody is talking and the bus has gone idle: a browser may put
    // off a fade on an idle node until sound arrives, and then the next line would leak through.
    await until(() => a.stats().liveNodes === 0, 6000);
    await sleep(500);
    a.setBusVolume('voice', 0);
    await sleep(300);
    const off = a.stats().bus.voice;
    a.speak('jaldi', line, 'greet');
    const silent = await watch('voice', 1200);
    a.setBusVolume('voice', 1);
    await sleep(2000);
    a.speak('jaldi', line, 'greet');
    const back = await watch('voice', 1200);
    a.setBusVolume('effects', 7);
    a.setBusVolume('ambience', -3);
    const clamped = { ...a.stats().bus };
    a.setBusVolume('effects', 1);
    a.setBusVolume('ambience', 1);
    return { off, silent, back, clamped, on: a.stats().bus.voice };
  }, GREET);
  check("setBusVolume('voice', 0) silences speak()", r.off === 0 && max(r.silent.samples) < 0.002, `peak ${max(r.silent.samples).toFixed(4)}`);
  check('restoring the voice bus brings speak() back', r.on === 1 && max(r.back.samples) > 0.03, `peak ${f3(max(r.back.samples))}`);
  check('bus volumes are clamped to 0..1', r.clamped.effects === 1 && r.clamped.ambience === 0, JSON.stringify(r.clamped));
}

// ---------- a second engine: everything before start(), then after dispose() ----------
{
  const r = await page.evaluate(async (line) => {
    const { a, sleep } = window.__t;
    const everything = (e) => {
      e.setVolume(0.5); e.setBusVolume('voice', 0.25); e.speak('pinky', line, 'happy'); e.meterClick(); e.stars(5); e.snack(); e.reroute();
      e.bump(2); e.coins(); e.pickup(); e.oops(); e.shutter(); e.countdownBeep(true); e.convoyBonus(); e.horn(true); e.horn(false);
      e.remoteHorn(1, 1, 1, 2); e.towerBell(); e.setListener(0, 2, 0, 0, 0, -1); e.update(5, 15, 1, 0.5, 0.2, 0.016, true);
      e.level('master'); e.level('voice'); return e.stats();
    };
    const out = {};
    try {
      const b = new a.constructor();
      out.before = everything(b);
      b.initAmbience(window.__city);
      b.start();
      await sleep(300);
      out.started = b.stats();
      everything(b);
      await sleep(700);
      out.running = b.stats();
      b.dispose();
      out.after = everything(b);
    } catch (e) {
      out.error = String(e && e.stack || e);
    }
    return out;
  }, GREET);
  check('nothing throws before start() or after dispose()', !r.error, r.error ?? '');
  check('before start(): silent, but the bus volume is remembered', r.before?.context === 'none' && r.before?.spoken === 0 && r.before?.bus.voice === 0.25);
  check('after start(): remembered bus volume applied and ambience set up from the earlier initAmbience', r.started?.context === 'running' && r.started?.bus.voice === 0.25 && r.started?.ambienceSources === expectedSources, JSON.stringify({ context: r.started?.context, voice: r.started?.bus.voice, sources: r.started?.ambienceSources }));
  check('the second engine picks nearby sources too', r.running?.ambienceActive > 0 && r.running?.ambienceActive <= cap, `${r.running?.ambienceActive} active`);
  check('after dispose(): context gone, calls are harmless', r.after?.context === 'none' && r.after?.ambienceActive === 0);
}

// ---------- hammering ----------
{
  const r = await page.evaluate(async ([people, moments, line]) => {
    const { a, sleep, until } = window.__t;
    const out = { rounds: [] };
    try {
      await sleep(500);
      out.idle = a.stats().liveNodes;
      for (let round = 0; round < 2; round++) {
        for (let i = 0; i < 50; i++) {
          a.bump(i % 6); a.coins(); a.convoyBonus(); a.shutter(); a.countdownBeep(i % 2 === 0); a.pickup(); a.oops();
          a.meterClick(); a.stars(i % 6); a.snack(); a.reroute(); a.horn(i % 2 === 0); window.__t.remoteHorn(9000 + i, 1.2, 9000, i);
          a.speak(people[i % 6], line + i, moments[i % 8]); a.towerBell(); a.setBusVolume('effects', 1);
          a.update(i % 14, 15, 1, 0.5, 0.1, 0.016, i % 3 === 0); a.stats(); a.level('master');
        }
        a.horn(false);
        const peak = a.stats().liveNodes;
        // the tower's bell rings for about seven seconds; everything else is over much sooner
        await until(() => a.stats().liveNodes <= out.idle + 2, 14000);
        out.rounds.push({ peak, settled: a.stats().liveNodes });
      }
    } catch (e) {
      out.error = String(e && e.stack || e);
    }
    return out;
  }, [PEOPLE, MOMENTS, GREET]);
  check('50 calls of everything, twice: nothing throws', !r.error, r.error ?? '');
  const [one, two] = r.rounds;
  check('live sound sources fall back after each round (no leak)', !!two && one.settled <= r.idle + 2 && two.settled <= r.idle + 2, `idle ${r.idle}; round 1 peak ${one?.peak} → ${one?.settled}; round 2 peak ${two?.peak} → ${two?.settled}`);
  check('the context is still running afterwards', (await stats()).context === 'running');
}

// left alone again, the tower rings by itself: its next stroke is long overdue by now
{
  const calm = await silentWorld();
  const rang = await page.evaluate(() => {
    window.__t.a.setAutoBell(true);
    return window.__t.until(() => window.__t.a.stats().ambienceActive === 1, 3000);
  });
  check('clock tower: rings by itself when left alone', calm && rang);
  await page.evaluate(() => window.__t.a.setAutoBell(false));
}

await page.evaluate(() => window.__t.release());
await page.waitForTimeout(300);

console.log('\nNot checked here: what any of it sounds like. Levels and timing only.');
console.log('page problems:', problems.length ? '\n' + problems.join('\n') : 'none');
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nALL AUDIO CHECKS PASSED');
await browser.close();
process.exit(fails || problems.length ? 1 : 0);
