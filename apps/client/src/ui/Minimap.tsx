import { useEffect, useRef } from 'react';
import type { Game } from '../game/Game.ts';
import { useT } from '../i18n/index.ts';

const SIZE = 172;
const RANGE = 105; // metres from the centre to the edge of the map

/** North-up map centred on the player. Redrawn about 15 times a second. */
export function Minimap({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const label = useT().hud.map;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scale = SIZE / 2 / RANGE;
    const lines = game.city.lines;

    const draw = () => {
      const d = game.mapData();
      const px = (x: number) => SIZE / 2 + (x - d.me.x) * scale;
      const pz = (z: number) => SIZE / 2 + (z - d.me.z) * scale;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#2a251d';
      ctx.fillRect(0, 0, SIZE, SIZE);

      ctx.lineCap = 'butt';
      for (const l of lines) {
        ctx.strokeStyle = l.kind === 'main' ? '#8d8372' : '#6b6354';
        ctx.lineWidth = Math.max(2, l.width * scale);
        ctx.beginPath();
        if (l.axis === 'x') {
          ctx.moveTo(px(l.from), pz(l.c));
          ctx.lineTo(px(l.to), pz(l.c));
        } else {
          ctx.moveTo(px(l.c), pz(l.from));
          ctx.lineTo(px(l.c), pz(l.to));
        }
        ctx.stroke();
      }

      if (d.route.length > 1) {
        ctx.strokeStyle = '#f7c61a';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(SIZE / 2, SIZE / 2);
        for (const p of d.route) ctx.lineTo(px(p.x), pz(p.z));
        ctx.stroke();
      }

      ctx.fillStyle = '#b9b1a2';
      for (const t of d.traffic) ctx.fillRect(px(t.x) - 1.5, pz(t.z) - 1.5, 3, 3);

      // Food stalls while a hungry passenger is on board: small orange awnings. Unlike the destination
      // they are not held on the rim; only the ones actually on the map are worth a detour.
      ctx.fillStyle = '#e07b1f';
      ctx.strokeStyle = '#14110d';
      ctx.lineWidth = 1.5;
      for (const st of d.stalls) {
        const x = px(st.x);
        const z = pz(st.z);
        if (x < 5 || x > SIZE - 5 || z < 5 || z > SIZE - 5) continue;
        ctx.beginPath();
        ctx.moveTo(x, z - 4.5);
        ctx.lineTo(x + 4.5, z + 3.5);
        ctx.lineTo(x - 4.5, z + 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      for (const w of d.waiting) {
        ctx.fillStyle = w.color;
        ctx.strokeStyle = '#14110d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px(w.x), pz(w.z), 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Group photo spots of a running convoy: diamonds, held on the rim when they are off the map.
      for (const spot of d.spots) {
        let x = px(spot.x) - SIZE / 2;
        let z = pz(spot.z) - SIZE / 2;
        const limit = SIZE / 2 - 9;
        const m = Math.max(Math.abs(x), Math.abs(z));
        if (m > limit) {
          x *= limit / m;
          z *= limit / m;
        }
        ctx.save();
        ctx.translate(SIZE / 2 + x, SIZE / 2 + z);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#a66bff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(-5, -5, 10, 10);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (d.dest) {
        // Keep the destination marker on the rim when it is outside the map.
        let x = px(d.dest.x) - SIZE / 2;
        let z = pz(d.dest.z) - SIZE / 2;
        const limit = SIZE / 2 - 9;
        const m = Math.max(Math.abs(x), Math.abs(z));
        if (m > limit) {
          x *= limit / m;
          z *= limit / m;
        }
        ctx.fillStyle = '#f7c61a';
        ctx.strokeStyle = '#14110d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(SIZE / 2 + x - 5, SIZE / 2 + z - 5, 10, 10);
        ctx.fill();
        ctx.stroke();
      }

      for (const o of d.others) {
        ctx.fillStyle = '#4fc3f7';
        ctx.strokeStyle = '#14110d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px(o.x), pz(o.z), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // The player: an arrow pointing along the auto's heading (forward = sin yaw, cos yaw).
      ctx.save();
      ctx.translate(SIZE / 2, SIZE / 2);
      ctx.rotate(Math.atan2(Math.sin(d.me.yaw), -Math.cos(d.me.yaw)));
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#14110d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    draw();
    const timer = window.setInterval(draw, 66);
    return () => window.clearInterval(timer);
  }, [game]);

  return <canvas ref={ref} className="minimap" aria-label={label} role="img" />;
}
