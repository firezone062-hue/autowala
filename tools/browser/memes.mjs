/**
 * Checks the optional pack of reaction clips (apps/client/src/audio/memes.ts) in the real game.
 *
 * With a pack in the build: every clip decodes in the browser and comes out at a sane level, a
 * clip puts sound on its own volume group, only one plays at a time with a quiet gap after it,
 * the passenger voices make room, the pause menu has the fifth slider, and a real game event
 * (asking for a reset) sets a clip off.
 * Without a pack: the game runs as before, and there is no fifth slider.
 *
 * It cannot judge what a clip says or whether its cut starts and ends in a good place: that
 * needs a person with headphones.
 *
 *   npm run build && npm start        (in another terminal)
 *   node tools/browser/memes.mjs
 */
import { BASE, assertServerUp, launch } from './launch.mjs';

await assertServerUp();
const browser = await launch();
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); if (!ok) fails++; };
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`[error] ${m.text()}`); });

await page.goto(BASE, { waitUntil: 'load' });
await page.fill('#driver-name', 'Meme Tester');
await page.click('button[type=submit]');
await page.waitForSelector('.hud', { timeout: 40000 });
await page.waitForTimeout(1500);

await page.evaluate(() => {
  const a = window.__aw.audio;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__m = {
    a,
    sleep,
    until: async (fn, ms) => { const end = performance.now() + ms; while (performance.now() < end) { if (fn()) return true; await sleep(30); } return !!fn(); },
    /** Highest level seen on a volume group over `ms`. */
    peak: async (bus, ms) => { let top = 0; const end = performance.now() + ms; while (performance.now() < end) { top = Math.max(top, a.level(bus)); await sleep(16); } return top; },
  };
});
const memes = () => page.evaluate(() => window.__m.a.stats().memes);

const manifest = await fetch(new URL('memes/manifest.json', BASE)).then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : null), () => null);
const packed = manifest?.clips?.length ?? 0;
console.log(packed ? `pack: ${packed} clips in the build` : 'pack: none in the build');
check('the game found as many clips as the build holds', (await memes()).clips === packed, `game ${(await memes()).clips}, build ${packed}`);

await page.keyboard.press('Escape');
await page.waitForSelector('.sheet');
const sliders = await page.locator('.bus-name').allTextContents();

if (!packed) {
  check('no pack: the pause menu has four volume sliders and none for memes', sliders.length === 4 && (await page.locator('.bus[data-bus=meme]').count()) === 0, sliders.join(', '));
  const r = await page.evaluate(() => ({ id: window.__m.a.meme('crash', 'en', 0, true), stats: window.__m.a.stats().memes }));
  check('no pack: asking for a clip does nothing', r.id === null && r.stats.played === 0);
} else {
  check('the pause menu has a fifth volume slider, for the clips', sliders.length === 5 && (await page.locator('.bus[data-bus=meme] .bus-name').textContent()) === 'Meme sounds', sliders.join(', '));
  {
    const fit = await page.evaluate(() => { const b = document.querySelector('.sheet-body'); const f = document.querySelector('.sheet-foot .btn-primary').getBoundingClientRect(); return { scroll: b.scrollHeight, client: b.clientHeight, foot: Math.round(f.bottom), h: innerHeight }; });
    check('the pause menu still shows its footer buttons at 1280×720 with five sliders', fit.foot <= fit.h, JSON.stringify(fit));
    await page.locator('.bus[data-bus=meme] input').fill('0.5');
    const level = await page.evaluate(() => window.__m.a.stats().bus.meme);
    check('the meme slider reaches the engine and is saved', Math.abs(level - 0.5) < 0.011 && (await page.evaluate(() => localStorage.getItem('aw.vol.meme'))) === '0.5', `engine ${level}`);
    await page.locator('.bus[data-bus=meme] input').fill('0.8');
  }
  await page.click('[data-action=resume]');

  // ---- every file: decodes, is as long as the manifest says, and lands near the target loudness ----
  {
    const rows = await page.evaluate(async (clips) => {
      // the game's own audio context: the decoder the clips will really go through
      const ctx = window.__m.a.ctx;
      const slow = (ms) => new Promise((_, no) => setTimeout(() => no(new Error(`not decoded after ${ms} ms`)), ms));
      const out = [];
      for (const c of clips) {
        try {
          const buf = await Promise.race([ctx.decodeAudioData(await (await fetch(`memes/${c.file}`)).arrayBuffer()), slow(8000)]);
          const from = Math.floor(c.skip * buf.sampleRate);
          const to = Math.min(buf.length, from + Math.floor(c.seconds * buf.sampleRate));
          let sum = 0;
          let peak = 0;
          const chans = Array.from({ length: buf.numberOfChannels }, (_, ch) => buf.getChannelData(ch));
          for (let i = from; i < to; i++) {
            let v = 0;
            for (const data of chans) {
              v += data[i];
              peak = Math.max(peak, Math.abs(data[i]));
            }
            v /= chans.length;
            sum += v * v;
          }
          out.push({ id: c.id, has: buf.duration, needs: c.skip + c.seconds, rms: Math.sqrt(sum / Math.max(1, to - from)) * c.gain, peak: peak * c.gain });
        } catch (e) {
          out.push({ id: c.id, error: String(e) });
        }
      }
      return out;
    }, manifest.clips);
    const broken = rows.filter((r) => r.error);
    const short = rows.filter((r) => !r.error && r.has < r.needs - 0.06);
    const rms = rows.filter((r) => !r.error).map((r) => r.rms);
    const loud = rows.filter((r) => !r.error && (r.rms < 0.04 || r.rms > 0.3 || r.peak > 1));
    check(`all ${rows.length} clips decode in this browser`, broken.length === 0, broken.map((r) => `${r.id}: ${r.error}`).join('; '));
    check('every file holds at least the seconds the manifest plays', short.length === 0, short.map((r) => `${r.id} has ${r.has.toFixed(2)} s, needs ${r.needs.toFixed(2)} s`).join('; '));
    check('after its gain no clip goes over full scale, and none is far quieter or louder than the rest', loud.length === 0, `highest peak ${Math.max(...rows.filter((r) => !r.error).map((r) => r.peak)).toFixed(2)}, RMS ${Math.min(...rms).toFixed(3)} to ${Math.max(...rms).toFixed(3)}` + (loud.length ? '; outside: ' + loud.map((r) => `${r.id} rms ${r.rms.toFixed(3)} peak ${r.peak.toFixed(2)}`).join(', ') : ''));
  }

  // ---- one clip: sounds on its own group, alone, and the voices make room ----
  const lang = Object.fromEntries(manifest.clips.map((c) => [c.id, c.lang]));
  const secs = Object.fromEntries(manifest.clips.map((c) => [c.id, c.seconds]));
  {
    const r = await page.evaluate(async () => {
      const { a, peak, until, sleep } = window.__m;
      const before = await peak('meme', 300);
      const id = a.meme('crash', 'en', 0, true);
      const started = await until(() => a.stats().memes.playing, 3000);
      const during = await peak('meme', 900);
      const duck = a.voiceDuck.gain.value;
      const second = a.meme('reset', 'en', 0, true);
      const playedWhile = a.stats().memes.played;
      // turned all the way down, the clip is still playing but nothing comes out of its group
      a.setBusVolume('meme', 0);
      await sleep(200);
      const silenced = await peak('meme', 300);
      a.setBusVolume('meme', 0.8);
      const ended = await until(() => !a.stats().memes.playing, 8000);
      const inGap = a.meme('reset', 'en', 0, true);
      await sleep(600);
      const after = await peak('meme', 300);
      return { before, id, started, during, duck, second, playedWhile, silenced, ended, inGap, after, duckAfter: a.voiceDuck.gain.value, last: a.stats().memes.last };
    });
    check('a crash clip plays for an English player, in Hindi', !!r.id && r.started && lang[r.id] === 'hi' && r.last?.event === 'crash', `${r.id} (${secs[r.id]} s)`);
    check('it sounds on the meme group, which was silent before', r.before < 0.002 && r.during > 0.03, `${r.before.toFixed(4)} → ${r.during.toFixed(3)}`);
    check('passenger voices are turned down while it plays and come back after', Math.abs(r.duck - 0.3) < 0.02 && Math.abs(r.duckAfter - 1) < 0.02, `${r.duck.toFixed(2)} during, ${r.duckAfter.toFixed(2)} after`);
    check('a second clip does not start on top of it', r.second === null && r.playedWhile === 1);
    check('the meme slider at zero silences it', r.silenced < 0.002, r.silenced.toFixed(4));
    check('it ends, the group is silent again, and no clip may follow straight away', r.ended && r.after < 0.002 && r.inGap === null, `after ${r.after.toFixed(4)}`);
  }

  // ---- language, and no repeats ----
  {
    const r = await page.evaluate(async () => {
      const { a, until } = window.__m;
      a.memeClearGap();
      const bn = a.meme('crash', 'bn', 0, true);
      await until(() => a.stats().memes.playing, 3000);
      await until(() => !a.stats().memes.playing, 8000);
      const ids = [];
      for (let i = 0; i < 3; i++) {
        a.memeClearGap();
        ids.push(a.meme('crash', 'hi', 0, true));
        await until(() => a.stats().memes.playing, 3000);
        await until(() => !a.stats().memes.playing, 8000);
      }
      return { bn, ids, played: a.stats().memes.played };
    });
    check('a Bangla player gets a Bangla crash clip', lang[r.bn] === 'bn', r.bn);
    check('three crashes in a row: three different clips', new Set(r.ids).size === 3 && r.ids.every((id) => lang[id] === 'hi'), r.ids.join(', '));
    check('each of those was actually played', r.played === 5, `${r.played} played`);
  }

  // ---- a real game event: the player asks for a reset, the server answers, a clip follows ----
  {
    const r = await page.evaluate(async () => {
      const { a, until } = window.__m;
      a.memeClearGap();
      const dice = a.memes.random;
      a.memes.random = () => 0; // the dice always say yes, and the first clip that fits is taken
      const before = a.stats().memes.played;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR', key: 'r', bubbles: true }));
      const heard = await until(() => a.stats().memes.played > before, 4000);
      const last = a.stats().memes.last;
      await until(() => !a.stats().memes.playing, 8000);
      a.memes.random = dice;
      return { heard, last };
    });
    check('pressing R (reset) in the game sets off a reset clip', r.heard && r.last?.event === 'reset', JSON.stringify(r.last));
  }

  // ---- driving along: a Bangla clip comes by itself, whatever the game's language ----
  {
    const before = (await memes()).played;
    const speedOf = () => page.evaluate(() => window.__aw.debug().speedKmh ?? 0);
    // standing still, the countdown does not run
    await page.evaluate(() => { window.__m.a.memeClearGap(); window.__aw.driveMemeIn = 1.5; });
    await page.waitForTimeout(2500);
    const parked = { played: (await memes()).played, left: await page.evaluate(() => window.__aw.driveMemeIn) };
    await page.keyboard.down('KeyW');
    const heard = await page.evaluate(() => window.__m.until(() => window.__m.a.stats().memes.last?.event === 'drive', 12000));
    const speed = await speedOf();
    await page.keyboard.up('KeyW');
    const m = await memes();
    const next = await page.evaluate(() => window.__aw.driveMemeIn);
    check('standing still, no driving clip plays and its countdown waits', parked.played === before && Math.abs(parked.left - 1.5) < 0.01, `countdown ${parked.left}`);
    check('driving along, a Bangla clip plays by itself for an English player', heard && m.last?.event === 'drive' && m.last?.lang === 'bn', `${JSON.stringify(m.last)} at ${Math.round(speed)} km/h`);
    check('the next one is 14 to 24 seconds of driving away', next > 12 && next <= 24, `${next.toFixed(1)} s`);
  }
}

console.log('\nNot checked here: what the clips say, or whether each cut starts and ends in a good place.');
console.log('page problems:', problems.length ? '\n' + problems.join('\n') : 'none');
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nALL MEME CHECKS PASSED');
await browser.close();
process.exit(fails || problems.length ? 1 : 0);
