// The taxonomy tree as the progress reads it (US-POK-10, US-POK-11): one row per species of the tree with its family,
// genus and order and the German name of the approved catalog. `GET /pokedex/tree` answers these rows; the rank totals
// and the milestone groups are derived from them on demand, never stored (P-01). Unknown values stay `null` (P-08).
import { germanFamilies, shortGermanName, type SpeciesFacts, type TaxonCardRow } from "../cards";
import type { MilestoneTree, TreeGroup, TreeSpecies } from "../milestones";
import type { TreeTotals } from "./rank";

/**
 * One species of the tree; `null` = unknown (P-08). `german` is the short German name (US-POK-09). `speciesId` is the id of
 * the approved species in the catalog, `null` for a species of the tree that has none, so it has no species page.
 */
export interface TreeRow {
  readonly speciesId: string | null;
  readonly latin: string;
  readonly german: string | null;
  readonly family: string | null;
  /** German name of `family` as the catalog states it (F-0222); absent or `null` = unknown (P-08). */
  readonly familyGerman?: string | null;
  readonly genus: string;
  readonly order: string | null;
}

/** The tree as `GET /pokedex/tree` answers it; `null` before the first taxonomy build. */
export interface PokedexTree {
  readonly species: readonly TreeRow[];
}

const byLatin = (a: { readonly latin: string }, b: { readonly latin: string }) =>
  a.latin.localeCompare(b.latin, "de");

/**
 * The tree rows of the account's progress: the built tree with the German name and the catalog id of each species (the first
 * approved fact wins, as for the collector cards). Sorted by Latin name, so every read answers alike (US-POK-11).
 */
export function pokedexTreeOf(
  species: readonly TaxonCardRow[] | null,
  facts: readonly SpeciesFacts[],
): PokedexTree | null {
  if (species === null) return null;
  const known = new Map<string, SpeciesFacts>();
  for (const f of facts) {
    if (!known.has(f.latinName)) known.set(f.latinName, f);
  }
  const families = germanFamilies(facts);
  return {
    species: species
      .map((t) => ({
        speciesId: known.get(t.latinName)?.speciesId ?? null,
        latin: t.latinName,
        german: shortGermanName(known.get(t.latinName)?.germanName ?? null),
        family: t.family,
        familyGerman: families.get(t.family ?? "") ?? null,
        genus: t.genus,
        order: t.order,
      }))
      .toSorted(byLatin),
  };
}

/**
 * The totals of the collector rank (US-POK-10): every species of the tree, the caught species that are in the tree (the
 * count the rank and "N / M" use, so a caught species outside the tree never lifts the percentage above 100), the distinct
 * orders of the tree and the orders with a caught species. A species without order counts as a species but not as an
 * order, as the milestones do. A Latin name that the tree holds twice counts once.
 */
export function treeTotalsOf(rows: readonly TreeRow[], caught: ReadonlySet<string>): TreeTotals {
  const species = new Map(rows.map((r) => [r.latin, r] as const));
  const orders = new Set<string>();
  const discovered = new Set<string>();
  let speciesCaught = 0;
  for (const r of species.values()) {
    const isCaught = caught.has(r.latin);
    if (isCaught) speciesCaught += 1;
    if (r.order === null) continue;
    orders.add(r.order);
    if (isCaught) discovered.add(r.order);
  }
  return {
    speciesTotal: species.size,
    speciesCaught,
    orderTotal: orders.size,
    ordersDiscovered: discovered.size,
  };
}

/**
 * The groups the milestones count (US-POK-11): the families, genera and orders of the tree, each with its species. A
 * family carries its German name where the catalog states one (F-0222); a genus or an order has none, so its title is
 * the Latin name. The groups stand in the order of the names they show. A species without family or order is in no such
 * group, so it has no milestone of that kind.
 */
export function milestoneTreeOf(rows: readonly TreeRow[]): MilestoneTree {
  return {
    families: groupsOf(
      rows,
      (r) => r.family,
      (r) => r.familyGerman,
    ),
    genera: groupsOf(rows, (r) => r.genus),
    orders: groupsOf(rows, (r) => r.order),
  };
}

/** The name a group shows: its German one, else the Latin one (issue 1985). */
const shownName = (g: TreeGroup) => g.german ?? g.name;

function groupsOf(
  rows: readonly TreeRow[],
  key: (r: TreeRow) => string | null,
  germanOf: (r: TreeRow) => string | null | undefined = () => null,
): TreeGroup[] {
  const groups = new Map<string, TreeSpecies[]>();
  const german = new Map<string, string>();
  for (const r of rows) {
    const name = key(r);
    if (name === null) continue;
    const members = groups.get(name) ?? [];
    members.push({ latin: r.latin, german: r.german, speciesId: r.speciesId });
    groups.set(name, members);
    const own = germanOf(r);
    if (own) german.set(name, own);
  }
  return [...groups]
    .map(([name, species]) => ({
      name,
      german: german.get(name) ?? null,
      species: species.toSorted(byLatin),
    }))
    .toSorted(
      (a, b) =>
        shownName(a).localeCompare(shownName(b), "de") || a.name.localeCompare(b.name, "de"),
    );
}
