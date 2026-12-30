import { describe, expect, it } from 'vitest';
import { CONVOY, PHOTO_SPOTS, convoyBonus, distanceOffRoad, getCity, isInviteCode, largestGroup, makeInviteCode, normalizeInviteCode } from '../src/index.ts';

describe('invite codes', () => {
  it('are five characters without look-alikes', () => {
    for (let i = 0; i < 500; i++) {
      const code = makeInviteCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
      expect(isInviteCode(code)).toBe(true);
    }
  });

  it('are cleaned up from what a player types', () => {
    expect(normalizeInviteCode(' ab-cd e ')).toBe('ABCDE');
    expect(normalizeInviteCode('abcdefgh')).toBe('ABCDE');
    // 0, O, 1 and I are never part of a code, so they are dropped rather than guessed at.
    expect(normalizeInviteCode('a0o1ib')).toBe('AB');
    expect(isInviteCode('ABCD')).toBe(false);
    expect(isInviteCode('abcde')).toBe(false);
    expect(isInviteCode('ABCD0')).toBe(false);
  });
});

describe('convoy grouping', () => {
  const at = (x: number, z = 0) => ({ x, z });

  it('needs two autos', () => {
    expect(largestGroup([], 32)).toEqual([]);
    expect(largestGroup([at(0)], 32)).toEqual([]);
    expect(largestGroup([at(0), at(40)], 32)).toEqual([]);
    expect(largestGroup([at(0), at(32)], 32)).toEqual([0, 1]);
  });

  it('accepts a chain: each auto near the next one', () => {
    expect(largestGroup([at(0), at(30), at(60), at(90)], 32)).toEqual([0, 1, 2, 3]);
  });

  it('leaves a straggler out and picks the bigger group', () => {
    expect(largestGroup([at(0), at(200), at(10), at(215), at(20)], 32)).toEqual([0, 2, 4]);
  });

  it('pays more in a bigger convoy', () => {
    expect(convoyBonus(2)).toBe(7);
    expect(convoyBonus(8)).toBe(19);
  });
});

describe('photo spots', () => {
  it('are on a road, inside the district, away from junctions', () => {
    const city = getCity();
    for (const spot of PHOTO_SPOTS) {
      expect(distanceOffRoad(city, spot.x, spot.z)).toBeLessThan(0.5);
      expect(Math.abs(spot.x)).toBeLessThanOrEqual(city.half);
      expect(Math.abs(spot.z)).toBeLessThanOrEqual(city.half);
      for (const n of city.nodes) expect(Math.hypot(n.x - spot.x, n.z - spot.z)).toBeGreaterThan(CONVOY.photoRadius);
    }
  });
});
