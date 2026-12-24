/**
 * Port `CaughtSpecies` (ADR 0003): the catalog is below `collection`, which owns the specimens, so the catalog defines what
 * the filter `uncaught` of the species search needs (FR-BES-24, US-POK-06) and `collection` implements it
 * (`CAUGHT_SPECIES`); the API composes both. The catalog writes no SQL on `specimen` (AB-9).
 */
export interface CaughtSpecies {
  /**
   * A SQL predicate over the species row of the table alias `alias`: true when the current account (`current_account()`,
   * the search runs under `withAccount`) has caught the species. `alias` is an identifier of the query, never user input.
   */
  condition(alias: string): string;
}
