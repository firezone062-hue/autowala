import type { City } from '@autowala/shared';
import { fade, place, type Synth } from './synth.ts';

/**
 * The bazaar's own sounds, placed in the world so they can be located by ear: kettles at chai
 * stalls, frying at samosa stalls, a hawker's hand bell at the other stalls, birds in the
 * trees, and the clock tower's bell.
 *
 * The city has more than a hundred of these. Phones cannot run a hundred panners, so every
 * source is only a row of numbers until the listener is close; then it borrows one of a few
 * permanent "slots" (a filter, two gains and a panner) and gives it back when the listener
 * moves on.
 */

/** Nearby sources that may sound at once. */
const NEAR_SLOTS = 7;
/** Hard limit on sources with live audio nodes: the near slots plus the clock tower while it rings. */
export const AMBIENCE_CAP = NEAR_SLOTS + 1;
/** Metres. Past this a stall is lost under the engine anyway. */
const RANGE = 45;
/** Seconds between choosing which sources are nearest. */
const PICK_EVERY = 0.5;
/** Seconds a source takes to fade in or out, and how long a released slot is kept before it is reused. */
const FADE = 0.3;
const RELEASE = 0.45;

const KETTLE = 0;
const SIZZLE = 1;
const BELL = 2;
const BIRD = 3;

const FREE = 0;
const ON = 1;
const FADING = 2;

interface Slot {
  state: number;
  /** Index of the source using it, or -1. */
  source: number;
  releaseAt: number;
  /** When its next cup clink, bell or chirp is due, and when the last one has finished ringing. */
  nextEvent: number;
  quietAt: number;
  loop: AudioBufferSourceNode | null;
  filter: BiquadFilterNode;
  level: GainNode;
  fade: GainNode;
  pan: PannerNode;
}

/** Partials of a large bell as [pitch ratio, loudness, seconds to die away]. */
const TOWER_PARTIALS: readonly (readonly [number, number, number])[] = [
  [0.5, 0.5, 5],
  [1, 1, 4.2],
  [1.19, 0.55, 3.2],
  [1.5, 0.3, 2.4],
  [2, 0.45, 1.8],
  [2.51, 0.18, 1.1],
  [3.01, 0.1, 0.8],
];

export class Ambience {
  /** Sources known, the clock tower included. */
  readonly count: number;
  private readonly n: number;
  private readonly sx: Float32Array;
  private readonly sy: Float32Array;
  private readonly sz: Float32Array;
  private readonly kind: Uint8Array;
  /** 0..1 for each source: gives every bell and bird its own pitch. */
  private readonly tune: Float32Array;
  // scratch for choosing the nearest, kept so update() never allocates
  private readonly dist: Float32Array;
  private readonly chosen: Uint8Array;
  private readonly slotOf: Int8Array;
  private readonly slots: Slot[] = [];
  private readonly sizzle: AudioBuffer;
  private readonly towerPan: PannerNode | null = null;
  private nextPick = 0;
  private nextBell: number;
  private bellUntil = 0;
  /** False while a test wants the tower to ring only when asked. */
  autoBell = true;

  constructor(
    private readonly synth: Synth,
    private readonly bus: AudioNode,
    city: City,
  ) {
    const ctx = synth.ctx;
    const n = city.stalls.length + city.trees.length;
    this.n = n;
    this.sx = new Float32Array(n);
    this.sy = new Float32Array(n);
    this.sz = new Float32Array(n);
    this.kind = new Uint8Array(n);
    this.tune = new Float32Array(n);
    this.dist = new Float32Array(n);
    this.chosen = new Uint8Array(n);
    this.slotOf = new Int8Array(n).fill(-1);
    let i = 0;
    for (const s of city.stalls) {
      this.sx[i] = s.x;
      this.sy[i] = 1.3;
      this.sz[i] = s.z;
      this.kind[i] = s.kind === 'chai' ? KETTLE : s.kind === 'samosa' ? SIZZLE : BELL;
      this.tune[i++] = Math.random();
    }
    for (const t of city.trees) {
      this.sx[i] = t.x;
      this.sy[i] = 4 * t.size;
      this.sz[i] = t.z;
      this.kind[i] = BIRD;
      this.tune[i++] = Math.random();
    }

    // Frying is noise that crackles. Baking the crackle into a buffer once costs nothing at run time.
    const sr = ctx.sampleRate;
    this.sizzle = ctx.createBuffer(1, sr * 2, sr);
    const data = this.sizzle.getChannelData(0);
    const decay = Math.exp(-1 / (0.012 * sr));
    let pop = 0;
    for (let k = 0; k < data.length; k++) {
      if (Math.random() < 45 / sr) pop = 0.5 + Math.random() * 0.5;
      pop *= decay;
      data[k] = (Math.random() * 2 - 1) * (0.3 + pop);
    }

    for (let k = 0; k < NEAR_SLOTS; k++) {
      const filter = ctx.createBiquadFilter();
      const level = ctx.createGain();
      const fade = ctx.createGain();
      fade.gain.value = 0;
      const pan = this.panner(5, 1.3, 90);
      filter.connect(level).connect(fade).connect(pan);
      this.slots.push({ state: FREE, source: -1, releaseAt: 0, nextEvent: 0, quietAt: 0, loop: null, filter, level, fade, pan });
    }

    const tower = city.buildings.find((b) => b.landmark === 'ghanta-ghar');
    if (tower) {
      // a big reference distance: the tower is heard across most of the bazaar
      this.towerPan = this.panner(45, 1, 600);
      place(this.towerPan, tower.x, tower.h * 0.8, tower.z);
    }
    this.count = n + (tower ? 1 : 0);
    // the first bell comes early, so a short session still hears the tower
    this.nextBell = ctx.currentTime + 8 + Math.random() * 10;
  }

  private panner(refDistance: number, rolloff: number, maxDistance: number): PannerNode {
    const pan = this.synth.ctx.createPanner();
    // equal-power panning is far cheaper than HRTF, which matters on phones
    pan.panningModel = 'equalpower';
    pan.distanceModel = 'inverse';
    pan.refDistance = refDistance;
    pan.rolloffFactor = rolloff;
    pan.maxDistance = maxDistance;
    pan.connect(this.bus);
    return pan;
  }

  /** Sources with live audio nodes right now. Never more than AMBIENCE_CAP. */
  get active(): number {
    let c = this.synth.ctx.currentTime < this.bellUntil ? 1 : 0;
    for (const s of this.slots) if (s.state !== FREE) c++;
    return c;
  }

  /** Called every frame with the audio clock and where the listener is. */
  update(now: number, lx: number, ly: number, lz: number): void {
    if (now >= this.nextPick) {
      this.nextPick = now + PICK_EVERY;
      this.pick(now, lx, ly, lz);
    }
    for (let k = 0; k < NEAR_SLOTS; k++) {
      const s = this.slots[k];
      if (s.state === ON && now >= s.nextEvent) this.event(s, now);
    }
    if (this.autoBell && now >= this.nextBell) {
      this.nextBell = now + 40 + Math.random() * 20;
      this.ringTower();
    }
  }

  /** Gives the slots to the nearest sources in range and takes them from the rest. */
  private pick(now: number, lx: number, ly: number, lz: number): void {
    const { slots, slotOf, chosen, dist, n } = this;
    // 1. slots released at the last pick have died away: they can be reused. A slot whose bell
    //    is still ringing waits, or the tail would be heard from the next source's position.
    for (let k = 0; k < NEAR_SLOTS; k++) {
      const s = slots[k];
      if (s.state === FADING && now >= s.releaseAt && now >= s.quietAt) this.free(s);
    }
    // 2. distances; a source that is already sounding counts as a little nearer, so two
    //    sources at almost the same distance do not swap places twice a second
    for (let i = 0; i < n; i++) {
      const dx = this.sx[i] - lx;
      const dy = this.sy[i] - ly;
      const dz = this.sz[i] - lz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const k = slotOf[i];
      dist[i] = k >= 0 && slots[k].state === ON ? d2 * 0.75 : d2;
      chosen[i] = 0;
    }
    for (let c = 0; c < NEAR_SLOTS; c++) {
      let best = -1;
      let bestD = RANGE * RANGE;
      for (let i = 0; i < n; i++) {
        if (!chosen[i] && dist[i] < bestD) {
          bestD = dist[i];
          best = i;
        }
      }
      if (best < 0) break;
      chosen[best] = 1;
    }
    // 3. let go of sources that are no longer among the nearest
    for (let k = 0; k < NEAR_SLOTS; k++) {
      const s = slots[k];
      if (s.state === ON && !chosen[s.source]) {
        s.state = FADING;
        s.releaseAt = now + RELEASE;
        fade(s.fade.gain, 1, 0, now, FADE);
      }
    }
    // 4. start the newly chosen ones in whatever slots are free; the rest wait for the next pick
    for (let i = 0; i < n; i++) {
      if (!chosen[i]) continue;
      const k = slotOf[i];
      if (k >= 0) {
        const s = slots[k];
        if (s.state === FADING) {
          // came back before the slot was given away: bring it up again. Picks are further
          // apart than a fade is long, so it has reached silence by now.
          s.state = ON;
          fade(s.fade.gain, 0, 1, now, FADE);
        }
        continue;
      }
      for (let f = 0; f < NEAR_SLOTS; f++) {
        if (slots[f].state === FREE) {
          this.assign(slots[f], f, i, now);
          break;
        }
      }
    }
  }

  private assign(s: Slot, slotIndex: number, i: number, now: number): void {
    const kind = this.kind[i];
    s.state = ON;
    s.source = i;
    this.slotOf[i] = slotIndex;
    place(s.pan, this.sx[i], this.sy[i], this.sz[i]);
    if (kind === KETTLE) {
      // a kettle's hiss: a band of high noise, each kettle at its own pitch
      s.filter.type = 'bandpass';
      s.filter.frequency.value = 5200 + this.tune[i] * 1800;
      s.filter.Q.value = 2;
      s.level.gain.value = 0.1;
      s.loop = this.synth.loopNoise();
    } else if (kind === SIZZLE) {
      s.filter.type = 'highpass';
      s.filter.frequency.value = 2600;
      s.filter.Q.value = 0.7;
      s.level.gain.value = 0.11;
      s.loop = this.synth.loopNoise(this.sizzle);
      s.loop.playbackRate.value = 0.9 + this.tune[i] * 0.25;
    }
    if (s.loop) s.loop.connect(s.filter);
    fade(s.fade.gain, 0, 1, now, FADE);
    // soon, but not at once: a stall that rang the moment you came near would sound triggered
    s.nextEvent = now + 0.4 + Math.random() * (kind === BIRD ? 2.5 : 4);
  }

  private free(s: Slot): void {
    if (s.loop) {
      s.loop.stop();
      s.loop.disconnect();
      s.loop = null;
    }
    s.fade.gain.cancelScheduledValues(0);
    s.fade.gain.value = 0;
    this.slotOf[s.source] = -1;
    s.source = -1;
    s.state = FREE;
  }

  /** The occasional sound of an active source. It plays through the slot's panner. */
  private event(s: Slot, now: number): void {
    const { synth } = this;
    const tune = this.tune[s.source];
    const out = s.fade;
    switch (this.kind[s.source]) {
      case KETTLE: {
        // a cup set down on a saucer: two tiny glassy taps
        const f = 3000 + tune * 900;
        synth.tone(out, f, 0, 0.09, 0.07);
        synth.tone(out, f * 1.48, 0, 0.06, 0.035);
        if (Math.random() < 0.6) synth.tone(out, f * 0.94, 0.13, 0.08, 0.05);
        s.nextEvent = now + 4 + Math.random() * 8;
        s.quietAt = now + 0.3;
        break;
      }
      case SIZZLE:
        // a fresh batch going into the oil
        synth.burst(out, 4800, 0, 0.6, 0.09, 'highpass');
        s.nextEvent = now + 5 + Math.random() * 8;
        s.quietAt = now + 0.65;
        break;
      case BELL: {
        // a hawker's hand bell: a few quick tings, each bell at its own pitch
        const f = 1900 + tune * 900;
        const tings = 2 + Math.floor(Math.random() * 3);
        const gap = 0.16 + Math.random() * 0.06;
        for (let i = 0; i < tings; i++) {
          synth.tone(out, f, i * gap, 0.5, 0.1);
          synth.tone(out, f * 2.76, i * gap, 0.22, 0.04);
        }
        s.nextEvent = now + 6 + Math.random() * 10;
        s.quietAt = now + tings * gap + 0.5;
        break;
      }
      default: {
        // a bird: a short run of chirps; some species chirp upward, some downward
        const f = 2600 + tune * 1600;
        const to = f * (tune * 7 % 1 < 0.5 ? 1.4 : 0.72);
        const chirps = 2 + Math.floor(Math.random() * 4);
        const gap = 0.11 + Math.random() * 0.05;
        for (let i = 0; i < chirps; i++) synth.tone(out, f, i * gap, 0.08, 0.07, 'sine', to);
        s.nextEvent = now + 3 + Math.random() * 7;
        s.quietAt = now + chirps * gap + 0.1;
      }
    }
  }

  /** Two strokes of the clock tower's bell. Does nothing while the last strokes still ring. */
  ringTower(): void {
    const pan = this.towerPan;
    const now = this.synth.ctx.currentTime;
    if (!pan || now < this.bellUntil) return;
    for (let stroke = 0; stroke < 2; stroke++) {
      for (const [ratio, gain, seconds] of TOWER_PARTIALS) this.synth.tone(pan, 196 * ratio, stroke * 1.9, seconds, gain * 0.12);
    }
    this.bellUntil = now + 1.9 + 5;
  }

  dispose(): void {
    for (const s of this.slots) {
      if (s.state !== FREE) this.free(s);
      s.pan.disconnect();
    }
    this.towerPan?.disconnect();
  }
}
