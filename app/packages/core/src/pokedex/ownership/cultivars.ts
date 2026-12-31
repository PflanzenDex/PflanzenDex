// A specimen of a cultivar entry that is linked to a species counts for that species, and the cultivar entry is a card of
// its own under it (US-VAR-02, FR-VAR-01). Derived from the specimens, nothing is stored (P-01). The cultivar never
// counts as a species.
import { isApprovedSpecies, type Species } from "../../catalog";
import type { SpecimenRow } from "../../collection";
import { earliest, specimenCatchDate } from "./catch-date";
import { speciesKey } from "./species-key";
import type { CaughtCultivar, OwnershipDependencies } from "../types";

export type SpeciesRead = ReadonlyMap<string, Species | null>;

/** The species the linked cultivar entries of `read` belong to, in one further read (NFR-12). */
export async function readParents(
  deps: OwnershipDependencies,
  userId: string,
  read: SpeciesRead,
): Promise<SpeciesRead> {
  const ids = [...new Set([...read.values()].flatMap((s) => s?.parentSpecies?.id ?? []))];
  if (ids.length === 0) return new Map();
  const parents = await deps.species.findMany(userId, ids);
  return new Map(ids.map((id, i) => [id, parents[i] ?? null] as const));
}

/** The `cultivars` of the caught species of a key; the field is absent without one. */
export function cultivarsOf(
  cards: ReadonlyMap<string, readonly CaughtCultivar[]>,
  species: string,
): { readonly cultivars?: readonly CaughtCultivar[] } {
  const list = cards.get(species);
  return list ? { cultivars: list } : {};
}

/** The species a specimen's species counts as: the species of a linked cultivar entry, else itself. */
export const countedAs = (row: Species, parents: SpeciesRead): Species =>
  (row.parentSpecies && parents.get(row.parentSpecies.id)) || row;

interface Card {
  readonly row: Species;
  count: number;
}

/** The approved linked cultivar entries with an active specimen, each with the key of the species it counts for. */
function cardsOf(active: readonly SpecimenRow[], read: SpeciesRead, parents: SpeciesRead) {
  const cards = new Map<string, Card & { key: string }>();
  for (const z of active) {
    const row = read.get(z.speciesId) ?? null;
    if (row === null || !isApprovedSpecies(row) || countedAs(row, parents) === row) continue;
    const key = speciesKey(countedAs(row, parents).latinName).species;
    if (key === null) continue;
    const card = cards.get(row.id) ?? { row, count: 0, key };
    cards.set(row.id, { ...card, count: card.count + 1 });
  }
  return cards;
}

/**
 * The cultivar cards per species key, ordered by their name. The caught date is the earliest across all specimens of the
 * entry, archived ones too (US-POK-07).
 */
export function cultivarCards(
  specimens: { readonly all: readonly SpecimenRow[]; readonly active: readonly SpecimenRow[] },
  species: { readonly read: SpeciesRead; readonly parents: SpeciesRead },
  timeZone: string,
): ReadonlyMap<string, readonly CaughtCultivar[]> {
  const cards = [...cardsOf(specimens.active, species.read, species.parents).values()].sort(
    (a, b) => a.row.latinName.localeCompare(b.row.latinName, "de"),
  );
  const per = new Map<string, CaughtCultivar[]>();
  for (const { row, count, key } of cards) {
    const dates = specimens.all
      .filter((z) => z.speciesId === row.id)
      .map((z) => specimenCatchDate(z, timeZone));
    per.set(key, [
      ...(per.get(key) ?? []),
      {
        speciesId: row.id,
        latinName: row.latinName,
        germanName: row.germanName,
        specimenCount: count,
        caughtDate: earliest(dates),
      },
    ]);
  }
  return per;
}
