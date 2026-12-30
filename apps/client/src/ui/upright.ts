/**
 * A phone, not a tablet: a touch device whose page is at most 600 px on its short side.
 * The page is measured, not the screen: it is what the layouts go by, and a browser that
 * imitates a phone (as the tests do) reports the computer's monitor as its screen.
 */
export function isPhone(): boolean {
  return window.matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth, window.innerHeight) <= 600;
}

type Lockable = ScreenOrientation & { lock?: (orientation: 'portrait') => Promise<void> };

/**
 * On a phone: go full screen and ask the browser to keep the game upright.
 *
 * Browsers only allow this from inside a tap, and only lock the screen while the page is full
 * screen. Android browsers do both. An iPhone lets a web page do neither, so there the call does
 * nothing and the layout simply follows the phone as it is turned. Leaving full screen (the back
 * gesture) releases the lock again; that is the browser's rule.
 */
export async function holdUpright(): Promise<'upright' | 'fullscreen' | 'no'> {
  if (!isPhone()) return 'no';
  const page = document.documentElement;
  try {
    if (!document.fullscreenElement) {
      if (!page.requestFullscreen) return 'no';
      await page.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch {
    return 'no';
  }
  try {
    const orientation = window.screen.orientation as Lockable | undefined;
    if (!orientation?.lock) return 'fullscreen';
    await orientation.lock('portrait');
    return 'upright';
  } catch {
    return 'fullscreen';
  }
}
