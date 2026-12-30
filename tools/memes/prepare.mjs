/**
 * Builds the optional local "reaction sound" pack from a folder of MP3 clips.
 *
 *   node tools/memes/prepare.mjs [source folder]      (default: ~/Music/Meme-MP3)
 *
 * For every clip listed in tools/memes/pack.json it finds the sounding part, cuts it out of the
 * MP3 without re-encoding, measures how loud it is, and writes the cut file and a manifest to
 * apps/client/public/memes/. The game plays whatever that manifest lists and works the same
 * with no pack at all.
 *
 * The pack is local: the folder is in .gitignore. The clips are whatever you put in the source
 * folder, so the rights to them are yours to check before a build that contains them is published.
 *
 * Needs macOS (`afconvert` decodes the MP3 so the script can measure it). It cannot hear: from a
 * clip longer than the cap it keeps the loudest stretch, ended at a pause, and reports a blind
 * cut. Set `from` and `to` in pack.json for any clip whose cut is wrong.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const source = process.argv[2] ?? join(homedir(), 'Music', 'Meme-MP3');
const out = join(here, '../../apps/client/public/memes');
const pack = JSON.parse(readFileSync(join(here, 'pack.json'), 'utf8'));
const CAP = pack.cap ?? 6;
/** Frames kept before the wanted start: an MP3 cut from a longer one may decode its first frames badly. */
const LEAD = 0.1;
/** Every clip is brought to about this level (RMS of its loud parts, full scale = 1). */
const TARGET = 0.16;

if (!existsSync(source)) {
  console.error(`No folder at ${source}. Pass the folder with the clips as the first argument.`);
  process.exit(2);
}
try {
  execFileSync('which', ['afconvert'], { stdio: 'ignore' });
} catch {
  console.error('This script needs afconvert, which comes with macOS.');
  process.exit(2);
}

// ---------- MP3 frames ----------
const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Every Layer III frame of an MP3 file: where it is, how long, and how much sound it holds. */
function frames(buf) {
  let pos = 0;
  if (buf.toString('latin1', 0, 3) === 'ID3') pos = 10 + ((buf[6] & 0x7f) << 21) + ((buf[7] & 0x7f) << 14) + ((buf[8] & 0x7f) << 7) + (buf[9] & 0x7f);
  const list = [];
  while (pos + 4 <= buf.length) {
    const h = buf.readUInt32BE(pos);
    const version = (h >>> 19) & 3;
    const layer = (h >>> 17) & 3;
    const bitrate = (h >>> 12) & 15;
    const rate = (h >>> 10) & 3;
    if (h >>> 21 !== 0x7ff || version === 1 || layer !== 1 || bitrate === 0 || bitrate === 15 || rate === 3) {
      pos++;
      continue;
    }
    const v1 = version === 3;
    const hz = RATES[version][rate];
    const samples = v1 ? 1152 : 576;
    const length = Math.floor(((v1 ? 144 : 72) * BITRATES[v1 ? 1 : 2][bitrate] * 1000) / hz) + ((h >>> 9) & 1);
    if (pos + length > buf.length) break;
    list.push({ pos, length, seconds: samples / hz });
    pos += length;
  }
  // A leading Xing, Info or VBRI frame describes the file and holds no sound.
  if (list.length) {
    const first = buf.toString('latin1', list[0].pos, list[0].pos + Math.min(list[0].length, 200));
    if (/Xing|Info|VBRI/.test(first)) list.shift();
  }
  return list;
}

/** The frames that cover from..to seconds, as one buffer, and the time its first frame starts at. */
function cut(buf, list, from, to) {
  let t = 0;
  const parts = [];
  let startsAt = -1;
  for (const f of list) {
    if (t + f.seconds > from && t < to) {
      if (startsAt < 0) startsAt = t;
      parts.push(buf.subarray(f.pos, f.pos + f.length));
    }
    t += f.seconds;
  }
  return { bytes: Buffer.concat(parts), startsAt: Math.max(0, startsAt) };
}

// ---------- measuring ----------
const work = mkdtempSync(join(tmpdir(), 'memes-'));
const HZ = 16000;

/** The sound of an MP3 file as mono samples in -1..1. */
function decode(file) {
  const wav = join(work, 'x.wav');
  execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEI16@${HZ}`, '-c', '1', file, wav]);
  const b = readFileSync(wav);
  const at = b.indexOf('data') + 8;
  const n = Math.floor((b.length - at) / 2);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = b.readInt16LE(at + i * 2) / 32768;
  return s;
}

/**
 * The highest sample in a stretch of an MP3 file, at the rate and with the channels a browser
 * plays it. The mono, low-rate copy used for everything else rounds the peaks off.
 */
function peakOf(file, from, seconds) {
  const wav = join(work, 'p.wav');
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@44100', file, wav]);
  const b = readFileSync(wav);
  const channels = b.readUInt16LE(b.indexOf('fmt ') + 10);
  const at = b.indexOf('data') + 8;
  const first = at + Math.round(from * 44100) * channels * 2;
  const end = Math.min(b.length - 1, first + Math.round(seconds * 44100) * channels * 2);
  let peak = 0;
  for (let i = first; i < end; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i)));
  return peak / 32768;
}

/** RMS of each window of `seconds`. */
function envelope(s, seconds) {
  const win = Math.round(HZ * seconds);
  const env = [];
  for (let i = 0; i + win <= s.length; i += win) {
    let sum = 0;
    for (let k = i; k < i + win; k++) sum += s[k] * s[k];
    env.push(Math.sqrt(sum / win));
  }
  return env;
}

const percentile = (xs, p) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? 0;

/** Where the sounding part of a clip is, in seconds. Longer than the cap: ends at the last pause before it. */
function sounding(s) {
  const W = 0.02;
  const env = envelope(s, W);
  const loud = percentile(env, 0.95);
  const floor = Math.max(loud * 10 ** (-24 / 20), 10 ** (-50 / 20));
  const first = env.findIndex((v) => v >= floor);
  const last = env.findLastIndex((v) => v >= floor);
  if (first < 0) return null;
  let from = Math.max(0, first * W - 0.06);
  let to = Math.min(s.length / HZ, (last + 1) * W + 0.12);
  let blind = false;
  if (to - from > CAP) {
    blind = true;
    // Too long for a reaction: keep the stretch of CAP seconds with the most sound in it (the
    // earliest, if several are alike), since the line people know is rarely the quiet part.
    const span = Math.round(CAP / W);
    let sum = 0;
    let best = -1;
    let bestAt = first;
    for (let i = first; i <= last; i++) {
      sum += env[i] * env[i];
      if (i - span >= first) sum -= env[i - span] * env[i - span];
      const at = Math.max(first, i - span + 1);
      if (i - at + 1 >= Math.min(span, last - first + 1) && sum > best * 1.02) {
        best = sum;
        bestAt = at;
      }
    }
    // start on sound, and stop at the last pause (0.18 s or more of quiet) at least 2 s in
    let a = bestAt;
    while (a < last && env[a] < floor) a++;
    const end = Math.min(last, a + span - 1);
    let pauseAt = -1;
    let run = 0;
    for (let i = a; i <= end; i++) {
      run = env[i] < floor ? run + 1 : 0;
      if (run * W >= 0.18 && (i - run + 1 - a) * W >= 2) pauseAt = (i - run + 1) * W;
    }
    from = Math.max(0, a * W - 0.06);
    to = pauseAt > 0 ? pauseAt + 0.1 : Math.min(s.length / HZ, (end + 1) * W + 0.05);
  }
  return { from, to, blind };
}

// ---------- the pack ----------
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = readdirSync(source).filter((f) => f.toLowerCase().endsWith('.mp3'));
const manifest = [];
let bytes = 0;
console.log(' n  lang  from     to   plays  gain  events');
for (const c of pack.clips) {
  const name = files.find((f) => Number.parseInt(f, 10) === c.n);
  if (!name) {
    console.log(`${String(c.n).padStart(2)}  — no file in the source folder starts with this number; skipped`);
    continue;
  }
  const file = join(source, name);
  const buf = readFileSync(file);
  const list = frames(buf);
  const found = sounding(decode(file));
  if (!found || !list.length) {
    console.log(`${String(c.n).padStart(2)}  — silent or not an MP3; skipped (${name})`);
    continue;
  }
  const from = c.from ?? found.from;
  const to = c.to ?? found.to;
  const blind = found.blind && c.from === undefined && c.to === undefined;
  const piece = cut(buf, list, Math.max(0, from - LEAD), to + 0.05);
  const id = `m${String(c.n).padStart(2, '0')}`;
  writeFileSync(join(out, `${id}.mp3`), piece.bytes);
  const skip = from - piece.startsAt;
  // measured on the cut file itself, over the part that will be heard
  const heard = decode(join(out, `${id}.mp3`)).subarray(Math.round(skip * HZ), Math.round((skip + to - from) * HZ));
  const peak = peakOf(join(out, `${id}.mp3`), skip, to - from);
  const loud = percentile(envelope(heard, 0.05), 0.9);
  const gain = Math.min(TARGET / Math.max(loud, 1e-4), 0.9 / Math.max(peak, 1e-4), 16);
  manifest.push({ id, file: `${id}.mp3`, lang: c.lang, events: c.events, seconds: +(to - from).toFixed(2), skip: +skip.toFixed(3), gain: +gain.toFixed(2), ...(blind ? { blind: true } : {}) });
  bytes += piece.bytes.length;
  console.log(`${String(c.n).padStart(2)}  ${c.lang}  ${from.toFixed(2).padStart(6)} ${to.toFixed(2).padStart(6)}  ${(to - from).toFixed(1).padStart(4)}s  ${gain.toFixed(2).padStart(5)}  ${c.events.join(', ')}${blind ? '   ← BLIND CUT: longer than the cap, check by ear' : ''}   ${name}`);
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ clips: manifest }, null, 1) + '\n');
rmSync(work, { recursive: true, force: true });
console.log(`\n${manifest.length} clips, ${(bytes / 1024).toFixed(0)} KB, written to ${out}`);
