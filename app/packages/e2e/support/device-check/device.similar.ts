// The hints for a refused value (issue 2504): the known ids that look like it. Pure.

/** Up to three ids that look like the unknown one (a shared prefix or a small edit distance): hints for a typo. */
export function similarOf(value: string, allowed: readonly string[]): string[] {
  const scored = allowed.map((id) => ({ id, d: editDistance(value, id) }));
  return scored
    .filter((s) => s.d <= Math.max(2, Math.floor(value.length / 3)) || s.id.startsWith(value))
    .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1))
    .slice(0, 3)
    .map((s) => s.id);
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j] ?? 0;
      row[j] = Math.min(up + 1, (row[j - 1] ?? 0) + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return row[b.length] ?? 0;
}
