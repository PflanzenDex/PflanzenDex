// Public interface of the `catalog` module (ADR 0003).
export { SpeciesPostgres } from "./species/species.ts";
export type { SpeciesName, SpeciesValues } from "./species/species.ts";
export { SpeciesSourcesPostgres } from "./species/species-sources.ts";
export { ReviewPostgres } from "./review.ts";
export { FIXTURES_CATALOG } from "./fixtures.ts";
export type { SpeciesRepointer, RepointRequest } from "./references/repointer.ts";
export { EntryMergePostgres } from "./references/entry-merge.ts";
export type {
  EntryRepointer,
  EntryPair,
  EntryCounts,
  EntryWording,
} from "./references/entry-repointer.ts";
export type { CaughtSpecies } from "./species/caught-species.ts";
export { CATALOG_TENANT_EXCEPTIONS } from "./tenant-exceptions.ts";
export { CONTRIBUTED_TABLES, contributedRows } from "./references/contribution.ts";
export { CatalogFillPostgres } from "./fill/fill-store.ts";
export { CatalogSourceClaims } from "./fill/source-claims.ts";
export type { SourceClaimRecord } from "./fill/source-claims.ts";
export { CatalogGapsPostgres } from "./gaps/index.ts";
export { CorrectionPostgres } from "./corrections/index.ts";
export { CatalogLoadPostgres } from "./fill/catalog-load.ts";
export type { LoadExtraWrite, LoadRecord, LoadProvenance } from "./fill/catalog-load.ts";
export {
  applyCatalogSeeds,
  applySeeds,
  CatalogSeedError,
  type SeedReport,
} from "./seeds/seed-runner.ts";
// The rows of one seed inside a transaction of the caller: the test setups beside the modules load cultivars with it.
export { applyRows } from "./seeds/seed-apply.ts";
export { catalogSeedsEnabled } from "./seeds/seed-mode.ts";
export { checkSeedFolder } from "./seeds/seed-check.ts";
export { readSeedFolder, checksumOf, SEED_FILE_NAME, type SeedText } from "./seeds/seed-folder.ts";
export type { SeedFile, SeedIssue, SeedRow } from "./seeds/seed-types.ts";
