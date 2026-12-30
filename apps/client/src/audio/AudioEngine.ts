import type { City, LineMoment, PersonalityId } from '@autowala/shared';
import { AMBIENCE_CAP, Ambience } from './ambience.ts';
import type { Lang } from '../i18n/lang.ts';
import { IGNITION, loadIgnition } from './ignition.ts';
import { MEME, MemeBox, type MemeEvent, type MemeStats } from './memes.ts';
import { Synth, fade, place } from './synth.ts';
import { Voice } from './voice.ts';

/** Volume groups the player can set separately. */
export type AudioBus = 'vehicle' | 'effects' | 'ambience' | 'voice' | 'meme';

export interface AudioStats {
  bus: Record<AudioBus, number>;
  /** Lines voiced since start(). */
  spoken: number;
  lastSpoken: { personality: PersonalityId; moment: LineMoment; syllables: number } | null;
  /** World sound sources known, and how many are sounding near the listener right now. */
  ambienceSources: number;
  ambienceActive: number;
  /** The most world sources that may ever sound at once. */
  ambienceCap: number;
  /** One-shot sound sources started and not yet finished. It must fall back after any burst of sounds. */
  liveNodes: number;
  /** State of the audio context, or 'none' before start() and after dispose(). */
  context: AudioContextState | 'none';
  /**
   * The recorded start-up sound: not asked for yet, being fetched and decoded, sounding, played to
   * its end or its hand-over, skipped because it was ready only after the game had started, or
   * not available. `seconds` is the length of the recording once decoded.
   */
  ignition: { state: 'none' | 'loading' | 'playing' | 'done' | 'missed' | 'failed'; seconds: number };
  /** The optional pack of reaction clips (memes.ts). */
  memes: MemeStats;
}

const BUSES: readonly AudioBus[] = ['vehicle', 'effects', 'ambience', 'voice', 'meme'];

/**
 * The game's own sounds are synthesised with the Web Audio API, all but one: the recorded
 * auto-rickshaw start-up that plays when the game starts (ignition.ts). A local pack of recorded
 * reaction clips may be added on top (memes.ts); the game does not need it.
 *
 * Mix: each sound → its group gain (vehicle, effects, ambience, voice, meme) → master → limiter → out.
 * The passenger voices live in voice.ts and the world's placed sounds in ambience.ts.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private synth: Synth | null = null;
  private voice: Voice | null = null;
  private ambience: Ambience | null = null;
  private autoBell = true;
  /** Remembered so initAmbience() may come before start(). */
  private city: City | null = null;
  private master!: GainNode;
  private bus!: Record<AudioBus, GainNode>;
  /** Kept outside the nodes so setBusVolume() works before start(). */
  private readonly busVolume: Record<AudioBus, number> = { vehicle: 1, effects: 1, ambience: 1, voice: 1, meme: 1 };
  private taps!: Record<AudioBus | 'master', AnalyserNode>;
  private tapData!: Float32Array<ArrayBuffer>;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private osc1!: OscillatorNode;
  private osc2!: OscillatorNode;
  private raspGain!: GainNode;
  private skidGain!: GainNode;
  private brakeGain!: GainNode;
  private brakeFilter!: BiquadFilterNode;
  private hornGain!: GainNode;
  private volume = 0.7;
  private muted = false;
  private rpm = 0.12;
  private spoken = 0;
  private lastSpoken: AudioStats['lastSpoken'] = null;
  /** The start-up recording while it sounds. `hand` is the gain that hands over to the synthesised engine. */
  private ign: { src: AudioBufferSourceNode; hand: GainNode; at: number; ends: number } | null = null;
  private ignState: AudioStats['ignition']['state'] = 'none';
  private ignSeconds = 0;
  private handedOver = false;
  private memes: MemeBox | null = null;
  /** Between the passenger voices and their bus: turned down while a reaction clip plays. */
  private voiceDuck!: GainNode;
  /** The synthesised engine fades in from `engineFrom` over `engineFade` seconds. No fade: it is simply there. */
  private engineFrom = 0;
  private engineFade = 0;
  // where the listener was last put: the ambience chooses its nearest sources from this
  private lx = 0;
  private ly = 0;
  private lz = 0;

  /** Must be called from a user gesture (the Chalo button). */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const synth = new Synth(ctx);
    this.synth = synth;

    // --- mix: group gains → master → limiter. An analyser sits after each gain as a test tap. ---
    const tap = (): AnalyserNode => {
      const a = ctx.createAnalyser();
      a.fftSize = 2048;
      return a;
    };
    this.tapData = new Float32Array(2048);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    const masterTap = tap();
    this.master.connect(masterTap).connect(limiter).connect(ctx.destination);
    const bus = {} as Record<AudioBus, GainNode>;
    const taps = { master: masterTap } as Record<AudioBus | 'master', AnalyserNode>;
    for (const name of BUSES) {
      bus[name] = ctx.createGain();
      bus[name].gain.value = this.busVolume[name];
      taps[name] = tap();
      bus[name].connect(taps[name]).connect(this.master);
    }
    this.bus = bus;
    this.taps = taps;

    // --- engine: a small two-stroke putter ---
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 500;
    this.engineFilter.Q.value = 1.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    const sub = ctx.createGain();
    sub.gain.value = 0.55;
    this.osc1.connect(this.engineFilter);
    this.osc2.connect(sub).connect(this.engineFilter);
    const raspFilter = ctx.createBiquadFilter();
    raspFilter.type = 'bandpass';
    raspFilter.frequency.value = 900;
    raspFilter.Q.value = 0.8;
    this.raspGain = ctx.createGain();
    this.raspGain.gain.value = 0;
    synth.loopNoise().connect(raspFilter).connect(this.raspGain).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(bus.vehicle);
    this.osc1.start();
    this.osc2.start();

    // --- tyre squeal ---
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1500;
    skidFilter.Q.value = 3;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    synth.loopNoise().connect(skidFilter).connect(this.skidGain).connect(bus.vehicle);

    // --- brake squeak: a very narrow band of noise rings like a dry brake drum ---
    this.brakeFilter = ctx.createBiquadFilter();
    this.brakeFilter.type = 'bandpass';
    this.brakeFilter.frequency.value = 3000;
    this.brakeFilter.Q.value = 30;
    this.brakeGain = ctx.createGain();
    this.brakeGain.gain.value = 0;
    synth.loopNoise().connect(this.brakeFilter).connect(this.brakeGain).connect(bus.vehicle);

    // --- the auto's own horn: a cheerful two-tone ---
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 2200;
    for (const f of [415, 523]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.connect(hornFilter);
      o.start();
    }
    hornFilter.connect(this.hornGain).connect(bus.vehicle);

    // --- a low street murmur so the city is never silent ---
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 420;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.035;
    synth.loopNoise().connect(humFilter).connect(humGain).connect(bus.ambience);

    this.voiceDuck = ctx.createGain();
    this.voiceDuck.connect(bus.voice);
    this.voice = new Voice(synth, this.voiceDuck);
    if (this.city) {
      this.ambience = new Ambience(synth, bus.ambience, this.city);
      this.ambience.autoBell = this.autoBell;
    }
  }

  /**
   * Plays the recorded start-up: starter, engine catching, idle, a rev, driving off. Call it right
   * after start(), from the same click. If the recording is not there in time, or cannot be
   * decoded, nothing plays and nothing else changes.
   */
  ignition(): void {
    const ctx = this.ctx;
    if (!ctx || this.ignState === 'loading' || this.ignState === 'playing') return;
    this.ignState = 'loading';
    this.handedOver = false;
    void loadIgnition(ctx).then((buffer) => {
      if (this.ctx !== ctx) return;
      if (!buffer) {
        this.ignState = 'failed';
        return;
      }
      this.ignSeconds = buffer.duration;
      // The game is already on screen: a start-up sound now would be late, not atmospheric.
      if (this.handedOver) {
        this.ignState = 'missed';
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const shape = ctx.createGain();
      const hand = ctx.createGain();
      const at = ctx.currentTime;
      const ends = at + buffer.duration - IGNITION.lead;
      shape.gain.setValueAtTime(0, at);
      shape.gain.linearRampToValueAtTime(IGNITION.level, at + 0.04);
      shape.gain.setValueAtTime(IGNITION.level, ends - IGNITION.tail);
      shape.gain.linearRampToValueAtTime(0, ends);
      src.connect(shape).connect(hand).connect(this.bus.vehicle);
      const mine = { src, hand, at, ends };
      src.addEventListener('ended', () => {
        hand.disconnect();
        if (this.ign === mine) {
          this.ign = null;
          this.ignState = 'done';
        }
      });
      src.start(at, IGNITION.lead);
      this.ign = mine;
      this.ignState = 'playing';
    });
  }

  /**
   * The game is on screen and the synthesised engine takes over. The recording fades out as that
   * engine fades in, but never before the starter and the engine catching have been heard.
   */
  handOver(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.handedOver = true;
    const ign = this.ign;
    const now = ctx.currentTime;
    if (!ign || now >= ign.ends - 0.3) return;
    const from = Math.max(now, ign.at + IGNITION.minHeard);
    const until = Math.min(ign.ends, from + IGNITION.crossfade);
    ign.hand.gain.setValueAtTime(1, from);
    ign.hand.gain.linearRampToValueAtTime(0, until);
    ign.src.stop(until + 0.05);
    this.engineFrom = from;
    this.engineFade = until - from;
  }

  /**
   * Looks for the local pack of reaction clips. Call after start(). Resolves to the number of
   * clips: 0 when there is no pack, which is the normal case.
   */
  async loadMemes(folder: string): Promise<number> {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const duck = this.voiceDuck.gain;
    const box = new MemeBox(ctx, this.bus.meme, (from, until) => {
      duck.cancelScheduledValues(from);
      duck.setValueAtTime(duck.value, from);
      duck.linearRampToValueAtTime(MEME.duck, from + 0.08);
      duck.setValueAtTime(MEME.duck, until);
      duck.linearRampToValueAtTime(1, until + 0.3);
    }, folder);
    const n = await box.load();
    if (this.ctx !== ctx || n === 0) {
      box.dispose();
      return 0;
    }
    this.memes?.dispose();
    this.memes = box;
    return n;
  }

  /**
   * Something happened that a reaction clip may answer, `delay` seconds from now. Without a pack
   * this does nothing. Returns the id of the clip chosen, or null. `sure` is for tests: no dice.
   */
  meme(event: MemeEvent, lang: Lang, delay = 0, sure = false): string | null {
    return this.memes?.play(event, lang, delay, sure) ?? null;
  }

  /** For tests: the next reaction clip need not wait for the quiet time after the last one. */
  memeClearGap(): void {
    this.memes?.clearGap();
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx) fade(this.master.gain, this.master.gain.value, this.muted ? 0 : v, this.ctx.currentTime, 0.1);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.setVolume(this.volume);
    return this.muted;
  }

  /** Volume of one group, 0..1, on top of the master volume. */
  setBusVolume(bus: AudioBus, v: number): void {
    const clamped = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
    this.busVolume[bus] = clamped;
    if (this.ctx) fade(this.bus[bus].gain, this.bus[bus].gain.value, clamped, this.ctx.currentTime, 0.06);
  }

  /** Voices a subtitle line as wordless babble in that passenger's voice. */
  speak(personality: PersonalityId, text: string, moment: LineMoment): void {
    if (!this.voice) return;
    const syllables = this.voice.speak(personality, text, moment);
    this.spoken++;
    this.lastSpoken = { personality, moment, syllables };
  }

  /** Places the world's sound sources (stalls, trees, clock tower). Call once; before start() is fine too. */
  initAmbience(city: City): void {
    this.city = city;
    if (!this.synth) return;
    this.ambience?.dispose();
    this.ambience = new Ambience(this.synth, this.bus.ambience, city);
    this.ambience.autoBell = this.autoBell;
  }

  /** Rings the clock tower now. It also rings by itself every 40 to 60 seconds. */
  towerBell(): void {
    this.ambience?.ringTower();
  }

  /** Whether the clock tower rings by itself. Tests turn it off so a stroke cannot land inside a measurement. */
  setAutoBell(on: boolean): void {
    this.autoBell = on;
    if (this.ambience) this.ambience.autoBell = on;
  }

  /** Numbers for automated tests: what the engine believes it is doing. */
  stats(): AudioStats {
    return {
      bus: { ...this.busVolume },
      spoken: this.spoken,
      lastSpoken: this.lastSpoken,
      ambienceSources: this.ambience?.count ?? 0,
      ambienceActive: this.ambience?.active ?? 0,
      ambienceCap: AMBIENCE_CAP,
      liveNodes: this.synth?.live ?? 0,
      context: this.ctx?.state ?? 'none',
      ignition: { state: this.ignState, seconds: this.ignSeconds },
      memes: this.memes?.stats() ?? { clips: 0, played: 0, last: null, playing: false },
    };
  }

  /** Peak output level of one group (or of everything) over the last moment, 0..1. For tests. */
  level(bus: AudioBus | 'master'): number {
    if (!this.ctx) return 0;
    const data = this.tapData;
    this.taps[bus].getFloatTimeDomainData(data);
    let peak = 0;
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
    return Math.min(1, peak);
  }

  /** Called every frame. speed in m/s, load and slip in 0..1. */
  update(speed: number, topSpeed: number, throttle: number, load: number, slip: number, dt: number, braking = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // Pretend gears: revs climb and drop at shift points even though the physics has none.
    const kmh = Math.abs(speed) * 3.6;
    const top = topSpeed * 3.6;
    const shifts = [0, top * 0.28, top * 0.55, top * 0.8, top * 1.2];
    let gear = 0;
    while (gear < shifts.length - 2 && kmh > shifts[gear + 1]) gear++;
    const within = (kmh - shifts[gear]) / (shifts[gear + 1] - shifts[gear]);
    let target = 0.2 + within * 0.7 + gear * 0.03;
    if (kmh < 2) target = 0.12 + throttle * 0.45;
    this.rpm += (target - this.rpm) * Math.min(1, dt * 6);
    const f = 22 + this.rpm * 78;
    const t = ctx.currentTime;
    this.osc1.frequency.setTargetAtTime(f, t, 0.03);
    this.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.engineFilter.frequency.setTargetAtTime(280 + this.rpm * 1500 + load * 500, t, 0.05);
    // After a start-up recording the engine comes in as the recording goes out.
    const present = this.engineFade > 0 ? Math.min(1, Math.max(0, (t - this.engineFrom) / this.engineFade)) : 1;
    this.engineGain.gain.setTargetAtTime((0.11 + load * 0.13) * present, t, 0.06);
    this.raspGain.gain.setTargetAtTime(0.25 + load * 0.9, t, 0.06);
    this.skidGain.gain.setTargetAtTime(Math.min(0.28, slip * 0.3), t, 0.05);
    // Brakes squeak only while they are biting at speed; the pitch drops as the auto slows.
    const mps = Math.abs(speed);
    const squeak = braking && mps > 3 ? Math.min(0.5, 0.14 + mps * 0.03) : 0;
    this.brakeGain.gain.setTargetAtTime(squeak, t, squeak > 0 ? 0.08 : 0.12);
    if (squeak > 0) this.brakeFilter.frequency.setTargetAtTime(2500 + Math.min(mps, 16) * 55, t, 0.1);
    this.ambience?.update(t, this.lx, this.ly, this.lz);
  }

  horn(on: boolean): void {
    if (!this.ctx) return;
    this.hornGain.gain.setTargetAtTime(on ? 0.16 : 0, this.ctx.currentTime, on ? 0.008 : 0.03);
  }

  /** A filtered noise puff on the effects bus, `start` seconds from now. */
  private burst(freq: number, duration: number, gain: number, type: BiquadFilterType = 'lowpass', start = 0): void {
    this.synth?.burst(this.bus.effects, freq, start, duration, gain, type);
  }

  /** A note on the effects bus. With `slideTo` its pitch glides there. */
  private tone(freq: number, start: number, duration: number, gain: number, type: OscillatorType = 'sine', slideTo = 0): void {
    this.synth?.tone(this.bus.effects, freq, start, duration, gain, type, slideTo);
  }

  /** strength: speed lost in the hit, m/s */
  bump(strength: number): void {
    const g = Math.min(0.6, 0.12 + strength * 0.07);
    this.burst(520, 0.22, g);
    this.tone(72, 0, 0.2, g * 0.9);
    this.burst(2600, 0.08, g * 0.35, 'highpass');
  }

  coins(): void {
    [1318, 1568, 2093, 2637].forEach((f, i) => this.tone(f, i * 0.07, 0.22, 0.09, 'triangle'));
  }

  /** A soft tick for each convoy bonus. It repeats every few seconds, so it stays quiet. */
  convoyBonus(): void {
    this.tone(1568, 0, 0.16, 0.05, 'triangle');
    this.tone(2093, 0.06, 0.2, 0.05, 'triangle');
  }

  /** Camera shutter for a group photo. */
  shutter(): void {
    this.burst(5200, 0.05, 0.3, 'highpass');
    this.burst(2600, 0.09, 0.28, 'bandpass', 0.09);
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.28 + i * 0.08, 0.3, 0.08, 'triangle'));
  }

  countdownBeep(final: boolean): void {
    this.tone(final ? 1320 : 880, 0, final ? 0.5 : 0.16, 0.1, 'square');
  }

  pickup(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, i * 0.09, 0.2, 0.1, 'triangle'));
  }

  oops(): void {
    [392, 311].forEach((f, i) => this.tone(f, i * 0.14, 0.24, 0.1, 'sawtooth'));
  }

  /** The fare meter flag going down at pickup: a solid clack, the latch, and a tiny bell. */
  meterClick(): void {
    this.burst(1700, 0.05, 0.42, 'bandpass');
    this.tone(170, 0, 0.07, 0.22, 'square');
    this.burst(3400, 0.025, 0.2, 'highpass', 0.06);
    this.tone(2637, 0.07, 0.4, 0.07);
    this.tone(2637 * 2.4, 0.07, 0.15, 0.025);
  }

  /** One chime per star at the end of a ride, going up. Five stars earn a small flourish. */
  stars(n: number): void {
    const count = Math.max(0, Math.min(5, Math.round(n)));
    const notes = [1047, 1175, 1319, 1568, 1760];
    for (let i = 0; i < count; i++) {
      this.tone(notes[i], i * 0.11, 0.34, 0.09, 'triangle');
      this.tone(notes[i] * 2, i * 0.11, 0.2, 0.03);
    }
    if (count === 5) [2093, 2637, 3136, 4186].forEach((f, i) => this.tone(f, 0.62 + i * 0.05, i === 3 ? 0.6 : 0.2, 0.06, 'triangle'));
  }

  /** Bhukkad Bhai got his snack: a puff of sizzle and two cheerful notes, the first with a comic scoop. */
  snack(): void {
    this.burst(4500, 0.26, 0.13, 'highpass');
    this.tone(523, 0.1, 0.2, 0.1, 'triangle', 784);
    this.tone(1047, 0.27, 0.32, 0.1, 'triangle');
    this.tone(2093, 0.27, 0.18, 0.03);
  }

  /** Confused Chacha changed the destination: "huh?" as two notes sliding up and a question-mark blip. */
  reroute(): void {
    this.tone(330, 0, 0.17, 0.1, 'triangle', 415);
    this.tone(392, 0.19, 0.22, 0.1, 'triangle', 554);
    this.tone(1175, 0.47, 0.09, 0.07);
  }

  /** A horn from another vehicle, positioned in the world. */
  remoteHorn(x: number, y: number, z: number, kind: number): void {
    const { ctx, synth } = this;
    if (!ctx || !synth) return;
    const pan = ctx.createPanner();
    pan.panningModel = 'equalpower';
    pan.distanceModel = 'inverse';
    pan.refDistance = 6;
    pan.maxDistance = 120;
    pan.rolloffFactor = 1.4;
    place(pan, x, y, z);
    pan.connect(this.bus.vehicle);
    const tones = [
      [440, 554],
      [370, 466],
      [880, 932],
      [415, 523],
      [600, 600],
    ][kind % 5];
    let last: OscillatorNode | null = null;
    for (const f of tones) last = synth.tone(pan, f, 0, kind === 2 ? 0.28 : 0.45, 0.22, 'square');
    // the panner leaves the mix when the horn's last tone has ended
    last?.addEventListener('ended', () => pan.disconnect());
  }

  setListener(px: number, py: number, pz: number, fx: number, fy: number, fz: number): void {
    this.lx = px;
    this.ly = py;
    this.lz = pz;
    const l = this.ctx?.listener;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = px;
      l.positionY.value = py;
      l.positionZ.value = pz;
      l.forwardX.value = fx;
      l.forwardY.value = fy;
      l.forwardZ.value = fz;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(px, py, pz);
      l.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /** Stops everything. Nothing here runs on timers, so closing the context is the whole clean-up. */
  dispose(): void {
    this.voice?.dispose();
    this.ambience?.dispose();
    this.memes?.dispose();
    this.memes = null;
    this.voice = null;
    this.ambience = null;
    this.synth = null;
    this.city = null;
    void this.ctx?.close();
    this.ctx = null;
  }
}
