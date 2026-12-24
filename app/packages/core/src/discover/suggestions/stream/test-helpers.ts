// The set-up of the stack tests (US-ENT-12): catalog rows, the wishes and postponements of the fakes and the deps of the
// stream. The decisions go through `discover.decide`, so the stack reads the same candidates the keeper decided on.
import { execute } from "../../../kernel";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import type { CollectorCard, TaxonCardRow } from "../../../pokedex";
import { readCollectorCards } from "../../../pokedex";
import {
  InMemorySpecimens,
  SpeciesStub,
  testSpecies,
} from "../../../collection/shared/test-helpers";
import { InMemoryWishes } from "../../../wishlist/test-helpers";
import { InMemoryPostponements } from "../../postponement/test-helpers";
import { discoverDecide } from "../../decide";
import type { StreamDependencies } from "./types";

/** The clock of every stream test: 2026-12-23 11:00 in Berlin. */
export const CLOCK = new Date("2026-12-23T10:00:00Z");
export const TZ = "Europe/Berlin";

/** Two letters per index, so that every species name stays alphabetic (a digit would not count as a catch). */
const letters = (i: number) =>
  String.fromCharCode(97 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26));

export const GENERA = [
  "Ficus",
  "Monstera",
  "Sansevieria",
  "Calathea",
  "Pilea",
  "Peperomia",
  "Hoya",
  "Aloe",
  "Haworthia",
  "Echeveria",
  "Crassula",
  "Begonia",
] as const;

/** The family of genus `g` of `GENERA`: six families, each with two genera. */
export const familyOf = (g: number) => `Familie${g % 6}`;

export const rowOf = (latinName: string, genus: string, family: string): TaxonCardRow => ({
  latinName,
  genus,
  family,
  order: "Ordnung",
  summary: null,
  summaryLanguage: null,
  imageUrl: null,
  pageUrl: null,
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});

/** Species `i` of the catalog: genus `GENERA[i % 12]`, so each genus holds `count / 12` species in round robin. */
export const speciesOf = (i: number) => {
  const g = i % GENERA.length;
  return {
    latinName: `${GENERA[g] ?? ""} ${letters(i)}`,
    genus: GENERA[g] ?? "",
    family: familyOf(g),
  };
};

/** The catalog rows of `count` species in the order of `speciesOf`. */
export const rowsOf = (count: number): TaxonCardRow[] =>
  Array.from({ length: count }, (_, i) => {
    const s = speciesOf(i);
    return rowOf(s.latinName, s.genus, s.family);
  });

const treeOf = (rows: readonly TaxonCardRow[], zones: Record<string, number>) => ({
  tree: async () => rows,
  facts: async () =>
    rows.map((r) => ({
      speciesId: `id-${r.latinName}`,
      latinName: r.latinName,
      germanName: null,
      difficulty: 2,
      lightZone: zones[r.latinName] ?? 3,
    })),
  appRarity: async () => ({ participants: 0, owners: new Map() }),
});

/** The catalog cards of the rows, read by the same reader as the stream (no species caught). */
export async function cardsOf(
  rows: readonly TaxonCardRow[],
  zones: Record<string, number> = {},
): Promise<CollectorCard[]> {
  return readCollectorCards(treeOf(rows, zones), "anna", []);
}

/** The deps of the stack tests: the stream deps plus the full wish fake that `discover.decide` writes to. */
export type TestDeps = StreamDependencies & { readonly wishStore: InMemoryWishes };

/** The deps of the stream: the catalog rows, the wishes and the postponements of the fakes; zone 3 unless named. */
export function depsOf(
  wishes: InMemoryWishes,
  rows: readonly TaxonCardRow[],
  postponements: InMemoryPostponements = new InMemoryPostponements(),
  zones: Record<string, number> = {},
): TestDeps {
  const species = new SpeciesStub(
    rows.map((r, i) => ({ species: testSpecies(`sp-${i}`, { latinName: r.latinName }) })),
  );
  return {
    ownership: { specimens: new InMemorySpecimens(), species },
    tree: treeOf(rows, zones),
    wishes,
    wishStore: wishes,
    postponements,
    clock: () => CLOCK,
  };
}

let counter = 0;
let tick = 0;

/**
 * A decision of the keeper through `discover.decide`. The postponement double counts Yes and No for `since` (DM-ENT-02),
 * as the database does, so each one is noted after the moment of the postponements before it.
 */
export async function decideAs(
  deps: TestDeps,
  memory: InMemoryPostponements,
  species: string,
  decision: "yes" | "no" | "later",
) {
  const userId = "anna";
  const r = await execute(
    discoverDecide({ ...deps, wishes: deps.wishStore, clock: deps.clock ?? (() => CLOCK) }),
    { idempotency: new InMemoryIdempotencyStore() },
    {
      context: { userId },
      input: { species, decision, timeZone: TZ },
      idempotencyKey: `k-${++counter}`,
    },
  );
  if (r.ok && decision !== "later") memory.noteDecision(userId, species, nextMoment());
  return r;
}

/** A moment after the clock, one millisecond later each time. */
export const nextMoment = (): Date => new Date(CLOCK.getTime() + ++tick);

export const names = (cards: readonly { species: string }[]) => cards.map((c) => c.species);

/** The Latin name of catalog species `i` (see `speciesOf`). */
export const speciesName = (i: number): string => speciesOf(i).latinName;

/** The card of a name among `cards`; a missing name fails the test. */
export function cardNamed(cards: readonly CollectorCard[], name: string): CollectorCard {
  const card = cards.find((c) => c.species === name);
  if (!card) throw new Error(`no card named ${name}`);
  return card;
}
