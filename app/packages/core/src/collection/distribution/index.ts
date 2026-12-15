// Public interface of the distribution over the light zones (US-LIC-02, US-LIC-05): the comparison of zones 2 to 4, the plants
// behind each count and the plants that no zone counts, the overviews of the light and of the difficulty.
export { distributionCounts, zoneDistribution } from "./distribution";
export { lightOverview } from "./light-overview";
export type { LightOverview, LightOverviewRow } from "./light-overview";
export { difficultyOverview } from "./difficulty-overview";
export type {
  DifficultyDependencies,
  DifficultyOverview,
  DifficultyRow,
} from "./difficulty-overview";
export type {
  NotCounted,
  Distribution,
  DistributionCounts,
  DistributionDependencies,
  DistributionHint,
  UncountedPlant,
  UncountedReason,
  ZoneCount,
  ZonePlant,
} from "./distribution-types";
