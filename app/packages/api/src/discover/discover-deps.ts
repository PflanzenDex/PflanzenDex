import {
  discoverDecide,
  discoverUndo,
  NO_APP_RARITY,
  type StreamDependencies,
  type SuggestionsDependencies,
  type ZoneStockSource,
} from "@pflanzendex/core";
import {
  DecisionsPostgres,
  PostponementsPostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  TaxonAttributesPostgres,
  TaxonomyPostgres,
  WishesPostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { sharedFindMany, sharedReads } from "../kernel";

/**
 * The ports and the decision operations of Discover, apart from the routes: the undecided zones (`discoverableZones`)
 * read them without the routes. `stock` feeds the space reasons of the suggestions only; a caller that reads candidates
 * alone (`discoverableZones`) passes none.
 */
export function discoverDependencies(pool: Pool, stock?: ZoneStockSource) {
  // The reads that the zone stock also makes share their label, so one request sends each of them once (NFR-12).
  const specimens = sharedReads(new SpecimenPostgres(pool), "specimen", ["list"]);
  const species = new SpeciesPostgres(pool);
  const taxa = new TaxonomyPostgres(pool);
  const base = {
    ownership: { specimens, species: sharedFindMany(species, "species") },
    tree: {
      tree: () => taxa.tree(),
      facts: (userId: string) => species.approvedFacts(userId),
      // Discover never uses the rarity (US-POK-13/14: not a criterion): an empty basis.
      appRarity: async () => NO_APP_RARITY,
    },
    wishes: sharedReads(new WishesPostgres(pool), "wish", ["open", "bought", "discarded"]),
    // The researched attributes with their sources (US-ENT-09); the shared table is readable by every account.
    // The cast only joins the `db` record and the `core` fact types, which are separate packages.
    attributes: new TaxonAttributesPostgres(pool) as NonNullable<
      SuggestionsDependencies["attributes"]
    >,
  };
  // A union, not an explicit `stock: undefined`: `exactOptionalPropertyTypes` rejects that for the optional port.
  const deps = stock === undefined ? base : { ...base, stock };
  const decisions = new DecisionsPostgres(pool);
  // The "Später" records (US-ENT-12, DM-ENT-02): the stack reads them with the recent Yes and No decisions, and
  // `discover.decide` writes a postponement for a Later.
  const postponements = new PostponementsPostgres(pool);
  const streamDeps: StreamDependencies = { ...deps, postponements };
  return {
    deps,
    streamDeps,
    decide: discoverDecide({ ...deps, postponements, clock: () => new Date() }),
    undo: discoverUndo({ decisions }),
  };
}
