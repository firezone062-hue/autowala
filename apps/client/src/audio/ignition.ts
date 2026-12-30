import clipUrl from './samples/auto-start.mp3';

/**
 * The one recorded sound in the game: a real auto-rickshaw being started, idling, revving and
 * pulling away (about 10 s, cut from a longer field recording). It plays when the player presses
 * the start button and covers the loading that follows.
 */
export const IGNITION = {
  /** Seconds skipped at the head of the file: an MP3 cut from a longer one may decode its first frames badly. */
  lead: 0.1,
  /** Level on the vehicle bus. The recording peaks near full scale when the engine revs. */
  level: 0.7,
  /** The starter and the engine catching are always heard, even if the game is ready sooner. */
  minHeard: 2.4,
  /** How long the recording takes to make way for the synthesised engine once the game is on screen. */
  crossfade: 1.6,
  /** The end of the recording (the auto driving off) fades out over this long. */
  tail: 2.5,
} as const;

let bytes: Promise<ArrayBuffer | null> | null = null;

/** Starts the download. Called when the page loads, so the sound is there by the time start is pressed. */
export function preloadIgnition(): Promise<ArrayBuffer | null> {
  bytes ??= fetch(clipUrl)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  return bytes;
}

/** The decoded recording, or null if it could not be fetched or this browser cannot decode it. */
export async function loadIgnition(ctx: BaseAudioContext): Promise<AudioBuffer | null> {
  const data = await preloadIgnition();
  if (!data) return null;
  try {
    // Decoding takes the bytes away, so it gets a copy: a second start (after an error) decodes again.
    return await ctx.decodeAudioData(data.slice(0));
  } catch {
    return null;
  }
}
