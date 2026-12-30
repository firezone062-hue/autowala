/**
 * Checks every visible control in a real browser, plus a second player, a dropped connection,
 * leaving the game, and the phone touch layout.
 *
 *   npm run build && npm start        (in another terminal)
 *   npm run test:browser
 */
import { BASE, SHOTS as out, assertServerUp, launch } from './launch.mjs';

await assertServerUp();
const browser = await launch();
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); if (!ok) fails++; };
const problems = [];
const watch = (page, who) => {
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${who} [error] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${who} [pageerror] ${e.message}`));
};
const join = async (page, name, query = '') => {
  await page.goto(BASE + query, { waitUntil: 'load' });
  await page.fill('#driver-name', name);
  await page.click('button[type=submit]');
  await page.waitForSelector('.hud', { timeout: 40000 });
  await page.waitForTimeout(1200);
};
const dbg = (page) => page.evaluate(() => window.__aw.debug());
// The four volume groups of the pause menu, and the value each one is set to below.
const BUSES = [['vehicle', 0.25], ['effects', 0.45], ['ambience', 0.15], ['voice', 0.55]];
const pct = (v) => `${Math.round(v * 100)}%`;
const busText = async (page, bus) => (await page.locator(`.bus[data-bus="${bus}"] .bus-pct`).textContent()) ?? '';
/** What the sound engine reports for a group, once it has reached `want` (the engine may glide to a new level). */
const busLevel = async (page, bus, want) => {
  let got;
  for (let i = 0; i < 12; i++) {
    got = (await dbg(page)).audio?.bus?.[bus];
    if (typeof got === 'number' && Math.abs(got - want) < 0.011) break;
    await page.waitForTimeout(100);
  }
  return got;
};
const store = (page) => page.evaluate(() => { const g = window.__aw; return { others: g.mapData().others }; });

// ---------- L: language picker ----------
{
  const LANGS = [
    { id: 'en', tag: 'en', chip: 'English', go: "Let's go!", name: 'Driver name', pause: 'Pause', title: 'Chai break', empty: 'The auto is empty' },
    { id: 'hinglish', tag: 'hi-Latn', chip: 'Hinglish', go: 'Chalo!', name: 'Driver ka naam', pause: 'Ruko', title: 'Chai break', empty: 'Auto khaali hai' },
    { id: 'hi', tag: 'hi', chip: 'हिन्दी', go: 'चलो!', name: 'ड्राइवर का नाम', pause: 'रुको', title: 'चाय ब्रेक', empty: 'ऑटो ख़ाली है' },
    { id: 'bn', tag: 'bn', chip: 'বাংলা', go: 'চলো!', name: 'ড্রাইভারের নাম', pause: 'থামো', title: 'চা ব্রেক', empty: 'অটো খালি' },
  ];
  const lctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const l = await lctx.newPage(); watch(l, 'L');
  const txt = async (sel) => ((await l.locator(sel).first().textContent()) ?? '').trim();
  const landing = async () => ({ lang: await l.evaluate(() => document.documentElement.lang), go: await txt('button[type=submit]'), name: await txt('label[for=driver-name]'), on: await l.getAttribute('.lang [aria-checked=true]', 'data-lang') });
  await l.goto(BASE, { waitUntil: 'load' });
  check('language picker offers English, Hinglish, Hindi and Bangla, each in its own script', (await l.locator('.lang .chip').allTextContents()).join('|') === LANGS.map((x) => x.chip).join('|'), (await l.locator('.lang .chip').allTextContents()).join(', '));
  { const got = await landing(); check('a first visit is in English', got.on === 'en' && got.lang === 'en' && got.go === LANGS[0].go && got.name === LANGS[0].name, JSON.stringify(got)); }
  for (const x of [...LANGS.slice(1), LANGS[0]]) {
    await l.click(`.lang [data-lang=${x.id}]`);
    const got = await landing();
    check(`picking ${x.chip} changes the landing screen at once`, got.on === x.id && got.lang === x.tag && got.go === x.go && got.name === x.name, JSON.stringify(got));
    const fits = await l.evaluate(() => { const b = document.querySelector('.landing'); return [b.scrollHeight, b.clientHeight]; });
    const names = await l.locator('.sawari li strong').allTextContents();
    check(`${x.chip}: landing fits one screen at 1280×720 and lists six passengers`, fits[0] <= fits[1] && new Set(names).size === 6, `content ${fits[0]} px, window ${fits[1]} px`);
    await l.screenshot({ path: `${out}lang-landing-${x.id}.png` });
  }
  // the choice is remembered, and the game itself is in that language
  for (const x of [LANGS[3], LANGS[2], LANGS[1]]) {
    await l.goto(BASE, { waitUntil: 'load' });
    await l.click(`.lang [data-lang=${x.id}]`);
    await l.reload({ waitUntil: 'load' });
    check(`${x.chip} is remembered after a reload`, (await landing()).on === x.id && (await landing()).go === x.go);
    await l.fill('#driver-name', 'Bhasha');
    await l.click('button[type=submit]');
    await l.waitForSelector('.hud', { timeout: 40000 });
    await l.waitForTimeout(1200);
    const hud = { pause: await txt('.icon-btn-pause'), empty: await txt('.card-empty .card-kicker') };
    await l.screenshot({ path: `${out}lang-hud-${x.id}.png` });
    await l.click('.icon-btn-pause');
    const title = await txt('#pause-title');
    const fit = await l.evaluate(() => { const b = document.querySelector('.sheet-body'); const f = document.querySelector('.sheet-foot .btn-primary').getBoundingClientRect(); return { scroll: b.scrollHeight, client: b.clientHeight, foot: Math.round(f.bottom), h: innerHeight }; });
    await l.screenshot({ path: `${out}lang-pause-${x.id}.png` });
    check(`${x.chip}: HUD and pause menu are in that language`, hud.pause === x.pause && hud.empty === x.empty && title === x.title, JSON.stringify({ ...hud, title }));
    check(`${x.chip}: pause menu fits 1280×720 with its footer buttons on screen`, fit.scroll <= fit.client && fit.foot <= fit.h, JSON.stringify(fit));
    await l.click('[data-action=resume]');
    await l.keyboard.press('KeyT');
    await l.waitForSelector('.invite', { timeout: 3000 });
    await l.screenshot({ path: `${out}lang-room-${x.id}.png` });
    await l.click('.sheet-foot [data-action=close]');
    await l.keyboard.press('Escape');
    await l.click('[data-action=quit]');
    await l.waitForSelector('.landing', { timeout: 8000 });
  }
  await lctx.close();
}

// ---------- A: desktop controls ----------
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const a = await ctx.newPage(); watch(a, 'A');
await a.goto(BASE, { waitUntil: 'load' });
// landing: all six passengers are listed, and the list is never what makes the page taller than the start form
{
  const names = await a.locator('.sawari li strong').allTextContents();
  check('landing lists six passengers, each with a tip', names.length === 6 && new Set(names).size === 6 && (await a.locator('.sawari li div > span').count()) === 6, names.join(', '));
  const fits = await a.evaluate(() => { const l = document.querySelector('.landing'); return [l.scrollHeight, l.clientHeight]; });
  check('landing fits one screen at 1280×720 (open bazaar)', fits[0] <= fits[1], `content ${fits[0]} px, window ${fits[1]} px`);
  for (const where of ['create', 'join', 'public']) {
    await a.click(`[data-where=${where}]`);
    await a.waitForTimeout(150);
    const [brief, start] = await a.evaluate(() => ['.brief > :last-child', '.start > :last-child'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom)));
    check(`landing "${where}": the passenger list ends above the end of the start form`, brief <= start, `list ends at ${brief} px, form at ${start} px`);
  }
}
// landing quality chips
await a.click('.quality .chip[data-quality=high]');
check('landing: quality chip selects', (await a.getAttribute('.quality .chip[data-quality=high]', 'aria-pressed')) === 'true');
await a.click('.quality .chip[data-quality=medium]');
await a.fill('#driver-name', 'Asha');
await a.click('button[type=submit]');
await a.waitForSelector('.hud', { timeout: 40000 });
await a.waitForTimeout(1200);
check('game started and HUD visible', true);

await a.click('.icon-btn-mute');
check('HUD mute button mutes', (await a.getAttribute('.hud-buttons .icon-btn >> nth=1', 'aria-pressed')) === 'true');
await a.keyboard.press('KeyM');
check('M key unmutes', (await a.getAttribute('.hud-buttons .icon-btn >> nth=1', 'aria-pressed')) === 'false');
await a.keyboard.press('KeyL');
await a.waitForTimeout(300);
check('L key turns the headlight lamp on', (await a.locator('.lamp-on').count()) === 1);
await a.keyboard.down('KeyH'); await a.waitForTimeout(300); await a.keyboard.up('KeyH');

await a.click('.icon-btn-pause');
check('pause button opens the menu', (await a.locator('.sheet').count()) === 1);
const scaleText = async () => (await a.locator('.fine').textContent()) ?? '';
// let the adaptive resolution settle first (this headless browser caps frames at ~30 fps)
for (let i = 0; i < 30; i++) { const d = await dbg(a); if (d.adaptLocked || (d.fps >= 55 && d.renderScale === 1)) break; await a.waitForTimeout(500); }
{ const d = await dbg(a); check('adaptive resolution settles at full scale (60 fps, or a detected frame cap)', d.renderScale === 1 && (d.adaptLocked || d.fps >= 55), JSON.stringify({ locked: d.adaptLocked, scale: d.renderScale, fps: d.fps })); }
for (const [label, expect] of [['low', '80%'], ['high', '100%'], ['ultra', '100%'], ['medium', '85%']]) {
  await a.click(`.option[data-quality=${label}]`);
  await a.waitForTimeout(250);
  const t = await scaleText();
  check(`quality "${label}" applies`, (await a.getAttribute(`.option[data-quality=${label}]`, 'aria-checked')) === 'true' && t.includes(expect), t);
}
await a.click('.option[data-quality=low]'); await a.waitForTimeout(400);
await a.screenshot({ path: out + 'ui-low.png' });
await a.click('.option[data-quality=ultra]'); await a.waitForTimeout(1500);
await a.click('[data-action=resume]'); await a.waitForTimeout(600);
await a.screenshot({ path: out + 'ui-ultra.png' });
check('resume closes the menu', (await a.locator('.sheet').count()) === 0);
await a.keyboard.press('Escape');
await a.click('.option[data-quality=medium]');
await a.locator('.volume input').fill('0.3');
check('volume slider updates', ((await a.locator('.volume span').textContent()) ?? '').includes('30%'));
await a.click('.volume .chip');
check('pause menu mute works while paused', (await a.getAttribute('.volume .chip', 'aria-pressed')) === 'true');
await a.click('.volume .chip');
// the four volume groups (five when a local pack of reaction clips is in the build): each slider shows its percent and reaches the sound engine
const memePack = (await dbg(a)).audio.memes.clips > 0;
check(`pause menu has the ${memePack ? 'five' : 'four'} volume group sliders`, (await a.locator('.bus input[type=range]').count()) === (memePack ? 5 : 4), (await a.locator('.bus-name').allTextContents()).join(', '));
for (const [bus, v] of BUSES) {
  await a.locator(`.bus[data-bus="${bus}"] input`).fill(String(v));
  const text = await busText(a, bus);
  const level = await busLevel(a, bus, v);
  check(`"${bus}" volume slider shows its percent and reaches the engine`, text === pct(v) && typeof level === 'number' && Math.abs(level - v) < 0.011, `label ${text}, engine ${level}`);
}
{
  // everything, footer buttons included, is on screen without scrolling
  const fit = await a.evaluate(() => { const b = document.querySelector('.sheet-body'); const f = document.querySelector('.sheet-foot .btn-primary').getBoundingClientRect(); const s = document.querySelector('.sheet').getBoundingClientRect(); return { scroll: b.scrollHeight, client: b.clientHeight, foot: Math.round(f.bottom), top: Math.round(s.top), h: innerHeight }; });
  check('pause menu fits 1280×720 with its footer buttons on screen', fit.scroll <= fit.client && fit.foot <= fit.h && fit.top >= 0, JSON.stringify(fit));
  await a.screenshot({ path: out + 'ui-pause.png' });
}
await a.click('[data-action=camera]');
await a.waitForTimeout(300);
check('camera button resumes and changes the camera', (await a.locator('.sheet').count()) === 0 && (await dbg(a)).cameraMode !== 'chase', (await dbg(a)).cameraMode);
await a.screenshot({ path: out + 'ui-cam-close.png' });
await a.keyboard.press('KeyC'); await a.waitForTimeout(500);
await a.screenshot({ path: out + 'ui-cam-driver.png' });
await a.keyboard.press('KeyC');
// drive off the lane, then reset
await a.keyboard.down('KeyW'); await a.keyboard.down('KeyD'); await a.waitForTimeout(1300);
await a.keyboard.up('KeyW'); await a.keyboard.up('KeyD'); await a.waitForTimeout(900);
const before = await dbg(a);
await a.keyboard.press('Escape');
await a.click('[data-action=reset]');
await a.waitForTimeout(900);
const after = await dbg(a);
check('reset button puts the auto back on the road', Math.hypot(after.x - before.x, after.z - before.z) > 0.5, `(${before.x.toFixed(1)}, ${before.z.toFixed(1)}) → (${after.x.toFixed(1)}, ${after.z.toFixed(1)})`);

// ---------- B: second player ----------
const b = await ctx.newPage(); watch(b, 'B');
await join(b, 'Bablu');
await a.bringToFront();
const b0 = await dbg(b);
check('second player sees the first', b0.remotePlayers === 1, `remotePlayers ${b0.remotePlayers}`);
check('first player sees the second', (await dbg(a)).remotePlayers === 1);
check('roster lists both drivers', (await b.locator('.hud .roster li').count()) === 2, (await b.locator('.hud .roster').textContent()) ?? '');
const o0 = (await store(b)).others[0];
await a.keyboard.down('KeyW'); await a.waitForTimeout(2500); await a.keyboard.up('KeyW');
await a.waitForTimeout(400);
const o1 = (await store(b)).others[0];
const aPos = await dbg(a);
check("first player's movement shows on the second player's screen", Math.hypot(o1.x - o0.x, o1.z - o0.z) > 5, `moved ${Math.hypot(o1.x - o0.x, o1.z - o0.z).toFixed(1)} m`);
check('remote position matches the real one within 3 m', Math.hypot(o1.x - aPos.x, o1.z - aPos.z) < 3, `error ${Math.hypot(o1.x - aPos.x, o1.z - aPos.z).toFixed(2)} m`);
await b.bringToFront(); await b.waitForTimeout(500);
// B drives up behind A for a picture
await b.keyboard.down('KeyW'); await b.waitForTimeout(2600); await b.keyboard.up('KeyW');
await b.keyboard.down('KeyS'); await b.waitForTimeout(700); await b.keyboard.up('KeyS');
await b.waitForTimeout(500);
await b.screenshot({ path: out + 'ui-two-players.png' });

// ---------- dropped connection ----------
await b.waitForTimeout(4000); // the SDK only reconnects rooms that have been up for 5 s
await b.evaluate(() => window.__aw.net.room.connection.transport.ws.close(4010));
await b.waitForSelector('.net-banner', { timeout: 5000 }).then(() => check('dropped socket shows the reconnecting banner', true)).catch(() => check('dropped socket shows the reconnecting banner', false));
await b.waitForSelector('.net-banner', { state: 'detached', timeout: 15000 }).then(() => check('client reconnects by itself', true)).catch(() => check('client reconnects by itself', false));
const s1 = (await dbg(b)).snapshots; await b.waitForTimeout(1000);
check('snapshots flow again after reconnect', (await dbg(b)).snapshots > s1);

// leave
await b.keyboard.press('Escape');
await b.click('[data-action=quit]');
await b.waitForSelector('#driver-name', { timeout: 10000 });
check('"Quit game" returns to the landing screen', true);
await a.bringToFront(); await a.waitForTimeout(1500);
check('the other player disappears after leaving', (await dbg(a)).remotePlayers === 0, `remotePlayers ${(await dbg(a)).remotePlayers}`);

// ---------- saved volumes ----------
{
  // B loaded the page after A moved the sliders, in the same browser profile: it started with A's saved values.
  const saved = await a.evaluate(() => ['aw.volume', 'aw.vol.vehicle', 'aw.vol.effects', 'aw.vol.ambience', 'aw.vol.voice'].map((k) => localStorage.getItem(k)));
  check('volumes are saved in localStorage', saved.join() === ['0.3', ...BUSES.map(([, v]) => String(v))].join(), saved.join(', '));
  // A full reload of A: the game starts again with the saved values, in the engine and in the menu.
  await join(a, 'Asha');
  const levels = [];
  for (const [bus, v] of BUSES) levels.push(await busLevel(a, bus, v));
  check('saved group volumes reach the engine after a reload', BUSES.every(([, v], i) => typeof levels[i] === 'number' && Math.abs(levels[i] - v) < 0.011), levels.join(', '));
  await a.keyboard.press('Escape');
  await a.waitForSelector('.sheet');
  const texts = [];
  for (const [bus] of BUSES) texts.push(await busText(a, bus));
  const master = (await a.locator('.volume span').textContent()) ?? '';
  check('the pause menu shows the saved volumes after a reload', master.includes('30%') && texts.join() === BUSES.map(([, v]) => pct(v)).join(), `master ${master}, groups ${texts.join(', ')}`);
  await a.click('[data-action=resume]');
}
await ctx.close();

// ---------- C: phone, touch ----------
const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
const m = await mctx.newPage(); watch(m, 'M');
await m.goto(BASE, { waitUntil: 'load' });
await m.screenshot({ path: out + 'm-landing.png' });
await m.fill('#driver-name', 'Chhotu');
await m.tap('button[type=submit]');
await m.waitForSelector('.hud', { timeout: 40000 });
await m.waitForTimeout(1500);
check('touch controls appear on a phone', (await m.locator('.touch .pad').count()) === 9, `${await m.locator('.touch .pad').count()} pads`);
const gas = await m.locator('.pad-gas').boundingBox();
const left = await m.locator('.pad-steer >> nth=0').boundingBox();
const cdp = await mctx.newCDPSession(m);
const pt = (box, id) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2, id });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(gas, 1)] });
await m.waitForTimeout(2200);
const v1 = await dbg(m);
check('holding the Gas pad accelerates', v1.speedKmh > 12, `${v1.speedKmh.toFixed(1)} km/h`);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(gas, 1), pt(left, 2)] });
await m.waitForTimeout(450);
await m.screenshot({ path: out + 'm-driving.png' });
const v2 = await dbg(m);
check('two fingers: steer while holding Gas', Math.abs(v2.yaw - v1.yaw) > 0.15, `yaw ${v1.yaw.toFixed(2)} → ${v2.yaw.toFixed(2)}`);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await m.waitForTimeout(300);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(gas, 1)] });
await m.waitForTimeout(1500);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const brake = await m.locator('.pad-brake').boundingBox();
const vb = await dbg(m);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(brake, 1)] });
await m.waitForTimeout(700);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const v3 = await dbg(m);
check('Brake pad slows the auto', vb.speedKmh > 8 && v3.speedKmh < vb.speedKmh - 6, `${vb.speedKmh.toFixed(1)} → ${v3.speedKmh.toFixed(1)} km/h`);
await m.tap('.pad-small:has-text("Camera")'); await m.waitForTimeout(200);
check('touch Camera button works', (await m.evaluate(() => window.__aw.chase.mode)) !== 'chase');
await m.tap('.pad-small:has-text("Light")'); await m.waitForTimeout(300);
check('touch Light button works', (await m.locator('.lamp-on').count()) === 1);
await m.tap('.icon-btn-pause'); await m.waitForTimeout(300);
await m.screenshot({ path: out + 'm-pause.png' });
check('pause menu opens on a phone', (await m.locator('.sheet').count()) === 1);
{
  // the settings scroll inside the sheet; the buttons under them must stay on the 390 px tall screen
  const foot = await m.locator('.sheet-foot .btn-primary').boundingBox();
  check('pause menu on a phone keeps its footer buttons on screen', !!foot && foot.y >= 0 && foot.y + foot.height <= 390, JSON.stringify(foot));
  await m.locator('.bus[data-bus="voice"] input').scrollIntoViewIfNeeded();
  await m.locator('.bus[data-bus="voice"] input').fill('0.4');
  check('volume group slider works on a phone', (await busText(m, 'voice')) === '40%' && Math.abs((await busLevel(m, 'voice', 0.4)) - 0.4) < 0.011);
}
await mctx.close();

console.log('\nconsole problems:', problems.length ? '\n' + problems.join('\n') : 'none');
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nALL UI CHECKS PASSED');
await browser.close();
process.exit(fails || problems.length ? 1 : 0);
