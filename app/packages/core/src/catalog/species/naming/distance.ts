// Near-spelling distance between two normalized Latin names (US-BES-10, Q-164, issue 2081).

/** Edit distance of the near-spelling hint: at most two characters apart (starting value, assumption). */
export const NEAR_SPELLING_MAX_DISTANCE = 2;

/** The next row of the Levenshtein table for the character `char` of `a`; `previous` is the row before it. */
function nextRow(previous: readonly number[], char: string, b: string): number[] {
  const row = [(previous[0] ?? 0) + 1];
  for (let j = 1; j < previous.length; j++) {
    const cost = char === b.charAt(j - 1) ? 0 : 1;
    row.push(
      Math.min((previous[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost),
    );
  }
  return row;
}

/**
 * Levenshtein distance of two strings, where one insert, delete or replace of a character costs 1, or `null` when it
 * exceeds `max`. Pure; a transposition costs 2 (two replaces), as the owner's rule counts single edits. The table is
 * cut off as soon as no cell of a row can stay within `max`, so long, unrelated names stop early.
 */
export function editDistanceWithin(a: string, b: string, max: number): number | null {
  if (Math.abs(a.length - b.length) > max) return null;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (const char of a) {
    row = nextRow(row, char, b);
    if (Math.min(...row) > max) return null;
  }
  const distance = row[b.length] ?? 0;
  return distance <= max ? distance : null;
}
