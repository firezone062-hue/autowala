import type { Lang } from '../i18n/lang.ts';

/**
 * Reaction clips: short recorded lines that answer something that just happened in the game
 * (a crash, a pickup, a bad ride).
 *
 * The clips are a local sound pack, not part of the game. `tools/memes/prepare.mjs` builds the
 * pack into `public/memes/` from files on the developer's own disk, and that folder is not in
 * version control. Without it the game sounds exactly as it did before. Clips are known here
 * only by number: what is said in them is never written into the source.
 */

/**
 * What can set a clip off. `pickup.<passenger>` falls back to `pickup`. `drive` is not a moment:
 * it comes round every so often while the auto is moving, so the road is never without a voice.
 */
export const MEME_EVENTS = [
  'crash',
  'reset',
  'cheat',
  'pickup',
  'pickup.jaldi',
  'pickup.neend',
  'pickup.pinky',
  'pickup.molbhav',
  'pickup.chacha',
  'pickup.bhukkad',
  'dropGreat',
  'dropBad',
  'haggled',
  'late',
  'dull',
  'woke',
  'reroute',
  'snack',
  'joined',
  'denied',
  'convoyStart',
  'photo',
  'drive',
] as const;

export type MemeEvent = (typeof MEME_EVENTS)[number];

export interface MemeClip {
  id: string;
  file: string;
  /** The language spoken in the clip. */
  lang: 'hi' | 'bn';
  events: MemeEvent[];
  /** How long it plays. */
  seconds: number;
  /** Seconds skipped at the head of the file (see ignition.ts for why). */
  skip: number;
  /** Brings every clip to about the same loudness. */
  gain: number;
}

export const MEME = {
  /** Quiet time after a clip before the next may start, in seconds. A reaction to everything is noise. */
  gap: 6,
  /** A clip does not come back while it is among the last this many played, if another fits. */
  recent: 4,
  /** Level of a clip on its bus, on top of the clip's own gain. */
  level: 0.9,
  /** Fade at each end of a clip, in seconds: clips are cut from longer recordings. */
  fade: 0.06,
  /** Passenger babble drops to this share of its level while a clip plays. */
  duck: 0.3,
  /** A clip whose sound was not ready this many seconds after its moment is not played at all. */
  late: 0.8,
  /** Speed lost in one physics step (m/s) that counts as a crash worth a reaction. */
  crashImpact: 5,
  /** The auto counts as driving along above this speed, in m/s. */
  driveSpeed: 3,
  /** Seconds of driving before the first `drive` clip, and between one and the next (a range). */
  driveFirst: 8,
  driveEvery: [14, 24],
  /** Seconds of driving before trying again when another clip was in the way. */
  driveRetry: 2,
  /** Decoded clips kept in memory. The rest are decoded again when they next play. */
  keep: 8,
} as const;

/** How likely each kind of moment is to get a clip, when one is free to play. */
const CHANCE: Record<string, number> = {
  crash: 0.45,
  reset: 0.5,
  cheat: 1,
  pickup: 0.6,
  dropGreat: 0.85,
  dropBad: 0.85,
  haggled: 0.9,
  late: 0.85,
  dull: 0.85,
  woke: 0.75,
  reroute: 0.6,
  snack: 0.4,
  joined: 0.5,
  denied: 0.7,
  convoyStart: 1,
  photo: 0.8,
  drive: 1,
};

const base = (event: MemeEvent): string => event.split('.')[0];

export function memeChance(event: MemeEvent): number {
  return CHANCE[base(event)] ?? 0;
}

const KNOWN = new Set<string>(MEME_EVENTS);
const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);

/** Reads `manifest.json`. Anything that is not a clip this game can play is left out. */
export function parseManifest(json: unknown): MemeClip[] {
  const list = (json as { clips?: unknown } | null)?.clips;
  if (!Array.isArray(list)) return [];
  const clips: MemeClip[] = [];
  const seen = new Set<string>();
  for (const raw of list as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object') continue;
    const { id, file, lang } = raw;
    // A plain file name only: the manifest must not be able to point anywhere else.
    if (typeof id !== 'string' || typeof file !== 'string' || !/^m\d{2,3}\.mp3$/.test(file) || seen.has(id)) continue;
    if (lang !== 'hi' && lang !== 'bn') continue;
    const events = Array.isArray(raw.events) ? (raw.events.filter((e) => typeof e === 'string' && KNOWN.has(e)) as MemeEvent[]) : [];
    const seconds = num(raw.seconds, 0.3, 12);
    const skip = num(raw.skip, 0, 1);
    const gain = num(raw.gain, 0.05, 16);
    if (!events.length || seconds === null || skip === null || gain === null) continue;
    seen.add(id);
    clips.push({ id, file, lang, events, seconds, skip, gain });
  }
  return clips;
}

/** Bangla players get Bangla clips first; everyone else gets Hindi first. */
export function memeLang(lang: Lang): 'hi' | 'bn' {
  return lang === 'bn' ? 'bn' : 'hi';
}

/**
 * Chooses a clip for an event, or null if the pack has none.
 * A clip made for that exact moment beats a general one; then the player's language beats the
 * other one; then a clip not heard lately beats a recent one.
 */
export function pickMeme(clips: readonly MemeClip[], event: MemeEvent, lang: Lang, recent: readonly string[] = [], random: () => number = Math.random): MemeClip | null {
  let pool = clips.filter((c) => c.events.includes(event));
  const general = base(event) as MemeEvent;
  if (!pool.length && general !== event) pool = clips.filter((c) => c.events.includes(general));
  if (!pool.length) return null;
  const want = memeLang(lang);
  const own = pool.filter((c) => c.lang === want);
  if (own.length) pool = own;
  const fresh = pool.filter((c) => !recent.includes(c.id));
  if (fresh.length) pool = fresh;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export interface MemeStats {
  /** Clips in the pack. 0: there is no pack. */
  clips: number;
  played: number;
  last: { id: string; event: MemeEvent; lang: 'hi' | 'bn' } | null;
  playing: boolean;
}

/** Loads the pack and plays its clips, one at a time. */
export class MemeBox {
  private clips: MemeClip[] = [];
  private readonly bytes = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly recent: string[] = [];
  /** No clip starts before this time on the audio clock. */
  private quietUntil = 0;
  private playingUntil = 0;
  private played = 0;
  private last: MemeStats['last'] = null;
  private dead = false;

  /**
   * @param out where clips go (the meme bus)
   * @param onPlay told when a clip will sound, so other voices can make room
   * @param folder URL of the pack folder, with its closing slash
   */
  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly onPlay: (from: number, until: number) => void,
    private readonly folder: string,
    private readonly random: () => number = Math.random,
  ) {}

  /** Fetches the list of clips. Resolves to how many there are: 0 when there is no pack. */
  async load(): Promise<number> {
    try {
      const r = await fetch(`${this.folder}manifest.json`, { cache: 'no-cache' });
      // A server that answers every unknown path with the page itself still says 200.
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return 0;
      this.clips = parseManifest(await r.json());
    } catch {
      this.clips = [];
    }
    void this.prefetch();
    return this.clips.length;
  }

  /** Brings the files in one after another, so a clip's moment does not have to wait for the network. */
  private async prefetch(): Promise<void> {
    for (const clip of this.clips) {
      if (this.dead) return;
      await this.fetchBytes(clip);
    }
  }

  private fetchBytes(clip: MemeClip): Promise<ArrayBuffer | null> {
    let p = this.bytes.get(clip.id);
    if (!p) {
      p = fetch(this.folder + clip.file)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
      this.bytes.set(clip.id, p);
    }
    return p;
  }

  private async decoded(clip: MemeClip): Promise<AudioBuffer | null> {
    const have = this.buffers.get(clip.id);
    if (have) {
      // moved to the end: the map's order is how recently each was used
      this.buffers.delete(clip.id);
      this.buffers.set(clip.id, have);
      return have;
    }
    const data = await this.fetchBytes(clip);
    if (!data) return null;
    try {
      const buffer = await this.ctx.decodeAudioData(data.slice(0));
      this.buffers.set(clip.id, buffer);
      for (const id of this.buffers.keys()) {
        if (this.buffers.size <= MEME.keep) break;
        this.buffers.delete(id);
      }
      return buffer;
    } catch {
      return null;
    }
  }

  /**
   * Something happened. Plays a clip for it `delay` seconds from now, unless another clip is
   * sounding or has just finished, the dice say no, or the pack has nothing for this event.
   * Returns the id of the clip chosen, or null. `sure` skips the dice.
   */
  play(event: MemeEvent, lang: Lang, delay = 0, sure = false): string | null {
    if (this.dead || !this.clips.length) return null;
    const at = this.ctx.currentTime + Math.max(0, delay);
    if (at < this.quietUntil) return null;
    if (!sure && this.random() >= memeChance(event)) return null;
    const clip = pickMeme(this.clips, event, lang, this.recent, this.random);
    if (!clip) return null;
    // Booked now, before the sound is decoded: two things at the same moment must not both speak.
    const booked = at + clip.seconds + MEME.gap;
    this.quietUntil = booked;
    this.recent.push(clip.id);
    if (this.recent.length > MEME.recent) this.recent.shift();
    void this.decoded(clip).then((buffer) => {
      const now = this.ctx.currentTime;
      if (this.dead || !buffer || now > at + MEME.late) {
        // nothing sounded: give the time back
        if (this.quietUntil === booked) this.quietUntil = now;
        return;
      }
      this.start(clip, buffer, Math.max(at, now), event);
    });
    return clip.id;
  }

  private start(clip: MemeClip, buffer: AudioBuffer, at: number, event: MemeEvent): void {
    const seconds = Math.min(clip.seconds, buffer.duration - clip.skip);
    if (seconds <= 0.1) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const shape = this.ctx.createGain();
    const level = clip.gain * MEME.level;
    const end = at + seconds;
    shape.gain.setValueAtTime(0, at);
    shape.gain.linearRampToValueAtTime(level, at + MEME.fade);
    shape.gain.setValueAtTime(level, end - MEME.fade);
    shape.gain.linearRampToValueAtTime(0, end);
    src.connect(shape).connect(this.out);
    src.addEventListener('ended', () => shape.disconnect());
    src.start(at, clip.skip, seconds);
    this.playingUntil = end;
    this.quietUntil = end + MEME.gap;
    this.played++;
    this.last = { id: clip.id, event, lang: clip.lang };
    this.onPlay(at, end);
  }

  stats(): MemeStats {
    return { clips: this.clips.length, played: this.played, last: this.last, playing: this.ctx.currentTime < this.playingUntil };
  }

  /** For tests: the next clip may start at once. */
  clearGap(): void {
    this.quietUntil = Math.min(this.quietUntil, Math.max(this.playingUntil, this.ctx.currentTime));
  }

  dispose(): void {
    this.dead = true;
    this.buffers.clear();
    this.bytes.clear();
  }
}
