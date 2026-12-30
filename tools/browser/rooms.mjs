/**
 * Private rooms, invite codes, the room sheet and Convoy mode, in real browsers.
 * Every player gets a browser context of their own, the way separate people would.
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
const player = async (who, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${who} [error] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${who} [pageerror] ${e.message}`));
  return page;
};
const dbg = (page) => page.evaluate(() => window.__aw.debug());
const inGame = async (page) => { await page.waitForSelector('.hud', { timeout: 40000 }); await page.waitForTimeout(1200); };
const sheetOpen = async (page) => (await page.locator('.sheet').count()) === 1;
const text = async (page, sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').trim();
const waitFor = async (fn, ms = 6000) => { for (let t = 0; t < ms; t += 150) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 150)); } return !!(await fn()); };

// ---------- landing: the three ways in ----------
const a = await player('A');
await a.goto(BASE, { waitUntil: 'load' });
check('landing offers three ways to play', (await a.locator('.where .option').count()) === 3);
check('quick play is the default', (await a.getAttribute('[data-where=public]', 'aria-checked')) === 'true' && (await text(a, 'button[type=submit]')) === "Let's go!");
await a.click('[data-where=join]');
check('join needs a complete code first', await a.isDisabled('button[type=submit]'));
await a.fill('#room-code', 'zz9');
check('code field upper-cases what is typed', (await a.inputValue('#room-code')) === 'ZZ9' && (await a.isDisabled('button[type=submit]')));
await a.fill('#room-code', 'zzzz9');
await a.waitForSelector('.code-bad', { timeout: 5000 }).catch(() => {});
check('an unknown code is caught on the landing screen', (await text(a, '.code-bad')).includes('No room has this code') && (await a.isDisabled('button[type=submit]')), await text(a, '.code-note'));
await a.screenshot({ path: out + 'rooms-bad-code.png' });

// ---------- create a private room ----------
await a.click('[data-where=create]');
check('create mode changes the button', (await text(a, 'button[type=submit]')) === 'Create room');
await a.fill('#driver-name', 'Asha');
await a.click('button[type=submit]');
await inGame(a);
const da = await dbg(a);
const code = da.code;
check('a private room was created and its sheet opens by itself', (await sheetOpen(a)) && da.isPrivate && da.isHost && /^[A-HJ-NP-Z2-9]{5}$/.test(code), `code ${code}`);
check('the sheet shows the invite code', (await text(a, '.plate')) === code);
check('the address bar carries the room', new URL(a.url()).searchParams.get('room') === code, a.url());
check('convoy cannot be started alone', await a.isDisabled('[data-action=start-convoy]'));
await a.screenshot({ path: out + 'rooms-sheet-solo.png' });
await a.click('.invite .btn-primary');
await a.waitForTimeout(300);
const clip = await a.evaluate(() => navigator.clipboard.readText()).catch((e) => `clipboard unreadable: ${e.message}`);
check('copy button puts the invite link on the clipboard', clip === `${BASE}?room=${code}` && (await text(a, '.invite .btn-primary')).includes('Link copied'), clip);
await a.keyboard.press('Escape');
await a.waitForTimeout(200);
check('Esc closes the room sheet without opening the pause menu', !(await sheetOpen(a)));
await a.keyboard.press('KeyT');
await a.waitForTimeout(200);
check('T opens the room sheet', (await sheetOpen(a)) && (await a.locator('.plate').count()) === 1);
await a.click('.sheet-foot [data-action=close]');
await a.waitForTimeout(200);
await a.click('.icon-btn-room');
await a.waitForTimeout(200);
check('the Room button in the HUD opens it too', (await sheetOpen(a)) && (await text(a, '.icon-btn-room')).includes(code));
await a.keyboard.press('Escape');

// ---------- a friend arrives through the invite link ----------
const b = await player('B');
await b.goto(clip.startsWith('http') ? clip : `${BASE}?room=${code}`, { waitUntil: 'load' });
await b.waitForSelector('.code-good', { timeout: 5000 }).catch(() => {});
check('invite link opens the join form with the code filled in', (await b.inputValue('#room-code')) === code && (await text(b, '.start-invite')).includes(code));
check('landing says the room exists and how full it is', (await text(b, '.code-good')).includes('1/8'), await text(b, '.code-note'));
await b.screenshot({ path: out + 'rooms-invited.png' });
await b.fill('#driver-name', 'Bablu');
await b.click('button[type=submit]');
await inGame(b);
const db = await dbg(b);
check('friend is in the same private room, as a guest', db.code === code && db.isPrivate && !db.isHost && db.players === 2, JSON.stringify({ code: db.code, host: db.isHost, players: db.players }));
check('host is told that the friend arrived', await waitFor(async () => (await a.locator('.toast:has-text("Bablu joined")').count()) > 0, 3000));
await b.keyboard.press('KeyT');
await b.waitForTimeout(250);
check('guest sees no remove or convoy buttons', (await b.locator('.people .chip').count()) === 0 && (await b.locator('[data-action=start-convoy]').count()) === 0 && (await text(b, '.sheet')).includes('The host starts the convoy: Asha'));
await b.keyboard.press('Escape');

// ---------- convoy ----------
await a.keyboard.press('KeyT');
await a.waitForTimeout(250);
check('host sees both drivers, with tags', (await a.locator('.people li').count()) === 2 && (await a.locator('.tag-host').count()) === 1 && (await a.locator('.people .chip').count()) === 1);
check('waiting passengers before the convoy', (await dbg(a)).waiting.length > 0);
await a.click('[data-action=start-convoy]');
check('countdown shows on both screens', (await waitFor(async () => (await a.locator('.countdown').count()) === 1, 2500)) && (await waitFor(async () => (await b.locator('.countdown').count()) === 1, 2500)));
check('starting the convoy closes the sheet', !(await sheetOpen(a)));
await a.screenshot({ path: out + 'rooms-countdown.png' });
await waitFor(async () => (await dbg(a)).convoy?.phase === 'on', 6000);
await a.waitForTimeout(600);
const ca = (await dbg(a)).convoy, cb = (await dbg(b)).convoy;
check('convoy is on for both, and both are in the group', ca?.phase === 'on' && cb?.phase === 'on' && ca.together && cb.together && ca.groupSize === 2, JSON.stringify(ca));
check('convoy card replaces the passenger card', (await text(a, '.card-convoy .card-name')) === '2 autos together' && (await a.locator('.card-empty').count()) === 0);
check('passengers leave the street and photo spots appear on the map', (await dbg(a)).waiting.length === 0 && (await a.evaluate(() => window.__aw.mapData().spots.length)) === 3);

// both drive east together, nose to tail, for a bit over 100 m
await a.keyboard.down('KeyW'); await b.keyboard.down('KeyW');
const paid = await waitFor(async () => (await dbg(a)).convoy?.coins > 0 && (await dbg(b)).convoy?.coins > 0, 22000);
await a.keyboard.up('KeyW'); await b.keyboard.up('KeyW');
await a.keyboard.down('KeyS'); await b.keyboard.down('KeyS'); await a.waitForTimeout(900); await a.keyboard.up('KeyS'); await b.keyboard.up('KeyS');
const pa = await dbg(a), pb = await dbg(b);
check('driving together pays both the convoy bonus', paid && pa.coins === 7 && pb.coins === 7, `A ₹${pa.coins}, B ₹${pb.coins}, ${pa.convoy?.metres} m together`);
await a.screenshot({ path: out + 'rooms-convoy.png' });

// the host drives off alone
await a.keyboard.down('KeyW');
const apart = await waitFor(async () => (await dbg(b)).convoy?.together === false, 15000);
await a.keyboard.up('KeyW');
await a.waitForTimeout(500);
check('an auto that drives off is shown as out of the group on both screens', apart && (await text(a, '.card-apart .card-name')) === 'Away from the group' && (await text(b, '.card-apart .card-name')) === 'Away from the group', await text(a, '.card-convoy .card-line'));
await a.screenshot({ path: out + 'rooms-apart.png' });
await a.keyboard.press('KeyT');
await a.waitForTimeout(250);
check('room sheet shows the running convoy', (await a.locator('.stats div').count()) === 4 && (await text(a, '.stats')).includes('Group photo'));
await a.screenshot({ path: out + 'rooms-sheet-convoy.png' });
await a.click('[data-action=end-convoy]');
check('ending the convoy gives everyone the summary', (await waitFor(async () => (await b.locator('.toast:has-text("Convoy over")').count()) > 0, 3000)) && (await text(b, '.toast:has-text("Convoy over")')).includes('₹7'), await text(b, '.toast:has-text("Convoy over")'));
await a.keyboard.press('Escape');
check('passengers come back after the convoy', await waitFor(async () => (await dbg(a)).waiting.length > 0 && (await dbg(a)).convoy === null, 5000));

// ---------- a third player is removed ----------
const c = await player('C');
await c.goto(BASE, { waitUntil: 'load' });
await c.click('[data-where=join]');
await c.fill('#room-code', `Aao yahan: ${BASE}?room=${code}`);
check('pasting a whole invite link into the code field works', (await c.inputValue('#room-code')) === code);
await c.fill('#driver-name', 'Chintu');
await c.waitForSelector('.code-good', { timeout: 5000 }).catch(() => {});
await c.click('button[type=submit]');
await inGame(c);
check('third player joined by code', (await dbg(c)).players === 3);
await a.keyboard.press('KeyT');
await a.waitForTimeout(250);
const row = a.locator('.people li:has-text("Chintu") .chip');
await row.click();
check('removing asks for a second press', (await row.textContent()) === 'Really remove?' && (await dbg(a)).players === 3);
await row.click();
check('removed player sees why they are out', await waitFor(async () => (await c.locator('#removed-title').count()) === 1, 4000));
await c.screenshot({ path: out + 'rooms-removed.png' });
check('room is back to two drivers', await waitFor(async () => (await dbg(a)).players === 2 && (await a.locator('.people li').count()) === 2, 3000));
await c.click('.sheet-narrow .btn-primary');
await c.waitForSelector('#driver-name', { timeout: 10000 });
check('removed player lands on the start screen without the room in the address', !new URL(c.url()).searchParams.has('room'), c.url());
await c.click('[data-where=join]');
await c.fill('#room-code', code);
await c.waitForSelector('.code-good', { timeout: 5000 }).catch(() => {});
await c.click('button[type=submit]');
await c.waitForSelector('.start-error', { timeout: 40000 }).catch(() => {});
check('removed player cannot rejoin that room', (await text(c, '.start-error')).includes('removed you'), await text(c, '.start-error'));
await c.context().close();

// ---------- host leaves, the guest takes over ----------
await a.keyboard.press('Escape');
await a.waitForTimeout(200);
await a.keyboard.press('Escape');
await a.click('[data-action=quit]');
await a.waitForSelector('#driver-name', { timeout: 10000 });
check('leaving a private room clears it from the address', !new URL(a.url()).searchParams.has('room'), a.url());
check('the guest becomes host and is told so', (await waitFor(async () => (await dbg(b)).isHost === true, 4000)) && (await waitFor(async () => (await b.locator('.toast:has-text("You are the host now")').count()) > 0, 3000)));
await a.context().close();
await b.context().close();

// ---------- the room sheet on a phone ----------
const m = await player('M', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
await m.goto(BASE, { waitUntil: 'load' });
await m.tap('[data-where=create]');
await m.screenshot({ path: out + 'rooms-m-landing.png' });
await m.fill('#driver-name', 'Chhotu');
await m.tap('button[type=submit]');
await inGame(m);
await m.screenshot({ path: out + 'rooms-m-sheet.png' });
const plate = await m.locator('.plate').boundingBox();
const closeBtn = m.locator('.sheet-foot button');
await closeBtn.scrollIntoViewIfNeeded();
await closeBtn.tap();
await m.waitForTimeout(250);
check('phone: room sheet fits and closes by touch', !!plate && plate.x >= 0 && plate.x + plate.width <= 844 && !(await sheetOpen(m)), plate ? `plate ${Math.round(plate.width)} px wide` : 'no plate');
await m.tap('.icon-btn-room');
await m.waitForTimeout(250);
check('phone: Room button opens the sheet', await sheetOpen(m));
await m.context().close();

console.log('\nconsole problems:', problems.length ? '\n' + problems.join('\n') : 'none');
console.log(fails ? `\n${fails} ROOM CHECK(S) FAILED` : '\nALL ROOM CHECKS PASSED');
await browser.close();
process.exit(fails || problems.length ? 1 : 0);
