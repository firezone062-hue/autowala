import type { LineMoment, PersonalityId } from '@autowala/shared';
import { fade, type Synth } from './synth.ts';

/**
 * Passenger voices. Nobody is recorded and nothing is read aloud: a line is "spoken" as
 * wordless babble, one short pitched syllable for each syllable of the subtitle, shaped by
 * two vowel filters. The subtitle carries the words; the babble carries who is talking and
 * how they feel.
 */

/** Nothing a passenger says may run longer than this, in seconds. */
const MAX_SECONDS = 2.4;
/** Overall loudness of all voices before the voice bus. */
const LEVEL = 0.85;

/** A snore is all low rumble and breath, which measures loud. This keeps it under his talking voice. */
const SNORE_GAIN = 0.7;

type Shape = 'flat' | 'droop' | 'bounce' | 'singsong' | 'waver' | 'round';

interface VoiceSpec {
  /** Resting pitch, Hz. */
  base: number;
  /** How far the melody wanders, in semitones. */
  range: number;
  /** Syllables per second. */
  rate: number;
  /** Part of each syllable's time that sounds: low is clipped, near 1 is slurred. */
  gate: number;
  wave: OscillatorType;
  /** A second oscillator at `ratio2` times the pitch, mixed in at `mix2`, for body or brightness. */
  wave2: OscillatorType;
  ratio2: number;
  mix2: number;
  /** Scales the vowel resonances: above 1 is a smaller, younger head. */
  head: number;
  /** Sharpness of the vowel resonances. */
  q: number;
  /** Low-pass over the whole voice, Hz: low is round and soft, high is bright. */
  top: number;
  /** Level of a fixed resonance near 1 kHz that makes a voice nasal. */
  nasal: number;
  /** Noise mixed into every syllable. */
  breath: number;
  /** Vibrato speed in Hz and depth as a fraction of the pitch. Zero depth is a steady voice. */
  vibHz: number;
  vib: number;
  /** Semitones each syllable slides while it sounds. Negative droops. */
  slide: number;
  /** Chance of a hesitant gap after a word. */
  pause: number;
  shape: Shape;
  /** Trim that puts an ordinary line from every voice at about the same peak level. */
  gain: number;
}

const VOICES: Record<PersonalityId, VoiceSpec> = {
  // always late: fast, clipped, a little shrill
  jaldi: { base: 240, range: 4, rate: 8.6, gate: 0.58, wave: 'sawtooth', wave2: 'square', ratio2: 1.004, mix2: 0.35, head: 1.08, q: 6, top: 5000, nasal: 0, breath: 0.04, vibHz: 0, vib: 0, slide: 0.5, pause: 0, shape: 'flat', gain: 0.6 },
  // half asleep: slow, low, breathy, every syllable sagging
  neend: { base: 108, range: 3, rate: 3.3, gate: 0.96, wave: 'triangle', wave2: 'sawtooth', ratio2: 1, mix2: 0.3, head: 0.9, q: 3.5, top: 1800, nasal: 0, breath: 0.3, vibHz: 0, vib: 0, slide: -2.5, pause: 0.12, shape: 'droop', gain: 1.2 },
  // thrill seeker: high, bouncy, big jumps
  pinky: { base: 430, range: 10, rate: 7, gate: 0.7, wave: 'triangle', wave2: 'square', ratio2: 2, mix2: 0.3, head: 1.35, q: 5, top: 7000, nasal: 0, breath: 0.03, vibHz: 7, vib: 0.012, slide: 1.5, pause: 0, shape: 'bounce', gain: 0.47 },
  // the haggler: nasal, up and down like a price going back and forth
  molbhav: { base: 200, range: 7, rate: 5.6, gate: 0.84, wave: 'sawtooth', wave2: 'sawtooth', ratio2: 1.007, mix2: 0.5, head: 1, q: 8, top: 4200, nasal: 0.9, breath: 0.03, vibHz: 0, vib: 0, slide: 0, pause: 0, shape: 'singsong', gain: 0.58 },
  // confused uncle: low-mid, wavering, stops to think
  chacha: { base: 152, range: 4, rate: 4.3, gate: 0.76, wave: 'sawtooth', wave2: 'triangle', ratio2: 1, mix2: 0.5, head: 0.95, q: 5, top: 3200, nasal: 0.15, breath: 0.1, vibHz: 5.5, vib: 0.035, slide: -0.8, pause: 0.28, shape: 'waver', gain: 0.67 },
  // the snacker: round, low-mid, in no hurry
  bhukkad: { base: 128, range: 4, rate: 4.8, gate: 0.88, wave: 'triangle', wave2: 'sawtooth', ratio2: 1, mix2: 0.28, head: 0.86, q: 3.5, top: 1500, nasal: 0, breath: 0.05, vibHz: 0, vib: 0, slide: -0.5, pause: 0, shape: 'round', gain: 1.2 },
};

interface Mood {
  /** Multiplies the speaking rate and the loudness. */
  rate: number;
  gain: number;
  /** Semitones added to the whole line. */
  lift: number;
  /** Semitones the line climbs (or falls) from its first syllable to its last. */
  trend: number;
  /** Extra slide inside each syllable, semitones. */
  glide: number;
  /** Multiplies the voice's melodic range. */
  range: number;
  /** Semitones of extra hop between alternate syllables. */
  bounce: number;
  /** Most syllables voiced. */
  max: number;
}

const NEUTRAL: Mood = { rate: 1, gain: 1, lift: 0, trend: -1, glide: 0, range: 1, bounce: 0, max: 14 };

const MOODS: Record<LineMoment, Mood> = {
  greet: { ...NEUTRAL, lift: 1, trend: 0 },
  mid: NEUTRAL,
  happy: { rate: 1.1, gain: 1.1, lift: 2, trend: 5, glide: 1, range: 1.2, bounce: 2, max: 14 },
  arriveGood: { rate: 1.12, gain: 1.15, lift: 2, trend: 6, glide: 1.2, range: 1.3, bounce: 2.5, max: 14 },
  upset: { rate: 0.92, gain: 1.05, lift: 1, trend: -6, glide: -2, range: 0.8, bounce: 0, max: 14 },
  arriveBad: { rate: 0.68, gain: 0.9, lift: -1, trend: -7, glide: -2.5, range: 0.6, bounce: 0, max: 10 },
  // a startled yelp: two or three quick syllables going up, louder than talk
  bump: { rate: 1.7, gain: 1.5, lift: 5, trend: 7, glide: 3, range: 0.4, bounce: 0, max: 3 },
  // each passenger's signature moment: their most animated delivery
  special: { rate: 1.18, gain: 1.25, lift: 3, trend: 2, glide: 0.5, range: 1.6, bounce: 1.5, max: 14 },
};

/** First and second resonance of each vowel, Hz, for a middling adult voice. */
const VOWELS: Record<string, readonly [number, number]> = {
  a: [730, 1150],
  e: [530, 1840],
  i: [290, 2250],
  o: [560, 860],
  u: [320, 870],
};

/** One sounding piece of a line: a syllable, or one breath of a snore. Times are from the line's start. */
export interface Seg {
  t: number;
  /** How long it sounds. */
  on: number;
  /** Pitch at the start and at the end, Hz. */
  f0: number;
  f1: number;
  peak: number;
  v1: number;
  v2: number;
  /** Level of noise under the syllable, and of a short noise tick at its start (a consonant). */
  breath: number;
  cons: number;
  /** Depth of the rattle that turns a low hum into a snore, 0..1. */
  flutter: number;
}

interface Utterance {
  out: GainNode;
  /** The fixed gain of `out`, so a cut can fade from a known value. */
  level: number;
  sources: AudioScheduledSourceNode[];
  end: number;
}

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Small seeded generator: the same line must sound the same every time it is said. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Syllable {
  vowel: string;
  /** Pause after it, in syllable lengths: short between words, longer at punctuation. */
  gap: number;
}

/** One syllable for each group of vowels, so the babble follows the rhythm and vowels of the subtitle. */
function syllablesOf(text: string): Syllable[] {
  const out: Syllable[] = [];
  for (const word of text.split(/\s+/)) {
    const groups = word.match(/[aeiou]+/gi);
    if (groups) for (const g of groups) out.push({ vowel: g[0].toLowerCase(), gap: 0 });
    else if (/[a-z]/i.test(word)) out.push({ vowel: 'u', gap: 0 }); // "Hmm", "Zzz"
    const last = out[out.length - 1];
    if (last) last.gap += /[.!?…]\W*$/.test(word) ? 1.3 : /[,;:—–-]\W*$/.test(word) ? 0.8 : 0.3;
  }
  return out;
}

/** Where a syllable sits in the voice's melody, about -0.5..0.5 of its range. */
function contour(shape: Shape, i: number, u: number, r: number): number {
  switch (shape) {
    case 'flat':
      return r * 0.35;
    case 'droop':
      return -0.5 * u + r * 0.15;
    case 'bounce':
      return (i % 2 ? 0.5 : -0.35) + r * 0.2;
    case 'singsong':
      return Math.sin(i * 1.3) * 0.5 + r * 0.08;
    case 'waver':
      return r * 0.5;
    case 'round':
      return Math.sin(u * Math.PI) * 0.3 + r * 0.2;
  }
}

function chatter(spec: VoiceSpec, mood: Mood, text: string, rand: () => number, yelp: boolean): Seg[] {
  const syl = syllablesOf(text);
  if (!syl.length) syl.push({ vowel: 'a', gap: 0 });
  // even "Haan!" gets two syllables: one blip does not read as speech
  if (syl.length < 2) syl.push({ vowel: syl[0].vowel, gap: 0 });
  const n = Math.min(syl.length, mood.max);
  const slot = 1 / (spec.rate * mood.rate);
  const asks = /\?\W*$/.test(text);
  const segs: Seg[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) : 0;
    const r = rand() * 2 - 1;
    const d = slot * (0.85 + 0.3 * rand());
    if (t + d > MAX_SECONDS) break;
    const semis = mood.lift + mood.trend * u + spec.range * mood.range * contour(spec.shape, i, u, r) + (i % 2 ? mood.bounce : -0.4 * mood.bounce);
    // the haggler's syllables lean toward where the tune goes next; the others slide their own way
    let slide = (spec.shape === 'singsong' ? 2.2 * Math.cos(i * 1.3) : spec.slide) + mood.glide;
    if (asks && i === n - 1) slide += 3;
    const f0 = spec.base * 2 ** (semis / 12);
    const v = VOWELS[syl[i].vowel] ?? VOWELS.a;
    const peak = 0.8 + 0.2 * rand();
    segs.push({ t, on: d * spec.gate, f0, f1: f0 * 2 ** (slide / 12), peak, v1: v[0] * spec.head, v2: v[1] * spec.head, breath: spec.breath * peak, cons: rand() < 0.55 ? 0.12 : 0, flutter: 0 });
    t += d;
    if (yelp) continue;
    t += syl[i].gap * slot * 0.5;
    // hesitations fall between words, never inside one
    if (syl[i].gap > 0 && rand() < spec.pause) t += slot * 1.5;
  }
  return segs;
}

/**
 * Neend Kumar asleep: long low glides with a rattle on the in-breath and a soft puff on the
 * out-breath, plus the odd mumble. Used for his `mid`, `happy` and `special` lines.
 */
function snore(spec: VoiceSpec, moment: LineMoment, rand: () => number): Seg[] {
  const k = 0.9 + 0.22 * rand(); // each line snores at its own pitch
  const segs: Seg[] = [];
  let t = 0;
  const add = (on: number, f0: number, f1: number, peak: number, vowel: string, breath: number, flutter: number): void => {
    const v = VOWELS[vowel];
    segs.push({ t, on, f0: f0 * k, f1: f1 * k, peak, v1: v[0] * spec.head, v2: v[1] * spec.head, breath, cons: 0, flutter });
    t += on + 0.1;
  };
  const breatheIn = (): void => add(0.56 * (0.92 + 0.16 * rand()), 66, 84, 1, 'o', 0.5, 0.8);
  const breatheOut = (): void => add(0.42, 132, 98, 0.2, 'u', 0.8, 0);
  // the cartoon version of the out-breath: a thin falling whistle
  const whistle = (): void => add(0.44, 640, 470, 0.3, 'i', 0.5, 0);
  const mumble = (): void => add(0.3, spec.base * (1 + 0.1 * rand()), spec.base * 0.86, 0.6, rand() < 0.5 ? 'a' : 'u', 0.35, 0);
  if (moment === 'special') {
    // deep sleep: two full snores, some of them whistling on the way out
    for (let i = 0; i < 2; i++) {
      breatheIn();
      if (rand() < 0.5) whistle();
      else breatheOut();
    }
  } else if (moment === 'happy') {
    // content: one snore and a pleased hum that rises
    breatheIn();
    breatheOut();
    add(0.42 + 0.16 * rand(), 100, 122 + 12 * rand(), 0.6, 'u', 0.3, 0);
  } else {
    // dozing: a few mumbled syllables, then he is gone again
    const mumbles = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < mumbles; i++) mumble();
    breatheIn();
    breatheOut();
  }
  return segs;
}

/**
 * The syllables a line will be voiced with. It is pure and repeatable (the only randomness is
 * seeded by the text), so tests can check timing and mood without anyone listening.
 */
export function planLine(personality: PersonalityId, text: string, moment: LineMoment): Seg[] {
  const spec = VOICES[personality];
  // the passenger is part of the seed: two people saying the same words still differ
  const rand = seeded(hashText(personality + '|' + text));
  if (isSnore(personality, moment)) return snore(spec, moment, rand);
  return chatter(spec, MOODS[moment], text, rand, moment === 'bump');
}

/** Neend Kumar's mid, happy and special lines come while he is asleep. */
function isSnore(personality: PersonalityId, moment: LineMoment): boolean {
  return personality === 'neend' && (moment === 'mid' || moment === 'happy' || moment === 'special');
}

export class Voice {
  private current: Utterance | null = null;

  constructor(
    private readonly synth: Synth,
    private readonly bus: AudioNode,
  ) {}

  /** Voices a line and returns how many syllables it used. Whatever was being said is cut short. */
  speak(personality: PersonalityId, text: string, moment: LineMoment): number {
    const segs = planLine(personality, text, moment);
    if (this.current) this.cut(this.current);
    this.current = this.render(VOICES[personality], segs, isSnore(personality, moment) ? SNORE_GAIN : MOODS[moment].gain);
    return segs.length;
  }

  /** Fades a line out fast, so a new one never piles on top of it. */
  private cut(u: Utterance): void {
    const t = this.synth.ctx.currentTime;
    if (t >= u.end) return;
    fade(u.out.gain, u.level, 0, t, 0.05);
    u.end = t + 0.06;
    for (const s of u.sources) {
      try {
        s.stop(u.end);
      } catch {
        // some browsers refuse a second stop(); the first one still holds
      }
    }
  }

  /**
   * Builds one small voice for the whole line and schedules every syllable on the audio clock:
   * two oscillators → loudness envelope → two vowel band-passes (+ nasal resonance, + body) →
   * low-pass → out. Breath is noise through its own band-pass and envelope.
   */
  private render(spec: VoiceSpec, segs: Seg[], gain: number): Utterance {
    const { ctx } = this.synth;
    const t0 = ctx.currentTime + 0.02;
    const sources: AudioScheduledSourceNode[] = [];
    const level = spec.gain * gain * LEVEL;
    const out = ctx.createGain();
    out.gain.value = level;
    out.connect(this.bus);
    const top = ctx.createBiquadFilter();
    top.type = 'lowpass';
    top.frequency.value = spec.top;
    top.Q.value = 0.5;
    top.connect(out);

    const env = ctx.createGain();
    env.gain.value = 0;
    const a = ctx.createOscillator();
    a.type = spec.wave;
    a.connect(env);
    const b = ctx.createOscillator();
    b.type = spec.wave2;
    const mix = ctx.createGain();
    mix.gain.value = spec.mix2;
    b.connect(mix).connect(env);
    sources.push(a, b);

    if (spec.vib > 0) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = spec.vibHz;
      const depth = ctx.createGain();
      depth.gain.value = spec.base * spec.vib;
      lfo.connect(depth);
      depth.connect(a.frequency);
      depth.connect(b.frequency);
      sources.push(lfo);
    }

    // The snore's rattle: a slow oscillator shaking the loudness. Built only for lines that snore.
    let voiced: AudioNode = env;
    let rattle: GainNode | null = null;
    if (segs.some((s) => s.flutter > 0)) {
      const shaken = ctx.createGain();
      env.connect(shaken);
      voiced = shaken;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 24;
      rattle = ctx.createGain();
      rattle.gain.value = 0;
      lfo.connect(rattle).connect(shaken.gain);
      sources.push(lfo);
    }

    const band = (q: number, level: number, freq = 1000): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = level;
      voiced.connect(f).connect(g).connect(top);
      return f;
    };
    const f1 = band(spec.q, 1);
    const f2 = band(spec.q * 1.2, 0.7);
    if (spec.nasal > 0) band(12, spec.nasal, 1050);
    // a little unfiltered signal keeps the pitch audible under the vowels
    const body = ctx.createGain();
    body.gain.value = 0.14;
    voiced.connect(body).connect(top);

    const hiss = ctx.createBufferSource();
    hiss.buffer = this.synth.noise;
    hiss.loop = true;
    const hissBand = ctx.createBiquadFilter();
    hissBand.type = 'bandpass';
    hissBand.frequency.value = 1700 * spec.head;
    hissBand.Q.value = 0.8;
    const breath = ctx.createGain();
    breath.gain.value = 0;
    hiss.connect(hissBand).connect(breath).connect(top);
    sources.push(hiss);

    let end = t0;
    for (const s of segs) {
      const at = t0 + s.t;
      const off = at + s.on;
      const attack = Math.min(0.02, s.on * 0.25);
      a.frequency.setValueAtTime(s.f0, at);
      a.frequency.exponentialRampToValueAtTime(s.f1, off);
      b.frequency.setValueAtTime(s.f0 * spec.ratio2, at);
      b.frequency.exponentialRampToValueAtTime(s.f1 * spec.ratio2, off);
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(s.peak, at + attack);
      env.gain.linearRampToValueAtTime(s.peak * 0.7, at + s.on * 0.65);
      env.gain.linearRampToValueAtTime(0, off);
      f1.frequency.setValueAtTime(s.v1, at);
      f2.frequency.setValueAtTime(s.v2, at);
      breath.gain.setValueAtTime(0, at);
      // a tick of noise at the start stands in for a consonant
      breath.gain.linearRampToValueAtTime(Math.max(s.cons, s.breath * 0.25), at + attack * 0.5);
      breath.gain.linearRampToValueAtTime(s.breath * 0.25, at + attack * 2);
      breath.gain.linearRampToValueAtTime(0, off);
      rattle?.gain.setValueAtTime(s.flutter, at);
      end = off;
    }
    end += 0.06;
    for (const s of sources) {
      if (s === hiss) hiss.start(t0, Math.random());
      else s.start(t0);
      s.stop(end);
      this.synth.track(s, s === a ? out : null);
    }
    return { out, level, sources, end };
  }

  dispose(): void {
    if (this.current) this.cut(this.current);
    this.current = null;
  }
}
