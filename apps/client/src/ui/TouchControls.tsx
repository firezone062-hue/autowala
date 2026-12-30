import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Game } from '../game/Game.ts';
import { useT } from '../i18n/index.ts';
import type { Action } from '../input/Input.ts';

interface HoldProps {
  className: string;
  label: string;
  onChange: (down: boolean) => void;
  children: ReactNode;
}

/** A button that reports press and release, and keeps the pointer even if the finger slides off. */
function Hold({ className, label, onChange, children }: HoldProps) {
  const [down, setDown] = useState(false);
  const press = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDown(true);
    onChange(true);
  };
  const release = () => {
    setDown(false);
    onChange(false);
  };
  return (
    <button
      type="button"
      className={down ? `${className} is-down` : className}
      aria-label={label}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/** On-screen driving controls. Shown on touch devices, or after the first touch on any device. */
export function TouchControls({ game }: { game: Game }) {
  const [show, setShow] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const held = useRef({ left: false, right: false });
  const t = useT().touch;

  useEffect(() => {
    if (show) return;
    const onTouch = () => setShow(true);
    window.addEventListener('touchstart', onTouch, { once: true, passive: true });
    return () => window.removeEventListener('touchstart', onTouch);
  }, [show]);

  useEffect(() => {
    const touch = game.input.touch;
    return () => {
      touch.steer = touch.throttle = touch.brake = 0;
      touch.handbrake = touch.horn = false;
    };
  }, [game]);

  if (!show) return null;
  const touch = game.input.touch;
  const steer = (side: 'left' | 'right', down: boolean) => {
    held.current[side] = down;
    touch.steer = (held.current.left ? 1 : 0) - (held.current.right ? 1 : 0);
  };
  const tap = (a: Action) => () => game.input.fire(a);

  return (
    <div className="touch">
      <div className="touch-left">
        <div className="touch-row">
          <button type="button" className="pad pad-small" onClick={tap('camera')}>
            {t.camera}
          </button>
          <button type="button" className="pad pad-small" onClick={tap('lights')}>
            {t.light}
          </button>
          <button type="button" className="pad pad-small" onClick={tap('reset')}>
            {t.reset}
          </button>
        </div>
        <div className="touch-row">
          <Hold className="pad pad-steer" label={t.left} onChange={(d) => steer('left', d)}>
            ◀
          </Hold>
          <Hold className="pad pad-steer" label={t.right} onChange={(d) => steer('right', d)}>
            ▶
          </Hold>
        </div>
      </div>
      <div className="touch-right">
        <div className="touch-stack">
          <Hold className="pad pad-small" label={t.horn} onChange={(d) => (touch.horn = d)}>
            {t.horn}
          </Hold>
          <Hold className="pad pad-small" label={t.handbrakeAria} onChange={(d) => (touch.handbrake = d)}>
            {t.handbrake}
          </Hold>
        </div>
        <Hold className="pad pad-brake" label={t.brakeAria} onChange={(d) => (touch.brake = d ? 1 : 0)}>
          {t.brake}
        </Hold>
        <Hold className="pad pad-gas" label={t.gasAria} onChange={(d) => (touch.throttle = d ? 1 : 0)}>
          {t.gas}
        </Hold>
      </div>
    </div>
  );
}
