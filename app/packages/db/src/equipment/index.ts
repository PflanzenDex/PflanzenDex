// Public interface of the module `equipment` (ADR 0003).
export { EquipmentPostgres } from "./equipment.ts";
export {
  PotPlacementPostgres,
  PotRepotPostgres,
  type PotRecord,
  type PlacementResult,
  type PlaceRefusal,
} from "./pot/index.ts";
export { ComponentStockPostgres, EQUIPMENT_TENANT_EXCEPTIONS } from "./substrate/index.ts";
export { FIXTURES_EQUIPMENT } from "./fixtures.ts";
export { LampMeasurementsPostgres } from "./lamps/measurements.ts";
export { DeviationLimitPostgres } from "./lamps/settings.ts";
export { EquipmentSharingPostgres } from "./sharing/equipment-sharing.ts";
