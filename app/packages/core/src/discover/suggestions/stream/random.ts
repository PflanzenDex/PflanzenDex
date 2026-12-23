// Seeded random numbers of the stack (US-ENT-12, FR-ENT-05): the same seed gives the same draw. No Math.random and no
// clock: the seed is the account, its decisions and the position in the stack.

/** FNV-1a offset basis and prime (32-bit). */
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
/** The mulberry32 increment and mixing constants. */
const MULBERRY_STEP = 0x6d2b79f5;
const MIX_SHIFT_A = 15;
const MIX_SHIFT_B = 7;
const MIX_SHIFT_C = 14;
const MIX_FACTOR = 61;
/** 2^32, the size of the 32-bit range. */
const UINT32_RANGE = 4294967296;

/** FNV-1a hash of a text to 32 bits. */
export function hashOf(text: string): number {
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

/** A generator of numbers in [0, 1) from a 32-bit seed (mulberry32). */
export function randomOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + MULBERRY_STEP) | 0;
    let t = Math.imul(a ^ (a >>> MIX_SHIFT_A), 1 | a);
    t = (t + Math.imul(t ^ (t >>> MIX_SHIFT_B), MIX_FACTOR | t)) ^ t;
    return ((t ^ (t >>> MIX_SHIFT_C)) >>> 0) / UINT32_RANGE;
  };
}

/**
 * The index that the number `r` in [0, 1) picks among the weights: each index is chosen with its share of the sum.
 * Returns -1 when no weight is positive.
 */
export function pickOf(weights: readonly number[], r: number): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  let left = total * r;
  let last = -1;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i] ?? 0;
    if (w <= 0) continue;
    last = i;
    left -= w;
    if (left < 0) return i;
  }
  return last;
}
