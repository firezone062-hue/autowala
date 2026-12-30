/**
 * Phone and tablet layouts, in a real browser with touch emulation.
 *
 * At each screen size: the start screen, the room sheet, the HUD when calm and at its busiest,
 * and the pause menu must fit, must not overlap, and every control must be big enough for a thumb.
 * Then: driving upright (portrait) by touch, turning the phone, the two longest languages,
 * the automatic graphics step-down on a slow processor, and the full-screen upright start on a phone.
 *
 *   npm run build && npm start        (in another terminal)
 *   node tools/browser/mobile.mjs
 *
 * A desktop browser pretending to be a phone cannot show how fast a phone's graphics chip is,
 * what the notch covers, or how the pads feel. Those need a real phone.
 */
import { BASE, SHOTS as out, assertServerUp, launch } from './launch.mjs';

await assertServerUp();
const browser = await launch();
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); if (!ok) fails++; };
const note = (text) => console.log(`NOTE  ${text}`);
const problems = [];

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SIZES = [
  { id: 'tall-390', width: 390, height: 844, dpr: 3, what: 'phone upright' },
  { id: 'tall-360', width: 360, height: 640, dpr: 2, what: 'small phone upright' },
  { id: 'wide-844', width: 844, height: 390, dpr: 3, what: 'phone sideways' },
  { id: 'wide-640', width: 640, height: 360, dpr: 2, what: 'small phone sideways' },
  { id: 'tablet-768', width: 768, height: 1024, dpr: 2, what: 'tablet upright' },
  { id: 'phone-916-540', width: 540, height: 960, dpr: 2, what: 'large phone upright, 9:16' },
  { id: 'tablet-916-720', width: 720, height: 1280, dpr: 1.5, what: 'small tablet upright, 9:16' },
  { id: 'tablet-916-900', width: 900, height: 1600, dpr: 1, what: 'tablet upright, 9:16' },
];
const LANGS = ['en', 'hinglish', 'hi', 'bn'];
/** The smallest side a thumb can hit reliably. */
const THUMB = 44;

const open = async (size, init) => {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dpr, isMobile: true, hasTouch: true, userAgent: UA });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${size.id} [error] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${size.id} [pageerror] ${e.message}`));
  await page.goto(BASE, { waitUntil: 'load' });
  return { ctx, page };
};

/** Starts a private room by touch. The room sheet is open when this returns. */
const join = async (page, lang = 'en') => {
  await page.locator(`.lang [data-lang=${lang}]`).tap();
  await page.locator('[data-where=create]').tap();
  await page.fill('#driver-name', 'Phone');
  const go = page.locator('button[type=submit]');
  await go.scrollIntoViewIfNeeded();
  await go.tap();
  await page.waitForSelector('.hud', { timeout: 60000 });
  await page.waitForSelector('.sheet', { timeout: 10000 });
  await page.waitForTimeout(1200);
};

/** Controls that are showing and are smaller than a thumb. Sliders only need the height. */
const tooSmall = (page, selector) => page.evaluate(([sel, min]) => [...document.querySelectorAll(sel)]
  .map((el) => ({ el, r: el.getBoundingClientRect() }))
  .filter(({ r }) => r.width > 0 && r.height > 0)
  .filter(({ el, r }) => r.height < min - 0.5 || (el.type !== 'range' && r.width < min - 0.5))
  .map(({ el, r }) => `${(el.getAttribute('aria-label') || el.textContent || el.id || el.className).trim().slice(0, 18)} ${Math.round(r.width)}×${Math.round(r.height)}`), [selector, THUMB]);

/** Is this element wholly inside the window? */
const onScreen = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { ok: r.width > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, box: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}` };
}, selector);

/** Every piece of the HUD and every pad: what overlaps, what leaves the screen, what text is cut off. */
const hudLayout = (page) => page.evaluate(() => {
  const box = (sel) => [...document.querySelectorAll(sel)].map((el) => { const r = el.getBoundingClientRect(); return { n: sel.replace(/^\./, ''), x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }).filter((b) => b.w && b.h);
  const things = ['.purse', '.card', '.hud-buttons', '.minimap', '.street', '.hint', '.toast', '.bubble', '.meter', '.pad'].flatMap(box);
  const hit = (a, b) => a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
  const overlaps = new Set();
  for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) if (hit(things[i], things[j])) overlaps.add(`${things[i].n}×${things[j].n}`);
  const off = things.filter((b) => b.x < -0.5 || b.y < -0.5 || b.r > innerWidth + 0.5 || b.b > innerHeight + 0.5).map((b) => b.n);
  const cut = [...document.querySelectorAll('.pad, .icon-btn, .purse-coins, .purse-sub, .meter-num')].filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => (el.textContent || '').trim());
  // how much of the middle of the screen is left for the road
  const covered = things.reduce((sum, b) => sum + b.w * b.h, 0) / (innerWidth * innerHeight);
  return { overlaps: [...overlaps], off, cut, pads: document.querySelectorAll('.touch .pad').length, covered };
});
const layoutText = (l) => `overlaps ${l.overlaps.join(' ') || 'none'}; off-screen ${l.off.join(' ') || 'none'}; cut text ${l.cut.join(', ') || 'none'}`;
const layoutOk = (l) => l.overlaps.length === 0 && l.off.length === 0 && l.cut.length === 0;

/** Puts a passenger, a long speech bubble, a three-line drop message and a hint on screen together. */
const makeBusy = async (page) => {
  await page.evaluate(() => {
    const now = performance.now();
    window.__aw.hudStore.setState({
      mission: { personality: 'bhukkad', destLabel: 'Banarasi Paan Palace, Tram Line Road', destX: 0, destZ: -101, fare: 142, satisfaction: 64, meter: 72, timeLeft: 30, count: 1 },
      bubble: { personality: 'bhukkad', text: 'Stop, stop, we left the destination behind us, bhaiya!', mood: 'upset', until: now + 60000 },
      toasts: [{ id: 991, kind: 'drop', title: 'Well done, Auto Wala!', lines: ['Fare ₹142  +  Tip ₹27', 'Destination changed twice. You stayed calm!', '+50 XP'], stars: 4, until: now + 60000 }],
      hint: 'Stop here to drop the passenger', hold: 0.5, coins: 124800, rides: 123, rating: 4.6,
    });
  });
  await page.waitForTimeout(400);
};
const dbg = (page) => page.evaluate(() => window.__aw.debug());
const canvasInfo = (page) => page.evaluate(() => { const c = document.querySelector('canvas.stage'); return { cw: c.clientWidth, ch: c.clientHeight, bw: c.width, bh: c.height, iw: innerWidth, ih: innerHeight, fov: window.__aw.camera.fov }; });

// ---------- 1. every size: start screen, room sheet, HUD, pause menu ----------
let tall = null;
for (const size of SIZES) {
  const tag = `${size.width}×${size.height} (${size.what})`;
  const { ctx, page } = await open(size);

  // start screen, in all four languages
  for (const lang of LANGS) {
    await page.locator(`.lang [data-lang=${lang}]`).tap();
    await page.waitForTimeout(120);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.landing *')].some((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }));
    const small = await tooSmall(page, '.lang .chip, .where .option, button[type=submit], #driver-name');
    const go = page.locator('button[type=submit]');
    await go.scrollIntoViewIfNeeded();
    const reach = await onScreen(page, 'button[type=submit]');
    check(`${tag} start screen, ${lang}: nothing wider than the screen, every control thumb-sized, start button reachable`, !wide && small.length === 0 && !!reach?.ok, `${wide ? 'too wide; ' : ''}${small.join(', ') || 'all ≥ 44 px'}; start button ${reach?.box}`);
    if (lang === 'en' || lang === 'bn') await page.screenshot({ path: `${out}mobile-${size.id}-start-${lang}.png` });
    await page.evaluate(() => document.querySelector('.landing')?.scrollTo(0, 0));
  }

  await join(page, 'en');

  // room sheet (a private room opens it)
  {
    const sheet = await onScreen(page, '.sheet');
    const small = await tooSmall(page, '.sheet .btn, .sheet .chip, .sheet input');
    await page.screenshot({ path: `${out}mobile-${size.id}-room.png` });
    // no scrolling first: the button must be in view as the sheet opens
    const reach = await onScreen(page, '.sheet [data-action=close]');
    await page.locator('.sheet [data-action=close]').tap();
    await page.waitForTimeout(300);
    check(`${tag} room sheet: fits the screen, thumb-sized controls, its close button in view without scrolling, closes by touch`, !!sheet?.ok && small.length === 0 && !!reach?.ok && (await page.locator('.sheet').count()) === 0, `sheet ${sheet?.box}; ${small.join(', ') || 'all ≥ 44 px'}`);
  }

  // HUD, calm
  {
    const l = await hudLayout(page);
    const small = await tooSmall(page, '.touch .pad, .hud .icon-btn');
    await page.screenshot({ path: `${out}mobile-${size.id}-hud.png` });
    check(`${tag} HUD: nine pads, nothing overlaps or leaves the screen`, l.pads === 9 && layoutOk(l), `${l.pads} pads; ${layoutText(l)}`);
    check(`${tag} HUD: pads and top buttons are thumb-sized`, small.length === 0, small.join(', ') || 'all ≥ 44 px');
    const c = await canvasInfo(page);
    check(`${tag} the 3D view fills the screen without stretching`, c.cw === c.iw && c.ch === c.ih && Math.abs(c.bw / c.bh - c.iw / c.ih) < 0.02, `view ${c.cw}×${c.ch}, drawn at ${c.bw}×${c.bh}`);
  }

  // HUD at its busiest
  {
    await makeBusy(page);
    const l = await hudLayout(page);
    await page.screenshot({ path: `${out}mobile-${size.id}-busy.png` });
    check(`${tag} HUD with passenger, speech bubble, drop message and hint together: nothing overlaps or leaves the screen`, layoutOk(l), layoutText(l));
    // A drop message and a passenger card never show together in play, so this is more than the real worst case.
    check(`${tag} even then, over a third of the screen is left for the road`, l.covered < 0.66, `${Math.round(l.covered * 100)}% covered`);
  }

  // pause menu
  {
    await page.locator('.icon-btn-pause').tap();
    await page.waitForTimeout(300);
    const sheet = await onScreen(page, '.sheet');
    const foot = await onScreen(page, '.sheet [data-action=resume]');
    const small = await tooSmall(page, '.sheet .option, .sheet .chip, .sheet .btn, .sheet input[type=range]');
    const keys = await page.evaluate(() => [...document.querySelectorAll('.keylist')].some((el) => el.getBoundingClientRect().height > 0));
    await page.screenshot({ path: `${out}mobile-${size.id}-pause.png` });
    check(`${tag} pause menu: fits the screen with Resume in view, thumb-sized controls, no keyboard list`, !!sheet?.ok && !!foot?.ok && small.length === 0 && !keys, `sheet ${sheet?.box}; ${small.join(', ') || 'all ≥ 44 px'}${keys ? '; keyboard list showing' : ''}`);
    await page.locator('.sheet [data-quality=low]').tap();
    await page.waitForTimeout(250);
    const q = await page.evaluate(() => ({ now: window.__aw.debug().quality, saved: localStorage.getItem('aw.quality') }));
    check(`${tag} pause menu: graphics choice works by touch and is remembered`, q.now === 'low' && q.saved === 'low', JSON.stringify(q));
    await page.locator('.sheet [data-action=resume]').tap();
    await page.waitForTimeout(250);
    check(`${tag} pause menu: Resume works by touch`, (await page.locator('.sheet').count()) === 0);
  }

  if (size.id === 'tall-390') tall = { ctx, page, size };
  else await ctx.close();
}

// ---------- 2. driving with the phone upright, then turning it ----------
{
  const { ctx, page } = tall;
  await page.evaluate(() => window.__aw.hudStore.setState({ mission: null, bubble: null, toasts: [], hint: null }));
  const cdp = await ctx.newCDPSession(page);
  const pt = (box, id) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2, id });
  const gas = await page.locator('.pad-gas').boundingBox();
  const left = await page.locator('.pad-steer >> nth=0').boundingBox();
  const brake = await page.locator('.pad-brake').boundingBox();
  const c0 = await canvasInfo(page);
  check('upright: the camera widens so the street stays in view', c0.fov > 80, `field of view ${c0.fov.toFixed(1)}°`);
  const v0 = await dbg(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(gas, 1)] });
  await page.waitForTimeout(2200);
  const v1 = await dbg(page);
  check('upright: holding Gas accelerates', v1.speedKmh > 12, `${v1.speedKmh.toFixed(1)} km/h`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(gas, 1), pt(left, 2)] });
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${out}mobile-tall-390-driving.png` });
  const v2 = await dbg(page);
  check('upright: two thumbs, steer while holding Gas', Math.abs(v2.yaw - v1.yaw) > 0.15, `yaw ${v1.yaw.toFixed(2)} → ${v2.yaw.toFixed(2)}`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(200);
  const vb = await dbg(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(brake, 1)] });
  await page.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const v3 = await dbg(page);
  check('upright: Brake slows the auto', vb.speedKmh > 6 && v3.speedKmh < vb.speedKmh - 5, `${vb.speedKmh.toFixed(1)} → ${v3.speedKmh.toFixed(1)} km/h`);
  await page.locator('.touch .pad-small').nth(1).tap();
  await page.waitForTimeout(300);
  check('upright: Light pad works', (await page.locator('.lamp-on').count()) === 1);
  await page.locator('.touch .pad-small').nth(0).tap();
  await page.waitForTimeout(200);
  check('upright: Camera pad works', (await dbg(page)).cameraMode !== v0.cameraMode, (await dbg(page)).cameraMode);
  await page.locator('.touch .pad-small').nth(0).tap();
  await page.locator('.touch .pad-small').nth(0).tap();
  await page.waitForTimeout(1500);

  // turn the phone sideways without reloading
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(1500);
  await makeBusy(page);
  const c1 = await canvasInfo(page);
  const l1 = await hudLayout(page);
  await page.screenshot({ path: `${out}mobile-turned-sideways.png` });
  check('turned sideways: the 3D view follows the screen', c1.cw === 844 && c1.ch === 390 && Math.abs(c1.bw / c1.bh - 844 / 390) < 0.02, `view ${c1.cw}×${c1.ch}, drawn at ${c1.bw}×${c1.bh}`);
  check('turned sideways: the camera goes back to its normal width', c1.fov < 72, `field of view ${c1.fov.toFixed(1)}°`);
  check('turned sideways: the busy HUD re-arranges with nothing overlapping', l1.pads === 9 && layoutOk(l1), layoutText(l1));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1200);
  const c2 = await canvasInfo(page);
  const l2 = await hudLayout(page);
  check('turned upright again: view and HUD follow', c2.cw === 390 && c2.ch === 844 && Math.abs(c2.bw / c2.bh - 390 / 844) < 0.02 && layoutOk(l2), `view ${c2.cw}×${c2.ch}; ${layoutText(l2)}`);
  check('the game kept running through both turns', (await dbg(page)).fps > 20, `${(await dbg(page)).fps} fps`);
  await ctx.close();
}

// ---------- 3. the two longest languages in the game itself ----------
for (const lang of ['hi', 'bn']) {
  for (const size of [SIZES[0], SIZES[3]]) {
    const { ctx, page } = await open(size);
    await join(page, lang);
    await page.locator('.sheet [data-action=close]').tap();
    await page.waitForTimeout(300);
    const calm = await hudLayout(page);
    await makeBusy(page);
    const busy = await hudLayout(page);
    await page.screenshot({ path: `${out}mobile-${size.id}-busy-${lang}.png` });
    const small = await tooSmall(page, '.touch .pad, .hud .icon-btn');
    check(`${lang} at ${size.width}×${size.height}: HUD calm and busy, nothing overlaps, leaves the screen or is cut off`, layoutOk(calm) && layoutOk(busy), `calm: ${layoutText(calm)} | busy: ${layoutText(busy)}`);
    check(`${lang} at ${size.width}×${size.height}: pads and top buttons are thumb-sized`, small.length === 0, small.join(', ') || 'all ≥ 44 px');
    await page.locator('.icon-btn-pause').tap();
    await page.waitForTimeout(300);
    const sheet = await onScreen(page, '.sheet');
    const foot = await onScreen(page, '.sheet [data-action=resume]');
    await page.screenshot({ path: `${out}mobile-${size.id}-pause-${lang}.png` });
    check(`${lang} at ${size.width}×${size.height}: pause menu fits with Resume in view`, !!sheet?.ok && !!foot?.ok, `sheet ${sheet?.box}`);
    await ctx.close();
  }
}

// ---------- 4. a slow processor: graphics step down by themselves, but never against the player's choice ----------
{
  const strongPhone = { fn: () => { Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 }); } };
  const size = SIZES[2];
  const slowDown = async (page, ctx, until) => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    let worst = 0;
    let state = await dbg(page);
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(1000);
      state = await dbg(page);
      worst = Math.max(worst, state.frameWorkMs);
      if (until(state)) break;
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    return { state, worst };
  };

  const a = await open(size, strongPhone);
  await join(a.page);
  await a.page.locator('.sheet [data-action=close]').tap();
  await a.page.waitForTimeout(2500);
  const before = await dbg(a.page);
  check('a phone with 8 cores and 8 GB starts on Medium graphics', before.quality === 'medium', before.quality);
  const slow = await slowDown(a.page, a.ctx, (s) => s.quality === 'low');
  if (slow.worst <= 11) {
    note(`this machine is too fast to test the step-down: slowed 20 times, a frame still took only ${slow.worst} ms of work`);
  } else {
    const saved = await a.page.evaluate(() => ({ chosen: localStorage.getItem('aw.quality'), auto: localStorage.getItem('aw.quality.auto') }));
    check('processor slowed 20 times: graphics step down from Medium to Low by themselves', slow.state.quality === 'low', `${slow.state.quality}, worst frame work ${slow.worst} ms`);
    check('the stepped-down level is remembered for the next visit, and not as the player\'s choice', saved.auto === 'low' && saved.chosen === null, JSON.stringify(saved));
    await a.page.waitForTimeout(1500);
    check('after the slowdown ends the game runs on', (await dbg(a.page)).fps > 20, `${(await dbg(a.page)).fps} fps`);
  }
  await a.ctx.close();

  const b = await open(size, { fn: () => { localStorage.setItem('aw.quality', 'medium'); } });
  await join(b.page);
  await b.page.locator('.sheet [data-action=close]').tap();
  await b.page.waitForTimeout(2500);
  let seconds = 0;
  const kept = await slowDown(b.page, b.ctx, () => ++seconds >= 22);
  check('a level the player picked is never changed, however slow the processor', kept.state.quality === 'medium' && (await b.page.evaluate(() => localStorage.getItem('aw.quality'))) === 'medium', `${kept.state.quality}, worst frame work ${kept.worst} ms`);
  await b.ctx.close();
}

// ---------- 5. a phone opens the game full screen and upright; a new build reaches it at once ----------
{
  // A desktop browser cannot really turn-lock a screen, so the two browser calls are replaced by recorders.
  const recorder = (allow) => ({
    arg: allow,
    fn: (ok) => {
      window.__asked = [];
      Element.prototype.requestFullscreen = function () {
        window.__asked.push('fullscreen');
        if (!ok) return Promise.reject(new TypeError('not allowed'));
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => document.documentElement });
        return Promise.resolve();
      };
      Object.defineProperty(ScreenOrientation.prototype, 'lock', { configurable: true, value: (kind) => { window.__asked.push(`lock ${kind}`); return ok ? Promise.resolve() : Promise.reject(new DOMException('no', 'NotSupportedError')); } });
    },
  });
  const asked = (page) => page.evaluate(() => window.__asked.join(', '));

  const phone = await open(SIZES[0], recorder(true));
  await join(phone.page);
  check('phone: starting the game asks for full screen, then for the screen to stay upright', (await asked(phone.page)) === 'fullscreen, lock portrait', await asked(phone.page));
  await phone.ctx.close();

  const sideways = await open(SIZES[2], recorder(true));
  await join(sideways.page);
  check('phone held sideways at the start: asked to go upright too', (await asked(sideways.page)) === 'fullscreen, lock portrait', await asked(sideways.page));
  await sideways.ctx.close();

  const refused = await open(SIZES[0], recorder(false));
  await join(refused.page);
  check('phone whose browser refuses (as an iPhone does): the game starts anyway and does not insist', (await asked(refused.page)) === 'fullscreen' && (await dbg(refused.page)).fps > 0, await asked(refused.page));
  await refused.ctx.close();

  const tablet = await open(SIZES[4], recorder(true));
  await join(tablet.page);
  check('tablet: left alone, it may be held either way', (await asked(tablet.page)) === '', (await asked(tablet.page)) || 'nothing asked');
  await tablet.ctx.close();

  const page = await fetch(BASE);
  check('the page itself is never kept by the browser, so a new build shows at the next visit', page.headers.get('cache-control') === 'no-cache', `Cache-Control: ${page.headers.get('cache-control')}`);
  const res = await fetch(new URL('manifest.webmanifest', BASE));
  const manifest = res.ok ? await res.json() : {};
  const icons = await Promise.all((manifest.icons ?? []).map(async (i) => { const r = await fetch(new URL(i.src, BASE)); return r.ok && r.headers.get('content-type') === 'image/png'; }));
  check('home-screen manifest: full screen, upright, two icons that load', manifest.display === 'fullscreen' && manifest.orientation === 'portrait' && icons.length === 2 && icons.every(Boolean), `display ${manifest.display}, orientation ${manifest.orientation}, icons ${icons.join(' ')}`);
  const m = await open(SIZES[0]);
  const cdp = await m.ctx.newCDPSession(m.page);
  const parsed = await cdp.send('Page.getAppManifest');
  check('the browser reads that manifest without complaint', !!parsed.url && parsed.errors.length === 0, parsed.errors.map((e) => e.message).join('; ') || parsed.url);
  await m.ctx.close();
}

await browser.close();
console.log('\nconsole problems:', problems.length ? '\n' + problems.join('\n') : 'none');
console.log(fails ? `\n${fails} MOBILE CHECK(S) FAILED` : '\nALL MOBILE CHECKS PASSED');
process.exit(fails ? 1 : 0);
