// Public interface of the variegation events (US-VAR-07, DM-VAR-04): log, correct, remove, the photo and the history.
export { variegationView } from "./view";
export type { VariegationViewDependencies } from "./view";
export { variegationRecord } from "./write/record";
export type { VariegationRecordDependencies } from "./write/record";
export { variegationCorrect } from "./write/correct";
export type { VariegationCorrectDependencies } from "./write/correct";
export { variegationRemove } from "./write/remove";
export type { VariegationRemoveDependencies } from "./write/remove";
export { variegationPhoto } from "./photo/photo";
export type { VariegationPhotoDependencies, VariegationPhotoResult } from "./photo/photo";
export { variegationPhotoFile } from "./photo/photo-file";
export type { VariegationPhotoFileDependencies } from "./photo/photo-file";
export { variegationPhotoPath } from "./photo/address";
export { VARIEGATION_PHOTO_PURGE_JOB, variegationPhotoPurgeJob } from "./photo/purge";
export { VARIEGATION_EVENT_TYPES, VARIEGATION_KEEPER_SWITCH, VARIEGATION_LIMITS } from "./types";
export { variegationWarning, warningApplies } from "./warning";
export type {
  VariegationRisk,
  VariegationRiskKind,
  VariegationWarning,
  WarningSource,
} from "./warning";
export type {
  VariegationChange,
  VariegationEventRow,
  VariegationEventType,
  VariegationEventValues,
  VariegationStore,
  VariegationTarget,
  VariegationView,
} from "./types";
