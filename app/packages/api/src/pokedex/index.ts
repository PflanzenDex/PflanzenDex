// Public interface of the `pokedex` module (ADR 0003): routes of the ownership derivation (US-POK-06) and the
// background jobs of the taxonomy build (US-POK-03).
export { POKEDEX_PATHS, collectorCardsFor, pokedexRoutes } from "./pokedex-routes";
export { checkTaxonomy, pokedexJobHandlers, scheduleChecks } from "./taxonomy-job";
export { taxonomyBuildEnabled } from "./taxonomy-switch";
// The catalog pictures with source and license (US-POK-03, issue 2979): the job, its switch and its daily check.
export {
  scheduleTaxonImageChecks,
  taxonImageJobHandlers,
  taxonImagesEnabled,
} from "./taxon-images/taxon-images";
