// The catalog facts per Latin name, the same pick for the collector cards and the tree rows (US-POK-01, US-POK-11).
import type { SpeciesFacts } from "./collector-cards";

/**
 * Two approved species may share a Latin name (no database rule forbids it). The first fact given wins; the read orders
 * the facts by Latin name and id, so every read takes the same species.
 */
export function firstFactByName(facts: readonly SpeciesFacts[]): ReadonlyMap<string, SpeciesFacts> {
  const known = new Map<string, SpeciesFacts>();
  for (const f of facts) {
    if (!known.has(f.latinName)) known.set(f.latinName, f);
  }
  return known;
}
