// Shared set-up for the browser tests: finds a Chromium-based browser already on this machine.
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const CANDIDATES = [
  process.env.BROWSER_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
].filter(Boolean);

/** Where the game is served. `npm run build && npm start` serves it on port 2567. */
export const BASE = process.env.BASE ?? 'http://localhost:2567/';

export const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

export async function launch() {
  const executablePath = CANDIDATES.find((p) => existsSync(p));
  if (!executablePath) {
    console.error('No Chrome, Brave, Edge or Chromium found. Set BROWSER_PATH to the browser executable.');
    process.exit(2);
  }
  return chromium.launch({
    executablePath,
    headless: !process.env.HEADED,
    args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
}

export async function assertServerUp() {
  try {
    const res = await fetch(new URL('health', BASE));
    if (!res.ok) throw new Error(String(res.status));
  } catch {
    console.error(`Nothing answers at ${BASE}. Run "npm run build" and "npm start" first (or set BASE).`);
    process.exit(2);
  }
}
