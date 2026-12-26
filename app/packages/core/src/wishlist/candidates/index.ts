// Public interface of the feature `candidates` (US-WUN-01): the prioritized open wishes and the duplicate-name hint.
export { imageOf, titleOf, wishCandidates } from "./candidates";
export { REPLENISH_BUFFER, replenishment } from "./hints/replenishment";
export type {
  Candidate,
  CandidateList,
  CandidatesDependencies,
  DuplicateWish,
  OutsideZone,
  PriorityKind,
  ReplenishZone,
  Replenishment,
  UnfitWish,
  ZoneStock,
  ZoneStockSource,
} from "./types";
