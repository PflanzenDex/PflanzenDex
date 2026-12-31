// Ownership of species ("gefangen") derived from the specimens (US-POK-06, P-01): nothing is stored. Caught means at
// least one active specimen of the account refers to the species (the same `isActive` rule as everywhere,
// US-BES-07). A specimen of a linked cultivar entry counts for its species (US-VAR-02). A specimen without an epithet
// or with an unreadable species does not count, but is named with what fixes it instead of vanishing (P-09, P-10). Only
// the data of the account flows in (P-04).
import type { Species } from "../../catalog";
import { isActive, type SpecimenRow } from "../../collection";
import { earliest, specimenCatchDate } from "./catch-date";
import { countedAs, cultivarCards, cultivarsOf, readParents, type SpeciesRead } from "./cultivars";
import { speciesKey } from "./species-key";
import type {
  CatchDate,
  CaughtSpecies,
  Ownership,
  OwnershipDependencies,
  UnidentifiedSpecimen,
} from "../types";

const NEXT_ACTION = "Bestimme die Art, dann zählt sie.";

const unidentified = (z: SpecimenRow, latinName: string | null): UnidentifiedSpecimen => ({
  specimenId: z.id,
  specimenName: z.name,
  latinName,
  text:
    latinName === null
      ? `Die Art von „${z.name}“ ist nicht lesbar, die Pflanze zählt noch nicht.`
      : `„${z.name}“ (${latinName}) hat noch keine bestimmte Art, die Pflanze zählt noch nicht.`,
  nextAction: NEXT_ACTION,
});

/** Species per species ID for the account (unreadable species are `null`). */
async function readSpecies(
  deps: OwnershipDependencies,
  userId: string,
  rows: readonly SpecimenRow[],
) {
  const ids = [...new Set(rows.map((z) => z.speciesId))];
  const read = await deps.species.findMany(userId, ids);
  return new Map(ids.map((id, i) => [id, read[i] ?? null] as const));
}

/** German name, family, difficulty and source shown in the list, on the card and in the details. */
interface Details {
  source: string | null;
  germanName: string | null;
  familyLatin: string | null;
  familyGerman: string | null;
  difficulty: number | null;
}
/** Known values win over unknown ones; the plain species (no cultivar chip) wins over a cultivar, so the order of the specimens does not matter. */
const merged = (have: Details, s: Species, plain: boolean): Details => {
  const [first, second] = plain ? [s, have] : [have, s];
  return {
    source: first.source ?? second.source,
    germanName: first.germanName ?? second.germanName,
    familyLatin: first.familyLatin ?? second.familyLatin,
    familyGerman: first.familyGerman ?? second.familyGerman,
    difficulty: first.difficulty ?? second.difficulty,
  };
};

const NONE: Details = {
  source: null,
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  difficulty: null,
};

/** Catch date per species key across ALL specimens, archived too (US-POK-07). */
function catchDates(
  all: readonly SpecimenRow[],
  read: SpeciesRead,
  parents: SpeciesRead,
  timeZone: string,
): Map<string, CatchDate> {
  const per = new Map<string, CatchDate[]>();
  for (const z of all) {
    const row = read.get(z.speciesId) ?? null;
    const name = row === null ? null : countedAs(row, parents).latinName;
    const species = name === null ? null : speciesKey(name).species;
    if (species === null) continue;
    per.set(species, [...(per.get(species) ?? []), specimenCatchDate(z, timeZone)]);
  }
  return new Map([...per].map(([species, dates]) => [species, earliest(dates)]));
}

interface Entry extends Details {
  /** The plain species (no cultivar chip) represents the card; a cultivar only until a plain one shows up. */
  speciesId: string;
  plain: boolean;
  genus: string;
  chips: Set<string>;
  count: number;
}

/**
 * The key a specimen of `row` counts under: the species it counts as needs both genus and epithet (US-POK-06), else
 * `null`. The chip comes from the specimen's own name; `card` is the plain species before a cultivar.
 */
function countable(row: Species, parents: SpeciesRead) {
  const card = countedAs(row, parents);
  const key = speciesKey(card.latinName);
  if (key.species === null || key.genus === null) return null;
  const { chip } = speciesKey(row.latinName);
  return {
    species: key.species,
    genus: key.genus,
    chip,
    card,
    plain: card !== row || chip === null,
  };
}

/** The entry of a species after one more specimen joined it. */
function addSpecimen(
  have: Entry | undefined,
  key: NonNullable<ReturnType<typeof countable>>,
): Entry {
  const entry = have ?? {
    ...NONE,
    speciesId: key.card.id,
    plain: false,
    genus: key.genus,
    chips: new Set(),
    count: 0,
  };
  if (key.chip !== null) entry.chips.add(key.chip);
  return {
    ...entry,
    ...merged(entry, key.card, key.plain),
    speciesId: key.plain && !entry.plain ? key.card.id : entry.speciesId,
    plain: entry.plain || key.plain,
    count: entry.count + 1,
  };
}

/** Splits the active specimens into caught species (by key) and the ones that cannot count yet (P-10). */
function collect(rows: readonly SpecimenRow[], read: SpeciesRead, parents: SpeciesRead) {
  const caught = new Map<string, Entry>();
  const open: UnidentifiedSpecimen[] = [];
  // Fixed order, so which cultivar represents a card never depends on the order of the specimens.
  const ordered = [...rows].sort(
    (a, b) =>
      (read.get(a.speciesId)?.latinName ?? "").localeCompare(
        read.get(b.speciesId)?.latinName ?? "",
        "de",
      ) || a.id.localeCompare(b.id),
  );
  for (const z of ordered) {
    const row = read.get(z.speciesId) ?? null;
    const key = row === null ? null : countable(row, parents);
    if (key === null) {
      open.push(unidentified(z, row?.latinName ?? null));
      continue;
    }
    caught.set(key.species, addSpecimen(caught.get(key.species), key));
  }
  return { caught, open };
}

export async function pokedexOwnership(
  deps: OwnershipDependencies,
  userId: string,
  timeZone: string,
): Promise<Ownership> {
  const all = await deps.specimens.list(userId);
  const read = await readSpecies(deps, userId, all);
  const parents = await readParents(deps, userId, read);
  const dates = catchDates(all, read, parents, timeZone);
  const active = all.filter(isActive);
  const { caught, open } = collect(active, read, parents);
  const cultivars = cultivarCards({ all, active }, { read, parents }, timeZone);
  const byName = (a: string, b: string) => a.localeCompare(b, "de");
  const list: CaughtSpecies[] = [...caught]
    .map(([species, e]) => ({
      species,
      ...cultivarsOf(cultivars, species),
      speciesId: e.speciesId,
      source: e.source,
      genus: e.genus,
      chips: [...e.chips].sort(byName),
      specimenCount: e.count,
      caughtDate: dates.get(species) ?? { date: null, source: "unknown" as const },
      germanName: e.germanName,
      familyLatin: e.familyLatin,
      familyGerman: e.familyGerman,
      genusSpeciesCount: null,
      difficulty: e.difficulty,
    }))
    .sort((a, b) => byName(a.species, b.species));
  return {
    caught: list,
    unidentified: open.sort((a, b) => byName(a.specimenName, b.specimenName)),
  };
}
