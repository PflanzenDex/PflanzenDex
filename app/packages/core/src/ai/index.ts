// Public interface of the module `ai` (ADR 0003, ADR 0013, epic KI): the connection of the keeper's AI client.
export {
  AI_OPERATION_CLASSES,
  AI_RIGHTS,
  AI_SCOPES,
  DEFAULT_AI_RIGHTS,
  isAiRights,
  lowerOf,
  mayCall,
  rankOf,
  rightNeeded,
  rightsOfScope,
} from "./rights";
export type { AiRights, OperationClass } from "./rights";
export { aiAllowAgain, aiConnections, aiRevoke, aiSetRights, authorizeClient } from "./connection";
export { nameByStatedClient, type StatedClientInfo } from "./connection.client-name";
export type {
  AiConnection,
  Authorized,
  ClientCall,
  ConnectionDependencies,
  ConnectionStore,
} from "./connection";
export { AI_LOG_LIMIT, aiLog, aiStatus } from "./status";
export type { AiLogRow, AiLogStore, StatusCall, StatusDependencies, StatusSource } from "./status";
export { DRAFT_EXPIRY_DAYS, aiAdoptDraft, aiDiscardDraft, aiDrafts } from "./drafts";
export { DEFAULT_DAILY_LIMIT, checkDailyLimit, dayWindow } from "./limit/limit";
export type { AddedNameSource } from "./writes/added-draft-names";
export type { DraftNameSource } from "./writes/draft-names";
export { readableText } from "./results/client-text";
export { aiProposeDraft } from "./results/propose";
export type { ProposeCall } from "./results/propose";
export type {
  AiDraft,
  DraftDependencies,
  DraftStatus,
  DraftStore,
  DraftType,
  DraftTypes,
} from "./drafts";
export { aiMeasurementPhoto } from "./results/photo";
export type { PhotoCall, PhotoFile, PhotoSource } from "./results/photo";
export { aiDraftPhoto } from "./results/draft-photo";
export type { DraftImages } from "./results/draft-photo";
// Tasks from the app to the AI client (US-KI-08).
export { aiClaimTask, aiClientTasks, aiDeclineClientTask } from "./tasks/client";
export type { ClientTaskCall } from "./tasks/client";
export {
  aiCancelTask,
  aiCreateTask,
  aiTaskPreview,
  aiTasks,
  clientConnected,
  taskReference,
} from "./tasks/tasks";
export type { TaskDependencies } from "./tasks/tasks";
export { TASK_DRAFT_TYPE, TASK_EXPIRY_DAYS, TASK_TYPES, TASK_WISH_CANDIDATES } from "./tasks/model";
export type { AiTask, TaskStatus, TaskStore, TaskTransition, TaskType } from "./tasks/model";
export { taskPrompt } from "./tasks/prompt/prompt";
export type { PromptTask } from "./tasks/prompt/prompt";
export { TASK_INSTRUCTIONS, TASK_TITLES } from "./tasks/prompt/texts";
export { aiDiscoverDecide, aiDiscoverStream, aiDiscoverSuggestions } from "./results/discover";
export type {
  DiscoverCall,
  DiscoverOutcome,
  DiscoverSource,
  DiscoverStreamOptions,
} from "./results/discover";
export type { DecisionPreview, WishPreview } from "./results/decision-preview";
export { aiCheckImageSource } from "./results/image-source";
// Rule discovery (US-KI-13, FR-KI-17).
export {
  RULES_VERSION,
  aiCheckSpeciesName,
  aiDescribeRules,
  checkSpeciesNameSchema,
  describeRules,
  describeRulesSchema,
} from "./results/rules";
export type {
  NameVerdict,
  RuleArea,
  RuleOperation,
  RulesDependencies,
  RulesDescription,
  RulesSource,
} from "./results/rules";
export type { ImageSourceCall, ImageSourceChecker } from "./results/image-source";
// The catalog and the collection by name (US-KI-11, FR-KI-15, FR-KI-16).
export {
  aiGetSpecies,
  aiSearchSpecies,
  getSpeciesSchema,
  resolveSpecies,
  searchSpeciesSchema,
} from "./reads/collection/catalog-reads";
export type { ReadDependencies } from "./reads/collection/catalog-reads";
export {
  aiGetSpecimen,
  aiListLightZones,
  aiListLocations,
  aiListMeasurements,
  aiListSpecimens,
  getSpecimenSchema,
  listMeasurementsSchema,
  listPlacesSchema,
  listSpecimensSchema,
  resolveSpecimen,
} from "./reads/collection/collection-reads";
// Keeping the specimens through the AI client (US-KI-14, KI-R10, FR-KI-14).
export {
  CATCH_DATE_WRITE,
  CREATE_WRITE,
  MARKER_WRITE,
  MEASUREMENT_WRITE,
  REPOT_WRITE,
  SPECIMEN_LOCATION_WRITE,
  SPECIMEN_WRITES,
  SPECIMEN_WRITE_SPECS,
  SPECIMEN_ZONE_WRITE,
  WATERING_WRITE,
} from "./writes/specs/specimen-write-specs";
export type { SpecimenWrite } from "./writes/specs/specimen-write-specs";
// The care of the plants (US-KI-14): treatments, care phase moves, the photo and the correction of a measurement.
export {
  CARE_WRITES,
  COMPLETE_WRITE,
  CORRECT_WRITE,
  MOVE_WRITE,
  PHOTO_WRITE,
  PLAN_WRITE,
} from "./writes/specs/care-write-specs";
export type { CareWrite } from "./writes/specs/care-write-specs";
export type { TreatmentItem, TreatmentPort } from "./writes/refs/treatment-ref";
// Keeping the locations and light zones (US-KI-15): the same way through `aiClientWrite`.
export {
  LIGHT_WRITES,
  LOCATION_CHANGE_WRITE,
  LOCATION_DEFAULT_WRITE,
  ZONE_DEFAULT_WRITE,
} from "./writes/specs/light-write-specs";
export type { LightWrite } from "./writes/specs/light-write-specs";
export { CLIENT_WRITES } from "./writes/specs/write-specs";
export type { ClientWrite } from "./writes/specs/write-specs";
export { REFERENCE_LENGTH } from "./writes/specs/write-refs";
export { changeRunner } from "./writes/change-runner";
export { resolveWrite } from "./writes/resolve-write";
export type { ResolvedWrite } from "./writes/resolve-write";
export { writeInputSchema } from "./writes/write-schema";
export { aiClientWrite } from "./writes/write-call";
export type { WriteCall, WriteDependencies, WriteOutcome } from "./writes/write-call";
export type {
  CareWriteSource,
  ClientWriteSource,
  DraftForm,
  LightWriteSource,
  SpecimenWriteSource,
  WriteRunner,
} from "./writes/write-runner";
// Every other area (US-KI-12) and the calls that are never released (FR-KI-10, FR-KI-22).
export { aiAreaRead, aiNotReleased, areaSchema } from "./reads/areas/area-reads";
export type { AreaReadDependencies } from "./reads/areas/area-reads";
export { AREA_NAMES, AREA_READS, NOT_RELEASED_CALLS } from "./reads/areas/area-source";
export type {
  AreaName,
  AreaQuery,
  AreaRead,
  AreaReadSource,
  AppAreaReadSource,
  NotReleasedCall,
} from "./reads/areas/area-source";
export { NAMING_LIMITS, normalizeName, resolveName } from "./reads/naming";
export type { Named, Resolution } from "./reads/naming";
export { PAGE_SIZE } from "./reads/types";
export type {
  CollectionReadSource,
  LocationRow,
  MeasurementsRead,
  Page,
  ReadCall,
  SpeciesItem,
  SpecimenItem,
  ZoneRow,
} from "./reads/types";
