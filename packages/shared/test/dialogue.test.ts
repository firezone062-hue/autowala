import { describe, expect, it } from 'vitest';
import { LINE_MEMORY, PERSONALITIES, PERSONALITY_IDS, makeRng, pickLine, rememberLine } from '../src/index.ts';
import type { LineMoment } from '../src/index.ts';

/** How many lines every personality has for each moment. */
const LINE_COUNTS: Record<LineMoment, number> = {
  greet: 8,
  mid: 8,
  happy: 8,
  upset: 8,
  arriveGood: 8,
  bump: 6,
  arriveBad: 6,
  special: 6,
};
const MOMENTS = Object.keys(LINE_COUNTS) as LineMoment[];
/** A line has to fit a speech bubble. */
const MAX_LINE_LENGTH = 64;

const allLines = PERSONALITY_IDS.flatMap((id) =>
  MOMENTS.flatMap((moment) => PERSONALITIES[id].lines[moment].map((line) => ({ id, moment, line }))),
);

describe('passenger lines', () => {
  it('six personalities, each with the full set', () => {
    expect(PERSONALITY_IDS).toHaveLength(6);
    for (const id of PERSONALITY_IDS) {
      const lines = PERSONALITIES[id].lines;
      expect(Object.keys(lines).sort(), id).toEqual([...MOMENTS].sort());
      for (const moment of MOMENTS) {
        expect(lines[moment], `${id}.${moment}`).toHaveLength(LINE_COUNTS[moment]);
      }
    }
    expect(allLines).toHaveLength(6 * 58);
  });

  it('are never empty and fit a speech bubble', () => {
    for (const { id, moment, line } of allLines) {
      const where = `${id}.${moment}: "${line}"`;
      expect(line.length, where).toBeGreaterThan(0);
      expect(line.length, where).toBeLessThanOrEqual(MAX_LINE_LENGTH);
      expect(line, where).toBe(line.trim());
      expect(line, where).not.toMatch(/\s{2,}/);
    }
  });

  it('are Hinglish in plain Latin script', () => {
    for (const { id, moment, line } of allLines) {
      expect(line, `${id}.${moment}`).toMatch(/^[\x20-\x7e]+$/);
    }
  });

  it('are unique across all personalities', () => {
    const seen = new Map<string, string>();
    for (const { id, moment, line } of allLines) {
      const key = line.toLowerCase();
      expect(seen.get(key), `"${line}" is in ${id}.${moment} and in`).toBeUndefined();
      seen.set(key, `${id}.${moment}`);
    }
    expect(seen.size).toBe(allLines.length);
  });
});

describe('pickLine', () => {
  it('returns an empty string for an empty pool', () => {
    expect(pickLine([], [], () => 0.5)).toBe('');
    expect(pickLine([], ['a', 'b'], () => 0.5)).toBe('');
  });

  it('skips the lines said recently', () => {
    const pool = ['a', 'b', 'c', 'd'];
    for (const random of [() => 0, () => 0.5, () => 0.999999]) {
      expect(pickLine(pool, ['a', 'b', 'c'], random)).toBe('d');
    }
    expect(pickLine(pool, ['b', 'c'], () => 0)).toBe('a');
    expect(pickLine(pool, ['b', 'c'], () => 0.999999)).toBe('d');
  });

  it('stays inside the pool even if the generator returns exactly 1', () => {
    expect(pickLine(['a', 'b', 'c'], [], () => 1)).toBe('c');
  });

  it('falls back to the line said longest ago when the pool is smaller than the memory', () => {
    // recent is oldest first.
    expect(pickLine(['a', 'b', 'c'], ['b', 'c', 'a'], () => 0.9)).toBe('b');
    expect(pickLine(['a', 'b'], ['x', 'a', 'y', 'b', 'z'], () => 0.9)).toBe('a');
    // A line said twice counts from its latest saying.
    expect(pickLine(['a', 'b'], ['a', 'b', 'a'], () => 0)).toBe('b');
    expect(pickLine(['only'], ['only'], () => 0.3)).toBe('only');
  });

  it('cycles a small pool in order, so the gap between repeats is as long as it can be', () => {
    const pool = ['a', 'b', 'c'];
    const recent: string[] = [];
    const rng = makeRng(7);
    const said: string[] = [];
    for (let i = 0; i < 30; i++) {
      const line = pickLine(pool, recent, rng);
      rememberLine(recent, line);
      said.push(line);
    }
    for (let i = pool.length; i < said.length; i++) {
      expect(said[i]).toBe(said[i - pool.length]);
      expect(said[i]).not.toBe(said[i - 1]);
    }
  });

  it('reaches every line of a pool', () => {
    for (const id of PERSONALITY_IDS) {
      for (const moment of MOMENTS) {
        const pool = PERSONALITIES[id].lines[moment];
        const recent: string[] = [];
        const rng = makeRng(11);
        const used = new Set<string>();
        for (let i = 0; i < 400; i++) {
          const line = pickLine(pool, recent, rng);
          rememberLine(recent, line);
          used.add(line);
        }
        expect(used.size, `${id}.${moment}`).toBe(pool.length);
      }
    }
  });
});

describe('rememberLine', () => {
  it('keeps the last LINE_MEMORY lines, oldest first', () => {
    expect(LINE_MEMORY).toBe(5);
    const recent: string[] = [];
    for (const line of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) rememberLine(recent, line);
    expect(recent).toEqual(['c', 'd', 'e', 'f', 'g']);
  });
});

describe('a passenger over a long ride', () => {
  it('never repeats a line within five plays', () => {
    for (const [n, id] of PERSONALITY_IDS.entries()) {
      const rng = makeRng(2024 + n);
      const recent: string[] = [];
      const said: string[] = [];
      const used = new Set<string>();
      for (let i = 0; i < 3000; i++) {
        const moment = rng.pick(MOMENTS);
        const line = pickLine(PERSONALITIES[id].lines[moment], recent, rng);
        expect(line, `${id}.${moment}`).not.toBe('');
        expect(said.slice(-LINE_MEMORY), `${id} play ${i}: "${line}"`).not.toContain(line);
        rememberLine(recent, line);
        said.push(line);
        used.add(line);
      }
      // Sharing one memory across moments leaves no line unreachable.
      expect(used.size, id).toBe(58);
    }
  });
});
