import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PERSONALITY_IDS } from '@autowala/shared';
import { MEME_EVENTS, memeChance, memeLang, parseManifest, pickMeme, type MemeClip, type MemeEvent } from '../src/audio/memes.ts';

const clip = (id: string, lang: 'hi' | 'bn', ...events: MemeEvent[]): MemeClip => ({ id, file: `${id}.mp3`, lang, events, seconds: 3, skip: 0.1, gain: 1 });

const PACK = [
  clip('m01', 'hi', 'crash'),
  clip('m02', 'hi', 'crash', 'reset'),
  clip('m03', 'hi', 'crash'),
  clip('m04', 'bn', 'crash'),
  clip('m05', 'hi', 'pickup.jaldi'),
  clip('m06', 'bn', 'pickup'),
  clip('m07', 'bn', 'joined'),
];

describe('reaction clips: which clip plays', () => {
  it('every event has a chance between 0 and 1, and every passenger has a pickup event', () => {
    for (const e of MEME_EVENTS) {
      expect(memeChance(e), e).toBeGreaterThan(0);
      expect(memeChance(e), e).toBeLessThanOrEqual(1);
    }
    for (const p of PERSONALITY_IDS) expect(MEME_EVENTS).toContain(`pickup.${p}`);
  });

  it('Bangla players get Bangla clips first, everyone else Hindi first', () => {
    expect(memeLang('bn')).toBe('bn');
    for (const lang of ['en', 'hinglish', 'hi'] as const) expect(memeLang(lang)).toBe('hi');
    for (let i = 0; i < 20; i++) {
      expect(pickMeme(PACK, 'crash', 'bn', [], () => i / 20)?.id).toBe('m04');
      expect(pickMeme(PACK, 'crash', 'en', [], () => i / 20)?.lang).toBe('hi');
    }
  });

  it('falls back to the other language when the player\'s own has no clip for the moment', () => {
    expect(pickMeme(PACK, 'reset', 'bn')?.id).toBe('m02');
    expect(pickMeme(PACK, 'joined', 'en')?.id).toBe('m07');
  });

  it('a clip for that passenger beats a general pickup clip; other passengers get the general one', () => {
    expect(pickMeme(PACK, 'pickup.jaldi', 'bn')?.id).toBe('m05');
    expect(pickMeme(PACK, 'pickup.pinky', 'en')?.id).toBe('m06');
  });

  it('does not repeat a recent clip while another one fits', () => {
    for (let i = 0; i < 20; i++) expect(pickMeme(PACK, 'crash', 'hi', ['m01', 'm03'], () => i / 20)?.id).toBe('m02');
    // all three were heard lately: one of them plays anyway
    expect(pickMeme(PACK, 'crash', 'hi', ['m01', 'm02', 'm03'], () => 0.99)?.id).toBe('m03');
  });

  it('reaches every clip that fits, and gives nothing for a moment the pack does not cover', () => {
    const got = new Set<string>();
    for (let i = 0; i < 30; i++) got.add(pickMeme(PACK, 'crash', 'hi', [], () => i / 30)!.id);
    expect([...got].sort()).toEqual(['m01', 'm02', 'm03']);
    expect(pickMeme(PACK, 'photo', 'en')).toBeNull();
    expect(pickMeme([], 'crash', 'en')).toBeNull();
    // a random source that returns exactly 1 must not run off the end of the list
    expect(pickMeme(PACK, 'crash', 'hi', [], () => 1)?.id).toBe('m03');
  });
});

describe('reaction clips: reading the manifest', () => {
  const good = { id: 'm01', file: 'm01.mp3', lang: 'hi', events: ['crash'], seconds: 4.2, skip: 0.1, gain: 1.5 };

  it('reads a clip and ignores what it does not know', () => {
    expect(parseManifest({ clips: [{ ...good, blind: true, extra: 1 }] })).toEqual([good]);
    expect(parseManifest({ clips: [{ ...good, events: ['crash', 'no-such-event'] }] })[0].events).toEqual(['crash']);
  });

  it('gives no clips for anything that is not a manifest', () => {
    for (const bad of [null, undefined, 'text', 7, [], {}, { clips: 'x' }, { clips: [null, 3, 'm01'] }]) expect(parseManifest(bad)).toEqual([]);
  });

  it('leaves out a clip with a file outside the pack, an unknown language, no events or impossible numbers', () => {
    const bad = [
      { ...good, file: '../secret.mp3' },
      { ...good, file: 'https://example.com/m01.mp3' },
      { ...good, file: 'sub/m01.mp3' },
      { ...good, lang: 'en' },
      { ...good, events: [] },
      { ...good, events: ['nothing'] },
      { ...good, seconds: 0 },
      { ...good, seconds: 600 },
      { ...good, seconds: '4' },
      { ...good, skip: -1 },
      { ...good, gain: 0 },
      { ...good, gain: 400 },
      { ...good, gain: Number.NaN },
    ];
    expect(parseManifest({ clips: bad })).toEqual([]);
    // one bad entry does not take the good ones with it, and a repeated id counts once
    expect(parseManifest({ clips: [bad[0], good, good] })).toEqual([good]);
  });
});

describe('reaction clips: the pack description in tools/memes', () => {
  const pack = JSON.parse(readFileSync(new URL('../../../tools/memes/pack.json', import.meta.url), 'utf8')) as { cap: number; clips: { n: number; lang: string; events: string[] }[] };

  it('names only events the game knows, and no clip twice', () => {
    const known = new Set<string>(MEME_EVENTS);
    const seen = new Set<number>();
    for (const c of pack.clips) {
      expect(seen.has(c.n), `clip ${c.n} twice`).toBe(false);
      seen.add(c.n);
      expect(['hi', 'bn']).toContain(c.lang);
      expect(c.events.length, `clip ${c.n}`).toBeGreaterThan(0);
      for (const e of c.events) expect(known.has(e), `clip ${c.n}: ${e}`).toBe(true);
    }
    expect(pack.cap).toBeGreaterThan(1);
  });

  it('covers every kind of moment in the game for a Hindi-first and a Bangla-first player', () => {
    const clips = pack.clips.map((c) => clip(`m${String(c.n).padStart(2, '0')}`, c.lang as 'hi' | 'bn', ...(c.events as MemeEvent[])));
    for (const e of MEME_EVENTS) for (const lang of ['en', 'bn'] as const) expect(pickMeme(clips, e, lang), `${e} for ${lang}`).not.toBeNull();
  });
});
