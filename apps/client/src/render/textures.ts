import * as THREE from 'three/webgpu';
import { makeRng, type Rng } from '@autowala/shared';

/**
 * Every texture in this build is painted on a canvas at start-up.
 * Nothing is downloaded and nothing is copied from elsewhere.
 */

type Ctx = CanvasRenderingContext2D;

function canvasTexture(w: number, h: number, draw: (ctx: Ctx, w: number, h: number) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function speckle(ctx: Ctx, w: number, h: number, rng: Rng, count: number, light: number, dark: number, size = 2): void {
  for (let i = 0; i < count; i++) {
    const a = rng.range(0.03, 0.14);
    ctx.fillStyle = rng.chance(0.5) ? `rgba(255,255,255,${a * light})` : `rgba(0,0,0,${a * dark})`;
    ctx.fillRect(rng() * w, rng() * h, rng.range(1, size), rng.range(1, size));
  }
}

export function asphaltTexture(): THREE.Texture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = makeRng(11);
    ctx.fillStyle = '#4c4b49';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 9000, 1.1, 1.3, 3);
    // patched repairs and cracks
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = `rgba(30,30,30,${rng.range(0.12, 0.28)})`;
      ctx.fillRect(rng() * w, rng() * h, rng.range(30, 110), rng.range(20, 70));
    }
    ctx.strokeStyle = 'rgba(20,20,20,0.35)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      let x = rng() * w;
      let y = rng() * h;
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += rng.range(-40, 40);
        y += rng.range(-40, 40);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

export function footpathTexture(): THREE.Texture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = makeRng(12);
    ctx.fillStyle = '#b1a38f';
    ctx.fillRect(0, 0, w, h);
    const n = 4;
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = rng.range(-14, 14);
        ctx.fillStyle = `rgb(${177 + v},${163 + v},${143 + v})`;
        ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      }
    speckle(ctx, w, h, rng, 2500, 1, 1.2);
  });
}

export function groundTexture(): THREE.Texture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = makeRng(13);
    ctx.fillStyle = '#9c8566';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(${rng.int(90, 130)},${rng.int(110, 140)},${rng.int(60, 80)},${rng.range(0.05, 0.16)})`;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, rng.range(20, 70), rng.range(14, 50), rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    speckle(ctx, w, h, rng, 8000, 1.1, 1.2, 3);
  });
}

export const FACADE_STYLES = [
  { wall: '#d9b46a', trim: '#f1e2bd', shutter: '#2f6b4f' }, // ochre
  { wall: '#d99a9a', trim: '#f4dada', shutter: '#3d5a80' }, // faded pink
  { wall: '#a9c3a4', trim: '#e6efdf', shutter: '#7a3b2e' }, // moss green
  { wall: '#e8dcc0', trim: '#fff6e0', shutter: '#2f6b4f' }, // cream
  { wall: '#c9795a', trim: '#f0cdb8', shutter: '#27506b' }, // terracotta
  { wall: '#9fb2c4', trim: '#e3ebf2', shutter: '#5b3a29' }, // blue-grey
];

/** One bay of one upper floor: plaster, a louvred window, a cornice line. Tiles across the facade. */
export function facadeTexture(style: number): THREE.Texture {
  const s = FACADE_STYLES[style % FACADE_STYLES.length];
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = makeRng(100 + style);
    ctx.fillStyle = s.wall;
    ctx.fillRect(0, 0, w, h);
    // weather streaks
    for (let i = 0; i < 26; i++) {
      const x = rng() * w;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, `rgba(40,35,25,${rng.range(0.03, 0.14)})`);
      g.addColorStop(1, 'rgba(40,35,25,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, rng.range(3, 16), h * rng.range(0.4, 1));
    }
    speckle(ctx, w, h, rng, 2200, 1, 1.1);
    // cornice between floors
    ctx.fillStyle = s.trim;
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 12, w, 4);
    // window surround
    const wx = 66;
    const wy = 62;
    const ww = 124;
    const wh = 150;
    ctx.fillStyle = s.trim;
    ctx.fillRect(wx - 10, wy - 12, ww + 20, wh + 26);
    ctx.fillStyle = '#1d2226';
    ctx.fillRect(wx, wy, ww, wh);
    // two louvred shutters, slightly ajar
    for (const side of [0, 1]) {
      const sx = wx + side * (ww / 2) + (side ? 3 : 0);
      const sw = ww / 2 - 3;
      ctx.fillStyle = s.shutter;
      ctx.fillRect(sx, wy, sw, wh);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      for (let y = wy + 6; y < wy + wh - 4; y += 9) ctx.fillRect(sx + 5, y, sw - 10, 3);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.strokeRect(sx + 1.5, wy + 1.5, sw - 3, wh - 3);
    }
    // sill
    ctx.fillStyle = s.trim;
    ctx.fillRect(wx - 16, wy + wh + 8, ww + 32, 9);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(wx - 16, wy + wh + 17, ww + 32, 4);
    // a drain pipe on one edge
    ctx.fillStyle = 'rgba(60,50,40,0.55)';
    ctx.fillRect(8, 0, 6, h);
  });
}

/** Two bays of the ground floor: an open shop and a rolled-down shutter. */
export function shopTexture(style: number): THREE.Texture {
  const s = FACADE_STYLES[style % FACADE_STYLES.length];
  return canvasTexture(512, 256, (ctx, w, h) => {
    const rng = makeRng(200 + style);
    ctx.fillStyle = s.wall;
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 2600, 1, 1.2);
    ctx.fillStyle = 'rgba(40,30,20,0.25)';
    ctx.fillRect(0, h - 26, w, 26);
    // open shop
    const g = ctx.createLinearGradient(0, 60, 0, h);
    g.addColorStop(0, '#15110e');
    g.addColorStop(1, '#3a2d22');
    ctx.fillStyle = g;
    ctx.fillRect(22, 66, 212, h - 66);
    const goods = ['#e4572e', '#f2c14e', '#4f9d69', '#3d7dca', '#e06c9f', '#f4f1de', '#8e5572'];
    const kind = style % 3;
    if (kind === 0) {
      // general store: shelves of boxes, tins and packets
      for (let row = 0; row < 3; row++) {
        ctx.fillStyle = '#6b4a2f';
        ctx.fillRect(30, 104 + row * 42, 196, 5);
        for (let x = 34; x < 214; ) {
          const bw = rng.range(10, 26);
          const bh = rng.range(12, 28);
          ctx.fillStyle = rng.pick(goods);
          ctx.fillRect(x, 104 + row * 42 - bh, bw, bh);
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(x + 2, 104 + row * 42 - bh + 3, bw - 4, 3);
          x += bw + rng.range(2, 7);
        }
      }
    } else if (kind === 1) {
      // cloth shop: sarees hanging from a rail, folded stacks below
      ctx.fillStyle = '#b08d57';
      ctx.fillRect(28, 76, 200, 4);
      for (let x = 32; x < 220; x += 19) {
        const c = rng.pick(goods);
        ctx.fillStyle = c;
        ctx.fillRect(x, 80, 16, rng.range(70, 92));
        ctx.fillStyle = 'rgba(255,215,90,0.75)';
        ctx.fillRect(x, 80, 3, 70);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x + 11, 80, 5, 70);
      }
      for (let x = 34; x < 214; x += 30) {
        for (let k = 0; k < 4; k++) {
          ctx.fillStyle = rng.pick(goods);
          ctx.fillRect(x, 190 - k * 6, 24, 5);
        }
      }
    } else {
      // sweet and snack shop: jars on a shelf, trays in a glass counter
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(30, 118, 196, 5);
      for (let x = 38; x < 214; x += 26) {
        ctx.fillStyle = 'rgba(210,235,240,0.35)';
        ctx.fillRect(x, 90, 18, 28);
        ctx.fillStyle = rng.pick(['#f2c14e', '#e9a03b', '#f4f1de', '#d98c5f', '#e06c9f']);
        ctx.fillRect(x + 2, 100, 14, 18);
        ctx.fillStyle = '#c1121f';
        ctx.fillRect(x, 86, 18, 5);
      }
      ctx.fillStyle = 'rgba(200,230,240,0.22)';
      ctx.fillRect(28, 140, 200, 58);
      for (let row = 0; row < 2; row++) {
        for (let x = 36; x < 214; x += 36) {
          ctx.fillStyle = '#c9c9c9';
          ctx.fillRect(x, 150 + row * 24, 30, 16);
          ctx.fillStyle = rng.pick(['#f2c14e', '#e9a03b', '#f4f1de', '#d98c5f', '#8a5a2b']);
          for (let k = 0; k < 4; k++) ctx.fillRect(x + 3 + k * 6.5, 153 + row * 24, 5, 10);
        }
      }
    }
    ctx.fillStyle = '#7a5a3a';
    ctx.fillRect(22, h - 58, 212, 32);
    // shutter
    ctx.fillStyle = rng.pick(['#6f7f8f', '#8a6f4f', '#5f7a6a', '#7b6f8a']);
    ctx.fillRect(278, 66, 212, h - 92);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 70; y < h - 28; y += 8) ctx.fillRect(278, y, 212, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    for (let y = 73; y < h - 28; y += 8) ctx.fillRect(278, y, 212, 1);
    // pillars
    ctx.fillStyle = s.trim;
    for (const x of [0, 244, 500]) ctx.fillRect(x, 40, 14, h - 40);
    ctx.fillRect(0, 40, w, 16);
  });
}

export function awningTexture(): THREE.Texture {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c9c9c9';
    for (let x = 0; x < w; x += 16) ctx.fillRect(x, 0, 8, h);
  });
}

export interface Atlas {
  texture: THREE.Texture;
  /** [u0, v0, u1, v1] for cell i */
  rect(i: number): [number, number, number, number];
  count: number;
}

function atlas(cols: number, rows: number, cellW: number, cellH: number, drawCell: (ctx: Ctx, i: number, w: number, h: number) => void): Atlas {
  const texture = canvasTexture(
    cols * cellW,
    rows * cellH,
    (ctx) => {
      for (let i = 0; i < cols * rows; i++) {
        ctx.save();
        ctx.translate((i % cols) * cellW, Math.floor(i / cols) * cellH);
        ctx.beginPath();
        ctx.rect(0, 0, cellW, cellH);
        ctx.clip();
        drawCell(ctx, i, cellW, cellH);
        ctx.restore();
      }
    },
    false,
  );
  return {
    texture,
    count: cols * rows,
    rect(i) {
      const k = ((i % (cols * rows)) + cols * rows) % (cols * rows);
      const cx = k % cols;
      const cy = Math.floor(k / cols);
      const pad = 0.002;
      return [cx / cols + pad, 1 - (cy + 1) / rows + pad, (cx + 1) / cols - pad, 1 - cy / rows - pad];
    },
  };
}

function fitText(ctx: Ctx, text: string, maxWidth: number, start: number, weight = '800', family = "'Trebuchet MS', 'Noto Sans', system-ui, sans-serif"): void {
  let size = start;
  do {
    ctx.font = `${weight} ${size}px ${family}`;
    size -= 2;
  } while (ctx.measureText(text).width > maxWidth && size > 10);
}

/** Fictional shop names in the three scripts seen on a Kolkata street. */
const SHOP_SIGNS: { main: string; sub: string; bg: string; fg: string }[] = [
  { main: 'शर्मा जी चाय कॉर्नर', sub: 'SHARMA JI CHAI CORNER', bg: '#b3261e', fg: '#ffe9a8' },
  { main: 'মিষ্টি মহল', sub: 'MISHTI MAHAL · SWEETS', bg: '#f2c14e', fg: '#5a1a1a' },
  { main: 'PAPPU PUNCTURE', sub: 'हवा · पंचर · टायर', bg: '#1b3a5c', fg: '#ffffff' },
  { main: 'Gupta General Store', sub: 'गुप्ता जनरल स्टोर', bg: '#2f6b4f', fg: '#fff4cf' },
  { main: 'বই ঘর', sub: 'BOI GHAR · OLD & NEW BOOKS', bg: '#f4ead2', fg: '#7a1f1f' },
  { main: 'RAJU TAILORS', sub: 'सूट · कुर्ता · ब्लाउज़', bg: '#5b2a86', fg: '#ffd166' },
  { main: 'Lucky Mobile Repair', sub: 'लकी मोबाइल रिपेयर', bg: '#0e7c86', fg: '#ffffff' },
  { main: 'अन्नपूर्णा भोजनालय', sub: 'ANNAPURNA BHOJANALAYA', bg: '#d1495b', fg: '#fff8e1' },
  { main: 'চা ও আড্ডা', sub: 'CHA-O-ADDA', bg: '#3a2d22', fg: '#f2c14e' },
  { main: 'NEW BHARAT MEDICAL', sub: 'न्यू भारत मेडिकल', bg: '#ffffff', fg: '#1d7a3a' },
  { main: 'Sangeet Radio House', sub: 'संगीत रेडियो हाउस', bg: '#22223b', fg: '#f2e9e4' },
  { main: 'दुल्हन साड़ी सेंटर', sub: 'DULHAN SAREE CENTRE', bg: '#c2185b', fg: '#ffe082' },
  { main: 'MAMA MOMO', sub: 'গরম গরম মোমো', bg: '#ef6c00', fg: '#ffffff' },
  { main: 'Tip Top Hair Saloon', sub: 'टिप टॉप हेयर सैलून', bg: '#264653', fg: '#e9c46a' },
  { main: 'বেঙ্গল সুইটস', sub: 'BENGAL SWEETS & SNACKS', bg: '#8d1c1c', fg: '#ffe9a8' },
  { main: 'Chatterjee Opticals', sub: 'চ্যাটার্জি অপটিক্যালস', bg: '#e0e1dd', fg: '#0d1b2a' },
];

export function shopSignAtlas(): Atlas {
  return atlas(2, 8, 512, 128, (ctx, i, w, h) => {
    const s = SHOP_SIGNS[i % SHOP_SIGNS.length];
    ctx.fillStyle = s.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = s.fg;
    ctx.lineWidth = 5;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.fillStyle = s.fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, s.main, w - 50, 58);
    ctx.fillText(s.main, w / 2, 50);
    fitText(ctx, s.sub, w - 60, 26, '700');
    ctx.fillText(s.sub, w / 2, 98);
  });
}

export function stallSignAtlas(names: string[]): Atlas {
  const palette = ['#b3261e', '#1b3a5c', '#2f6b4f', '#5b2a86', '#ef6c00', '#8d1c1c', '#0e7c86'];
  return atlas(2, Math.max(1, Math.ceil(names.length / 2)), 512, 96, (ctx, i, w, h) => {
    const name = names[i] ?? '';
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillRect(0, 0, w, 6);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, name, w - 30, 46);
    ctx.fillText(name, w / 2, h / 2);
  });
}

export function clockTexture(): THREE.Texture {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#efe6cf';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fffdf5';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 108, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#3a2d22';
      ctx.stroke();
      ctx.fillStyle = '#3a2d22';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.save();
        ctx.translate(w / 2 + Math.sin(a) * 88, h / 2 - Math.cos(a) * 88);
        ctx.rotate(a);
        ctx.fillRect(-4, -11, 8, 22);
        ctx.restore();
      }
      const hand = (angle: number, len: number, width: number) => {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(angle);
        ctx.fillRect(-width / 2, -len, width, len + 10);
        ctx.restore();
      };
      hand((10 / 12) * Math.PI * 2 + 0.09, 58, 10);
      hand((10 / 60) * Math.PI * 2, 86, 6);
    },
    false,
  );
}

/** Decals on the auto: the slogan on the rear hood and the fictional number plates. */
export function autoDecalTexture(plate: string): THREE.Texture {
  return canvasTexture(
    512,
    256,
    (ctx, w) => {
      ctx.fillStyle = '#111214';
      ctx.fillRect(0, 0, w, 128);
      ctx.fillStyle = '#ffd23f';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = "italic 800 46px 'Trebuchet MS', system-ui, sans-serif";
      ctx.fillText('Meter Down, Masti On!', w / 2, 62);
      ctx.strokeStyle = '#e84a9c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(60, 104);
      ctx.quadraticCurveTo(w / 2, 122, w - 60, 104);
      ctx.stroke();
      ctx.fillStyle = '#f7d21a';
      ctx.fillRect(0, 128, w, 128);
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 134, w - 12, 116);
      ctx.fillStyle = '#111';
      ctx.font = "800 78px 'Courier New', monospace";
      ctx.fillText(plate, w / 2, 196);
    },
    false,
  );
}

/** A soft hazy afternoon sky as an equirectangular image, used for both background and reflections. */
export function skyTexture(): THREE.Texture {
  const t = canvasTexture(
    1024,
    512,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2f6fc4');
      g.addColorStop(0.3, '#6aa6e3');
      g.addColorStop(0.46, '#c9dbe6');
      g.addColorStop(0.5, '#f1dfc0');
      g.addColorStop(0.53, '#c9b596');
      g.addColorStop(1, '#8a7a66');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // sun glow
      const sx = w * 0.62;
      const sy = h * 0.3;
      const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, 190);
      sun.addColorStop(0, 'rgba(255,250,225,1)');
      sun.addColorStop(0.08, 'rgba(255,240,200,0.75)');
      sun.addColorStop(1, 'rgba(255,230,180,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h * 0.55);
      // clouds
      const rng = makeRng(31);
      for (let i = 0; i < 26; i++) {
        const cx = rng() * w;
        const cy = rng.range(h * 0.12, h * 0.42);
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = `rgba(255,255,255,${rng.range(0.05, 0.16)})`;
          ctx.beginPath();
          ctx.ellipse(cx + rng.range(-50, 50), cy + rng.range(-8, 8), rng.range(30, 80), rng.range(8, 20), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    false,
  );
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

export function labelTexture(text: string, color = '#ffffff', bg = 'rgba(20,20,24,0.72)'): THREE.Texture {
  return canvasTexture(
    256,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(4, 8, w - 8, h - 16, 22);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      fitText(ctx, text, w - 36, 30);
      ctx.fillText(text, w / 2, h / 2 + 1);
    },
    false,
  );
}
