/**
 * Port `CaughtSpecies` (ADR 0003): the catalog is below `collection`, which owns the specimens, so the catalog defines what
 * the filter `uncaught` of the species search needs (FR-BES-24, US-POK-06) and `collection` implements it
 * (`CAUGHT_SPECIES`); the API composes both. The catalog writes no SQL on `specimen` (AB-9).
 */
export interface CaughtSpecies {
  /**
   * A SQL predicate over the species id `speciesId`, a column of the query: true when the current account
   * (`current_account()`, the search runs under `withAccount`) has a specimen that catches that species. `speciesId` is an
   * identifier of the query, never user input.
   */
  condition(speciesId: string): string;
}

/** The species of the alias `alias` is caught by a specimen of it or of a cultivar entry linked to it (US-VAR-02). */
export const caughtWithCultivars = (caught: CaughtSpecies, alias: string): string =>
  `(${caught.condition(`${alias}.id`)} or exists (select from species cv
     where cv.parent_species_id = ${alias}.id and ${caught.condition("cv.id")}))`;
