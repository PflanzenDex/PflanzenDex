import type { ErrorCode } from "@pflanzendex/core";

// HTTP status of the equipment error codes (US-EQU-01 to US-EQU-05) and the substrate stock (US-SUB-01). Spread into
// the table in error-http.ts.
export const EQUIPMENT_STATUS: Partial<Record<ErrorCode, 404 | 409>> = {
  "equipment.name_taken": 409,
  "equipment.pot_not_found": 404,
  "equipment.pot_taken": 409,
  "equipment.not_a_plant": 409,
  "equipment.not_found": 404,
  "equipment.not_a_lamp": 409,
  "equipment.not_a_device": 409,
  "equipment.not_a_sensor": 409,
  "equipment.target_unknown": 404,
  "equipment.not_a_consumable": 409,
  "equipment.not_a_plant_agent": 409,
  "equipment.no_status": 409,
  "equipment.type_locked": 409,
  "equipment.in_use": 409,
  "equipment.substrate_moved": 409,
  "component_stock.not_found": 404,
  "component_stock.already_in_stock": 409,
  "substrate_component.not_found": 404,
};
