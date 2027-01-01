// Public interface of the `pokedex` module (ADR 0003): ownership of species derived from the specimens (US-POK-06) and their catch date (US-POK-07).
export { pokedexOwnership, speciesKey } from "./ownership";
export { DIFFICULTY_SORT, SPECIES_POOR_MAX, browsePokedex } from "./browse";
export { COLLECTOR_RANKS, collectorProgress } from "./rank";
export { newlyCaught, pokedexMarkSeen, SEEN_LIMITS } from "./seen";
export type { MarkSeenDependencies, SeenStore } from "./seen";
export { milestoneOverview, milestones } from "./milestones";
export { milestoneTreeOf, pokedexTreeOf, treeTotalsOf } from "./rank";
export type { PokedexTree, TreeRow } from "./rank";

export type {
  CaughtDates,
  Milestone,
  MilestoneLevel,
  MilestoneOverview,
  MilestoneTree,
  TreeGroup,
  TreeSpecies,
} from "./milestones";
export type { CollectorProgress, CollectorRank, TreeTotals } from "./rank";
export type { Browsed, BrowseOptions, FamilyGroup, PokedexFilter, PokedexSort } from "./browse";
export type {
  CatchDate,
  CaughtCultivar,
  CaughtSpecies,
  Ownership,
  OwnershipDependencies,
  SpeciesKey,
  UnidentifiedSpecimen,
} from "./types";
export {
  TAXONOMY_JOB_TYPE,
  buildTaxonomy,
  fingerprintOf,
  orderTaxonomyBuild,
  runTaxonomyBuild,
  IMAGE_BACKFILL_BATCH,
  IMAGE_BACKFILL_JOB_TYPE,
  IUCN_CATEGORIES,
  commonsLicenseName,
  imageLicenseOf,
  orderImageBackfill,
  runImageBackfill,
  shortText,
} from "./taxonomy";
export type {
  CatalogNames,
  GenusCount,
  ImageBackfillDependencies,
  ImageBackfillResult,
  ImageCandidate,
  ImageLicense,
  ImageOutcome,
  ImageReport,
  ImageStatus,
  IucnCategory,
  NatureRarity,
  PictureCredit,
  SynonymMap,
  Taxon,
  TaxonFailure,
  TaxonImage,
  TaxonImageStore,
  TaxonLineage,
  TaxonText,
  TaxonomyBuild,
  TaxonomyDependencies,
  TaxonomyStore,
} from "./taxonomy";
export { collectorCards, familyName, readCollectorCards, shortGermanName } from "./cards";
export type {
  CollectorCard,
  NatureRarityRow,
  SpeciesFacts,
  TaxonCardRow,
  TaxonCardSource,
} from "./cards";
export {
  APP_RARITY_MIN_PARTICIPANTS,
  appRarityOf,
  NO_APP_RARITY,
  readAppRarityBasis,
} from "./rarity";
export type {
  ActiveSpeciesSource,
  AppRarity,
  AppRarityBasis,
  RarityDependencies,
  RarityParticipants,
} from "./rarity";
