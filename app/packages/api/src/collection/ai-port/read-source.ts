import {
  derivedLocation,
  localToday,
  NO_TARGET_LOCATION,
  measurementView,
  speciesDisplayName,
  speciesExact,
  speciesLoad,
  speciesSearch,
  specimenArchived,
  specimenCards,
  specimenList,
  specimenLoad,
  type AddedNameSource,
  type CollectionReadSource,
  type SpecimenCard,
  type SpecimenItem,
  type SpeciesHit,
} from "@pflanzendex/core";
import {
  LocationPostgres,
  MeasurementsPostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  ZonePostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { cardsDependencies, type SpecimenOptions } from "../specimens/specimens-routes";

/** The archive of the app (`specimenArchived`) as items; marker and species id come from the same rows. */
async function archivedItems(
  specimens: SpecimenPostgres,
  species: SpeciesPostgres,
  userId: string,
): Promise<SpecimenItem[]> {
  const [entries, rows] = await Promise.all([
    specimenArchived({ specimens, species }, userId),
    specimens.list(userId),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  return entries.map((e) => ({
    id: e.id,
    name: e.name,
    speciesId: byId.get(e.id)?.speciesId ?? "",
    speciesName: e.speciesName,
    marker: byId.get(e.id)?.marker ?? null,
    status: "archived",
    location: null,
    lightZone: null,
    lightZoneSource: null,
    caughtAt: e.caughtAt,
    archivedAt: e.archivedAt,
  }));
}

/** Species of the app's search as the AI items: the own specimens of each species are counted from `mine`. */
const itemsOf = (hits: readonly SpeciesHit[], mine: readonly { readonly speciesId: string }[]) =>
  hits.map((s) => ({
    id: s.id,
    latinName: s.latinName,
    germanName: s.germanName,
    synonyms: s.synonyms,
    reviewStatus: s.reviewStatus,
    own: s.own,
    specimens: mine.filter((m) => m.speciesId === s.id).length,
  }));

/** A card of the app (`specimenCards`) as an item. */
const cardItem = (c: SpecimenCard): SpecimenItem => ({
  id: c.id,
  name: c.name,
  speciesId: c.speciesId,
  speciesName: c.speciesName,
  marker: c.marker,
  status: c.status,
  location: c.location,
  lightZone: c.lightZone,
  lightZoneSource: c.lightZoneSource,
  caughtAt: c.caughtAt,
  archivedAt: null,
});

/**
 * The reads of the AI interface over the catalog and the collection (US-KI-11, KI-R10): every method calls the same
 * function as the app's own route (FR-KI-14): `GET /species` (`speciesSearch`), `GET /species/:id` (`speciesLoad`),
 * `GET /specimens/cards` (`specimenCards`), `GET /specimens/archived` (`specimenArchived`), `GET /specimens/:id`
 * (`specimenLoad`), `GET /locations`, `GET /light-zones` and `GET /specimens/:id/measurements` (`measurementView`).
 * No second code path; everything runs under the account (P-04).
 */
export function collectionReadSourceFor(
  pool: Pool,
  opt: SpecimenOptions = {},
): CollectionReadSource & AddedNameSource {
  const species = new SpeciesPostgres(pool);
  const specimens = new SpecimenPostgres(pool);
  const locations = new LocationPostgres(pool);
  const zones = new ZonePostgres(pool);
  const measurements = new MeasurementsPostgres(pool);
  const cards = cardsDependencies(pool, specimens, opt);
  const clock = opt.clock ?? (() => new Date());

  return {
    async searchSpecies(userId, text) {
      const [{ species: hits, more }, mine] = await Promise.all([
        speciesSearch(species, userId, text),
        specimenList(specimens, userId),
      ]);
      return { species: itemsOf(hits, mine), more };
    },
    async exactSpecies(userId, text) {
      const [hits, mine] = await Promise.all([
        speciesExact(species, userId, text),
        specimenList(specimens, userId),
      ]);
      return itemsOf(hits, mine);
    },
    species: (userId, id) => speciesLoad(species, userId, id),
    async speciesNames(userId, ids) {
      const found = await species.findMany(userId, ids);
      return found.map((s) => s && { name: speciesDisplayName(s), latinName: s.latinName });
    },
    async specimens(userId, timeZone) {
      const [active, archived] = await Promise.all([
        specimenCards(cards, userId, localToday(clock(), timeZone)),
        archivedItems(specimens, species, userId),
      ]);
      return [...active.map(cardItem), ...archived];
    },
    specimen: (userId, id) => specimenLoad(specimens, userId, id),
    locations: (userId) => locations.list(userId),
    zones: (userId) => zones.list(userId),
    measurements: (userId, id) => measurementView({ measurements, specimens, species }, userId, id),
    measurementsById: (userId, ids) => measurements.getMany(userId, ids),
    // The location `specimen.create` derives; a species the account does not see has none (issue 3410, P-04). All
    // drafted plants share one read of their species (NFR-12, issue 3450).
    async newPlantLocations(userId, plants) {
      const ids = plants.map((p) => p.speciesId);
      const found = await species.findMany(userId, ids);
      const port = opt.targetLocation ?? NO_TARGET_LOCATION;
      return Promise.all(
        plants.map(async ({ status, timeZone }, i) => {
          const of = found[i];
          if (!of) return null;
          const today = localToday(clock(), timeZone);
          return derivedLocation(port, userId, { species: of, status, today });
        }),
      );
    },
  };
}
