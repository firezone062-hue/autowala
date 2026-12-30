export type Action = 'lights' | 'camera' | 'reset' | 'pause' | 'mute' | 'room';

export interface DriveInput {
  throttle: number;
  brake: number;
  /** -1 right .. 1 left */
  steer: number;
  handbrake: boolean;
  horn: boolean;
  lookBack: boolean;
}

/** Keyboard, touch and gamepad merged into one driving input. */
export class Input {
  /** Written by the on-screen controls. */
  readonly touch = { steer: 0, throttle: 0, brake: 0, handbrake: false, horn: false };
  enabled = true;

  private readonly keys = new Set<string>();
  private readonly listeners = new Set<(a: Action) => void>();
  private padButtons: boolean[] = [];
  private readonly state: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false, lookBack: false };

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  onAction(cb: (a: Action) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Lets on-screen buttons trigger the same actions as the keyboard. */
  fire(a: Action): void {
    this.emit(a);
  }

  private emit(a: Action): void {
    for (const l of this.listeners) l(a);
  }

  private readonly onBlur = () => this.keys.clear();

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'KeyL') this.emit('lights');
      else if (e.code === 'KeyC') this.emit('camera');
      else if (e.code === 'KeyR') this.emit('reset');
      else if (e.code === 'Escape' || e.code === 'KeyP') this.emit('pause');
      else if (e.code === 'KeyM') this.emit('mute');
      else if (e.code === 'KeyT') this.emit('room');
    }
    this.keys.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private key(...codes: string[]): boolean {
    for (const c of codes) if (this.keys.has(c)) return true;
    return false;
  }

  /** Call once per frame. */
  poll(): DriveInput {
    const s = this.state;
    if (!this.enabled) {
      s.throttle = s.brake = s.steer = 0;
      s.handbrake = s.horn = s.lookBack = false;
      return s;
    }
    let throttle = this.key('KeyW', 'ArrowUp') ? 1 : 0;
    let brake = this.key('KeyS', 'ArrowDown') ? 1 : 0;
    let steer = (this.key('KeyA', 'ArrowLeft') ? 1 : 0) - (this.key('KeyD', 'ArrowRight') ? 1 : 0);
    let handbrake = this.key('Space', 'ShiftRight');
    let horn = this.key('KeyH');
    let lookBack = this.key('KeyV');

    throttle = Math.max(throttle, this.touch.throttle);
    brake = Math.max(brake, this.touch.brake);
    if (this.touch.steer !== 0) steer = this.touch.steer;
    handbrake ||= this.touch.handbrake;
    horn ||= this.touch.horn;

    const pad = navigator.getGamepads?.().find((p) => p && p.connected);
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      if (Math.abs(ax) > 0.12) steer = -ax;
      throttle = Math.max(throttle, pad.buttons[7]?.value ?? 0);
      brake = Math.max(brake, pad.buttons[6]?.value ?? 0);
      handbrake ||= !!pad.buttons[0]?.pressed;
      horn ||= !!pad.buttons[2]?.pressed;
      lookBack ||= !!pad.buttons[1]?.pressed;
      const edges: [number, Action][] = [
        [3, 'lights'],
        [9, 'pause'],
        [8, 'reset'],
        [11, 'camera'],
      ];
      for (const [i, action] of edges) {
        const down = !!pad.buttons[i]?.pressed;
        if (down && !this.padButtons[i]) this.emit(action);
        this.padButtons[i] = down;
      }
    }

    s.throttle = throttle;
    s.brake = brake;
    s.steer = Math.max(-1, Math.min(1, steer));
    s.handbrake = handbrake;
    s.horn = horn;
    s.lookBack = lookBack;
    return s;
  }
}
