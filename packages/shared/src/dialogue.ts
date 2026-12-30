/** A passenger never repeats one of their last this-many lines. */
export const LINE_MEMORY = 5;

/**
 * Picks a line from `pool` that is not in `recent`, using `random` (returns 0..1, like Math.random).
 * If every line of the pool is in `recent` (a pool smaller than the memory), picks the one said longest ago.
 * `recent` is ordered oldest first. An empty pool gives ''.
 */
export function pickLine(pool: readonly string[], recent: readonly string[], random: () => number): string {
  if (pool.length === 0) return '';

  const fresh = pool.filter((line) => !recent.includes(line));
  if (fresh.length > 0) {
    // Math.random never returns 1, but a caller's generator might: keep the index inside the list.
    const index = Math.min(fresh.length - 1, Math.max(0, Math.floor(random() * fresh.length)));
    return fresh[index] ?? '';
  }

  // Every line was said recently. A line said twice counts from its latest saying.
  let oldest = pool[0] ?? '';
  let oldestAt = recent.lastIndexOf(oldest);
  for (const line of pool) {
    const at = recent.lastIndexOf(line);
    if (at < oldestAt) {
      oldest = line;
      oldestAt = at;
    }
  }
  return oldest;
}

/** Records `line` as said: appends it to `recent` and trims `recent` to the last LINE_MEMORY entries. Mutates `recent`. */
export function rememberLine(recent: string[], line: string): void {
  recent.push(line);
  if (recent.length > LINE_MEMORY) recent.splice(0, recent.length - LINE_MEMORY);
}
