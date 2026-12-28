export {
  ZONE_DEFAULT,
  zoneLabel,
  zoneNameAfterZone,
  type ZoneLabelOptions,
  lightZoneUpdate,
  lightZoneCreate,
  lightZoneDelete,
  lightZoneDefault,
} from "./zones";
export { lightZoneUsersOf } from "./zone-users";
export {
  LOCATION_DEFAULT,
  locationDefault,
  locationDelete,
  locationUsersOf,
  locationUpdate,
  locationSetUp,
} from "./locations";
// The checks of the operations, for the input schemas of the AI client's tools (US-KI-15, FR-KI-17).
export {
  locationSchema as locationSetUpSchema,
  locationUpdateSchema,
  noInputSchema as lightDefaultSchema,
  zoneSchema as lightZoneCreateSchema,
  zoneUpdateSchema as lightZoneUpdateSchema,
} from "./fields";
export { locationHints } from "./hints";
export type { Hint } from "./hints";
export { LIMITS as LIGHT_LIMITS, LOCATION_KIND_INDOOR, LOCATION_KINDS } from "./types";
export type {
  LightLocation,
  LightLocationStore,
  LightZone,
  LocationKind,
  LocationRemoved,
  LocationValues,
  ZoneUser,
  ZoneUserKind,
  ZoneUsage,
  LocationUsage,
  ZoneStore,
  ZoneValues,
} from "./types";
export {
  FIRST_ADULT_ZONE,
  GAP_MAX,
  PROMOTE_FROM,
  lightNeedUnknown,
  zoneDerive,
  zoneDeriveReviewed,
} from "./derive";
export type { Derivation, DerivationInput, DerivationReason } from "./derive";
export {
  recommendPosition,
  positionThresholdsOrDefault,
  isPositionThresholds,
  POSITIONS,
  POSITION_THRESHOLD_DEFAULTS,
  POSITION_THRESHOLD_MAX,
} from "./classification";
export type {
  PositionRecommendation,
  PositionCategory,
  PositionThresholds,
} from "./classification";
export { classificationRules } from "./classification";
export type {
  ClassificationIndicator,
  ClassificationRules,
  ClassificationWarning,
} from "./classification";
