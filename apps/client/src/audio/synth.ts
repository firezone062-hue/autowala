/**
 * What every part of the sound engine shares: the audio context, one buffer of white noise,
 * and the two small one-shot building blocks (a pitched tone and a filtered noise burst).
 */
export class Synth {
  readonly noise: AudioBuffer;
  /**
   * One-shot sources that have been started and have not finished yet.
   * Tests read it to prove that sounds clean up after themselves.
   */
  live = 0;

  constructor(readonly ctx: AudioContext) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /**
   * Counts a one-shot source until it ends, then unhooks the last node of its chain.
   * Without the unhook, every finished sound would leave a silent node hanging on its bus.
   */
  track(src: AudioScheduledSourceNode, tail: AudioNode | null = null): void {
    this.live++;
    src.onended = () => {
      this.live--;
      tail?.disconnect();
    };
  }

  /** Endless noise. `buffer` defaults to the shared white noise. */
  loopNoise(buffer: AudioBuffer = this.noise): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  /**
   * A note with a fast attack and a decay to silence over `duration`, `start` seconds from now.
   * With `slideTo` the pitch glides there over the note.
   */
  tone(out: AudioNode, freq: number, start: number, duration: number, gain: number, type: OscillatorType = 'sine', slideTo = 0): OscillatorNode {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    const g = ctx.createGain();
    const t0 = ctx.currentTime + start;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo > 0) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration * 0.8);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.012, duration * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    o.connect(g).connect(out);
    o.start(t0);
    o.stop(t0 + duration + 0.03);
    this.track(o, g);
    return o;
  }

  /** A puff of filtered noise that dies away over `duration`, `start` seconds from now. */
  burst(out: AudioNode, freq: number, start: number, duration: number, gain: number, type: BiquadFilterType = 'lowpass'): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = ctx.createGain();
    const t0 = ctx.currentTime + start;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    src.connect(filter).connect(g).connect(out);
    // a random place in the buffer, so two bursts never sound identical
    src.start(t0, Math.random());
    src.stop(t0 + duration + 0.02);
    this.track(src, g);
  }
}

/**
 * Moves a gain from `from` to `to` in a straight line over `seconds`.
 * Volume changes must not use setTargetAtTime: Chrome only starts that curve once the node
 * next has sound to process, so a fade asked for during silence is still running (and audible)
 * when the next sound begins. A ramp between two fixed points has no such memory.
 */
export function fade(param: AudioParam, from: number, to: number, now: number, seconds: number): void {
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  param.linearRampToValueAtTime(to, now + seconds);
}

/** Puts a panner in the world. Older browsers have no position AudioParams. */
export function place(pan: PannerNode, x: number, y: number, z: number): void {
  if (pan.positionX) {
    pan.positionX.value = x;
    pan.positionY.value = y;
    pan.positionZ.value = z;
  } else {
    pan.setPosition(x, y, z);
  }
}
