// Public interface of the module `equipment` (ADR 0003): equipment records (US-EQU-01), lamps in light zones (US-EQU-02).
export { equipmentRecord } from "./record";
export type { RecordEquipmentDependencies } from "./record";
export {
  equipmentChecksDue,
  equipmentMarkChecked,
  equipmentSetMaintenance,
  RUNNING_TYPES,
} from "./maintenance";
export type { CheckDue, ChecksDueDependencies } from "./maintenance";
export { equipmentLinkAgent, equipmentSetSupply, plantAgents } from "./supply";
export type { PlantAgent, PlantAgentsDependencies } from "./supply";
export * from "./supply/substrate";
export { equipmentAssignSensor, sensorAssignments } from "./sensors";
export type { SensorAssignment, SensorAssignmentsDependencies, SensorView } from "./sensors";
export {
  equipmentNeeds,
  equipmentNeedView,
  equipmentCosts,
  equipmentRecommendations,
} from "./derived";
export type {
  CostLine,
  CostView,
  Need,
  NeedBasis,
  NeedKind,
  NeedTarget,
  NeedsDependencies,
  NeedView,
  ProductEntry,
  ProductPrice,
  Recommendation,
} from "./derived";
export { equipmentDelete, equipmentSetStatus, equipmentUpdate } from "./record";
export {
  EQUIPMENT_KEEPER_SWITCH,
  equipmentPlacePot,
  placePlant,
  specimenRepotWithPot,
  specimenRepotWithPotSchema,
} from "./record/pot";
export type {
  PlaceDependencies,
  PlaceRefusal,
  PlacementResult,
  PotPlacementStore,
  PotRecord,
  PotRepotSteps,
  PotRepotUnit,
  RepotWithPotDependencies,
  RepotWithPotResult,
} from "./record/pot";
export type {
  DeleteEquipmentDependencies,
  SetStatusDependencies,
  UpdateEquipmentDependencies,
} from "./record";
export {
  equipmentDescribeLamp,
  equipmentMeasure,
  equipmentSetDeviationLimit,
  equipmentSetZone,
  equipmentZoneUsage,
  equipmentLocationUsage,
  lampLight,
  zoneEquipment,
} from "./lamps";
export type {
  DeviationLimitStore,
  Lamp,
  LampLight,
  LampLightDependencies,
  LampLightView,
  LampMeasurement,
  LampMeasurementStore,
  LampMeasurementValues,
  ZoneCheck,
  SetZoneDependencies,
  ZoneEquipment,
  ZoneEquipmentDependencies,
  ZoneEquipmentView,
  ZoneNote,
} from "./lamps";
export * from "./store";
export {
  equipmentPrefillOf,
  equipmentWishBuy,
  equipmentWishCreate,
  equipmentWishDiscard,
  equipmentWishes,
} from "./wishes";
export type {
  EquipmentPrefill,
  EquipmentWishBuyDependencies,
  EquipmentWishBuyResult,
  EquipmentWishChange,
  EquipmentWishDependencies,
  EquipmentWishList,
  EquipmentWishRow,
  EquipmentWishStore,
  EquipmentWishValues,
} from "./wishes";
export {
  EQUIPMENT_SHARE,
  EQUIPMENT_SHARE_FRIENDS,
  SHARE_NOTE_LIMITS,
  equipmentSetSharing,
  equipmentSharing,
  friendEquipment,
} from "./sharing";
export type {
  EquipmentShare,
  EquipmentSharingRow,
  EquipmentSharingStore,
  EverythingPrivate,
  FriendEquipmentDependencies,
  SetSharingDependencies,
  SharedDevice,
} from "./sharing";
