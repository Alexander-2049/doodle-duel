/** Small deterministic string hash, used to derive stable "random" visuals (tilt, rough seed) from ids. */
export function hashString(value: string): number {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Deterministic value in [min, max] for a given key. */
export function seededBetween(key: string, min: number, max: number): number {
  return min + ((hashString(key) % 10_000) / 10_000) * (max - min)
}
