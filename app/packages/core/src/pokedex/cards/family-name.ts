/** The family as a keeper reads it (F-0222): the German name, else the Latin one, else `null` (P-08: never invented). */
export function familyName(
  german: string | null | undefined,
  latin: string | null | undefined,
): string | null {
  return german || latin || null;
}

/** The facts of a species that name its family. */
interface FamilyFacts {
  readonly familyLatin?: string | null;
  readonly familyGerman?: string | null;
}

/**
 * The German name of each Latin family the catalog names: from the first approved species that states both names. The read
 * orders the facts, so every read answers alike. A German name without its Latin family names no family (P-08).
 */
export function germanFamilies(facts: readonly FamilyFacts[]): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const { familyLatin, familyGerman } of facts) {
    if (familyLatin && familyGerman && !names.has(familyLatin))
      names.set(familyLatin, familyGerman);
  }
  return names;
}
