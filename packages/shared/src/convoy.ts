/** Rules of Convoy mode. The server enforces them; the client reads them only to draw hints. */
export const CONVOY = {
  minPlayers: 2,
  /** Two autos count as "together" when they are at most this far apart, in metres. */
  linkDistance: 32,
  /** Seconds between the host pressing start and the convoy counting. */
  countdown: 3,
  /** m/s. The group has to be rolling at least this fast for distance to count. */
  minSpeed: 2.5,
  /** Metres driven together between two bonuses. */
  bonusEvery: 100,
  /** Coins each auto in the group gets per bonus: base + perAuto × group size. */
  bonusBase: 3,
  bonusPerAuto: 2,
  photoRadius: 16,
  /** Seconds the whole group must stand still on a photo spot. */
  photoHold: 2,
  photoCoins: 40,
  /** Seconds a convoy survives with fewer than two autos before the server ends it. */
  aloneGrace: 10,
} as const;

export interface PhotoSpot {
  id: number;
  label: string;
  x: number;
  z: number;
}

/** Group photo spots of Purana Bazaar. All of them are on a road, away from junctions. */
export const PHOTO_SPOTS: readonly PhotoSpot[] = [
  { id: 0, label: 'Ghanta Ghar', x: 19, z: 0 },
  { id: 1, label: 'Nadi Kinara', x: -41, z: 140 },
  { id: 2, label: 'Station Road', x: 107, z: -140 },
];

export function convoyBonus(groupSize: number): number {
  return CONVOY.bonusBase + CONVOY.bonusPerAuto * groupSize;
}

/**
 * The largest set of points in which every point is within `link` of at least one other
 * member (a chain counts: A near B, B near C). Returns indices into `points`.
 * A single auto is never a group, so the result is empty unless two or more are linked.
 */
export function largestGroup(points: readonly { x: number; z: number }[], link: number): number[] {
  const n = points.length;
  const seen = new Array<boolean>(n).fill(false);
  let best: number[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start]) continue;
    const group = [start];
    seen[start] = true;
    for (let i = 0; i < group.length; i++) {
      const a = points[group[i]!]!;
      for (let j = 0; j < n; j++) {
        if (seen[j]) continue;
        const b = points[j]!;
        if (Math.hypot(a.x - b.x, a.z - b.z) <= link) {
          seen[j] = true;
          group.push(j);
        }
      }
    }
    if (group.length > best.length) best = group;
  }
  return best.length >= 2 ? best.sort((a, b) => a - b) : [];
}
