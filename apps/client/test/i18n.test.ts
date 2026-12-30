import { describe, expect, it } from 'vitest';
import { PERSONALITIES, PERSONALITY_IDS, PHOTO_SPOTS, getCity, type DropNote, type LineMoment } from '@autowala/shared';
import { bn } from '../src/i18n/bn.ts';
import { en, type Strings } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { hinglish } from '../src/i18n/hinglish.ts';
import { DEFAULT_LANG, LANGS, type Lang } from '../src/i18n/lang.ts';
import { LINES, localLine } from '../src/i18n/lines/index.ts';

const STRINGS: Record<Lang, Strings> = { en, hinglish, hi, bn };
const MOMENTS = Object.keys(PERSONALITIES.jaldi.lines) as LineMoment[];
const LATIN = /[A-Za-z]/;

/** Every text in a dictionary, with each function called on sample values: [path, text]. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (typeof node === 'function') {
    if (path === 'note' || path === 'place') return []; // checked on their own below
    const sample = path === 'room.pitch' ? [{ link: 45, every: 200, two: 12, eight: 30, spots: 3, photo: 25 }] : ['Asha', 3, 8];
    return [[path, String((node as (...a: unknown[]) => unknown)(...sample))]];
  }
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
}

describe('languages', () => {
  it('offers English, Hinglish, Hindi and Bangla, with English first and the default', () => {
    expect(LANGS.map((l) => l.id)).toEqual(['en', 'hinglish', 'hi', 'bn']);
    expect(DEFAULT_LANG).toBe('en');
  });

  it('every language has every text, and none comes out empty or broken', () => {
    const wanted = texts(en).map(([path]) => path);
    for (const l of LANGS) {
      const got = texts(STRINGS[l.id]);
      expect(got.map(([path]) => path), l.id).toEqual(wanted);
      for (const [path, text] of got) {
        expect(text.trim(), `${l.id} ${path}`).not.toBe('');
        expect(text, `${l.id} ${path}`).not.toMatch(/undefined|NaN|\[object/);
      }
    }
  });

  it('words every ride verdict in every language', () => {
    const notes: DropNote[] = [
      ...(['early', 'onTime', 'sleptThrough', 'thrill', 'okFun', 'dull', 'fullMeter', 'lostPatience', 'noReroute', 'noSnack', 'oneSnack', 'twoSnacks'] as const).map((id) => ({ id })),
      { id: 'late', seconds: 7 },
      { id: 'woke', times: 2 },
      { id: 'haggled', meter: 120, paid: 96 },
      { id: 'rerouted', times: 1 },
    ];
    for (const l of LANGS) {
      const said = notes.map((n) => STRINGS[l.id].note(n));
      for (const text of said) expect(text, l.id).toMatch(/\S/);
      expect(new Set(said).size, l.id).toBe(notes.length);
    }
    expect(en.note({ id: 'late', seconds: 7 })).toBe('7 seconds late.');
    expect(hinglish.note({ id: 'haggled', meter: 120, paid: 96 })).toBe('Meter ₹120 tha, ₹96 mein maan gaye.');
  });

  it('Hinglish keeps the wording the game was written in', () => {
    for (const id of PERSONALITY_IDS) {
      const p = PERSONALITIES[id];
      expect(hinglish.passengers[id]).toEqual({ name: p.name, title: p.title, meter: p.meterLabel, hint: p.hint, tip: p.tip });
    }
  });
});

describe('place names', () => {
  const city = getCity();
  const names = new Set<string>([city.name, ...city.lines.map((l) => l.name), ...city.stalls.map((s) => s.name), ...city.pickups.map((p) => p.label), ...PHOTO_SPOTS.map((s) => s.label)]);

  it('English and Hinglish show them as they are', () => {
    for (const name of names) {
      expect(en.place(name)).toBe(name);
      expect(hinglish.place(name)).toBe(name);
    }
  });

  it('Hindi and Bangla have every road, stall, destination and photo spot in their own script', () => {
    for (const name of names) {
      expect(hi.place(name), name).not.toMatch(LATIN);
      expect(bn.place(name), name).not.toMatch(LATIN);
    }
    expect(hi.place('Sharma Ji Chai Corner, Station Road')).toBe('शर्मा जी चाय कॉर्नर, स्टेशन रोड');
    expect(bn.place('Ghanta Ghar, Tram Line Road')).toBe('ঘণ্টা ঘর, ট্রাম লাইন রোড');
  });

  it('a name it does not know is left alone', () => {
    expect(hi.place('Naya Chowk')).toBe('Naya Chowk');
  });
});

describe('passenger lines', () => {
  it('the server never has two identical lines in one pool, so a line identifies its position', () => {
    for (const id of PERSONALITY_IDS) for (const m of MOMENTS) expect(new Set(PERSONALITIES[id].lines[m]).size, `${id} ${m}`).toBe(PERSONALITIES[id].lines[m].length);
  });

  it('every other language has the same number of lines in every pool', () => {
    for (const [lang, lines] of Object.entries(LINES)) {
      for (const id of PERSONALITY_IDS) {
        for (const m of MOMENTS) {
          expect(lines[id][m].length, `${lang} ${id} ${m}`).toBe(PERSONALITIES[id].lines[m].length);
          for (const line of lines[id][m]) expect(line.trim(), `${lang} ${id} ${m}`).not.toBe('');
        }
      }
    }
  });

  it('Hindi and Bangla lines are in their own script (only the sleeping "Zzz" stays Latin)', () => {
    for (const lang of ['hi', 'bn'] as const) {
      for (const id of PERSONALITY_IDS) for (const m of MOMENTS) for (const line of LINES[lang]![id][m]) expect(line.replace(/Zzz+/gi, ''), `${lang} ${id} ${m}`).not.toMatch(LATIN);
    }
  });

  it('shows the line at the same position as the one the server picked', () => {
    const sent = PERSONALITIES.chacha.lines.special[2]!;
    expect(localLine('en', 'chacha', 'special', sent)).toBe(LINES.en!.chacha.special[2]);
    expect(localLine('hi', 'chacha', 'special', sent)).toBe(LINES.hi!.chacha.special[2]);
    expect(localLine('bn', 'chacha', 'special', sent)).toBe(LINES.bn!.chacha.special[2]);
    expect(localLine('hinglish', 'chacha', 'special', sent)).toBe(sent);
  });

  it('shows a line it does not know as it arrived', () => {
    expect(localLine('bn', 'pinky', 'greet', 'Naya line!')).toBe('Naya line!');
    // the right words in the wrong pool are not this pool's line
    expect(localLine('en', 'pinky', 'bump', PERSONALITIES.pinky.lines.greet[0]!)).toBe(PERSONALITIES.pinky.lines.greet[0]);
  });
});
