// Public interface of the module `care` (ADR 0003): measurements (US-WAC-01).
export { measurementView } from "./measurements/view";
export type { ViewDependencies } from "./measurements/view";
export {
  GROWTH_DEFAULTS,
  GROWTH_SIGNAL_CONSPICUOUS,
  GROWTH_SIGNAL_ETIOLATED,
  MIN_GROWTH_SPAN_DAYS,
  growthRate,
  growthTrend,
} from "./measurements/growth";
export type { GrowthSignal, GrowthTrend, RatePoint, Trend } from "./measurements/growth";
export { measurementSource } from "./measurements/capture/source";
export type { SourceDependencies } from "./measurements/capture/source";
export {
  measurementRecord,
  measurementRecordCheck,
  measurementRecordSchema,
} from "./measurements/write/record";
export {
  measurementAssess,
  measurementAssessSchema,
  measurementPhotoById,
} from "./measurements/write/assess";
export type { RecordDependencies } from "./measurements/write/record";
export {
  measurementCorrect,
  measurementCorrectCheck,
  measurementCorrectSchema,
} from "./measurements/edit/correct";
export type { CorrectDependencies } from "./measurements/edit/correct";
export { measurementDelete, measurementDeleteSchema } from "./measurements/edit/delete";
export type { DeleteDependencies } from "./measurements/edit/delete";
export { measurementRestore, measurementRestoreSchema } from "./measurements/edit/restore";
export type { RestoreDependencies } from "./measurements/edit/restore";
export {
  MEASUREMENT_PURGE_AFTER_MS,
  MEASUREMENT_PURGE_JOB,
  measurementPurgeJob,
  orderMeasurementPurge,
} from "./measurements/edit/purge";
export type { PhotoRemoval, PurgeDependencies } from "./measurements/edit/purge";
export { measurementPhoto, photoTarget } from "./measurements/capture/photo";
export type {
  PhotoDependencies,
  PhotoResult,
  PhotoStorage,
  PhotoTargetDependencies,
} from "./measurements/capture/photo";
export {
  orderStagedPhotoPurge,
  STAGED_PHOTO_PURGE_JOB,
  stagedPhotoName,
  stagedPhotoPurgeJob,
  stagedPhotoSchema,
  stagedPhotoStorage,
} from "./measurements/capture/staged-photo";
export type { StagedPhoto } from "./measurements/capture/staged-photo";
export { measurementPhotoFile } from "./measurements/capture/file";
export { measurementPhotoPath, photoVersion } from "./measurements/capture/file";
export type { PhotoFileDependencies, PhotoTarget } from "./measurements/capture/file";
export {
  RATED_BY,
  MEASUREMENT_LIMITS,
  QUALITIES,
  QUALITY_CONSPICUOUS,
  QUALITY_ETIOLATED,
} from "./measurements/types";
export * from "./leaves";
export * from "./variegation";
export type {
  RatedBy,
  MeasurementView,
  MeasurementStore,
  MeasurementValues,
  MeasurementRow,
  Quality,
  RestoreRefusal,
  RestoreValues,
} from "./measurements/types";
export {
  CARE_PHASES,
  CARE_PHASE_DORMANCY,
  monthTag,
  carePhase,
  nextPhaseChange,
} from "./phases/phase";
export type { CarePhase, NextPhaseChange } from "./phases/phase";
export { NO_PHASE_LOCATION } from "./phases/phase-location";
export type { PhaseLocationSource } from "./phases/phase-location";
export { careProfileLocations, careProfileTargetLocation } from "./switching/profile-location";
export { phaseSwitchConfirm, phaseSwitchSchema, MAX_SWITCH } from "./switching/switch";
export type { SwitchDependencies, SwitchedSpecimen } from "./switching/switch";
export { carePhasesList, carePhasesOf, phaseTargets } from "./phases/phases";
export type { PhasesDependencies, PhasesRow } from "./phases/phases";
export { treatmentPlan, treatmentPlanSchema } from "./treatments/treatment-plan";
export type { PlanDependencies, PlanResult } from "./treatments/treatment-plan";
export {
  treatmentComplete,
  treatmentCompleteCheck,
  treatmentCompleteSchema,
} from "./treatments/treatment-complete";
export type { CompleteDependencies, CompleteResult } from "./treatments/treatment-complete";
export { treatmentDelete, treatmentReschedule } from "./treatments/treatment-edit";
export type {
  DeletedTreatment,
  RescheduledTreatment,
  TreatmentEditDependencies,
} from "./treatments/treatment-edit";
export { treatmentReopen } from "./treatment-reopen/treatment-reopen";
export type { ReopenDependencies } from "./treatment-reopen/treatment-reopen";
export { treatmentHistory } from "./treatments/treatment-history";
export type { HistoryDependencies } from "./treatments/treatment-history";
export { treatmentDoneList } from "./treatments/treatment-done-list";
export type { DoneListDependencies, DoneListRow } from "./treatments/treatment-done-list";
export { treatmentSource } from "./treatments/treatment-source";
export type { TreatmentSourceDependencies } from "./treatments/treatment-source";
export { TREATMENT_LIMITS, COURSE_DEFAULTS } from "./treatment-data/treatment-types";
export type {
  CompleteOutcome,
  TreatmentRow,
  TreatmentValues,
  TreatmentStore,
} from "./treatment-data/treatment-types";
export { treatmentOpenList, treatmentStatus } from "./treatments/treatment-list";
export type {
  TreatmentListDependencies,
  TreatmentListRow,
  TreatmentStatus,
  TreatmentStatusKind,
} from "./treatments/treatment-list";
export { phaseStatus } from "./phases/phase-status";
export { phaseChangeOccasions } from "./phases/change/phase-change";
export type { PhaseStatus } from "./phases/phase-status";
