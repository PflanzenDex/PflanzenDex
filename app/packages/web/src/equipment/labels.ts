import type { EquipmentStatus, EquipmentType, SupplyLevel } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./equipment.de.json";

const ui = texts(table);

/** The German names of the equipment types (DM-EQU-01); the codes stay English. */
export const TYPE_LABELS: Record<EquipmentType, string> = {
  Lamp: ui("type.lamp"),
  Timer: ui("type.timer"),
  Sensor: ui("type.sensor"),
  Ventilation: ui("type.ventilation"),
  Pump: ui("type.pump"),
  Pot: ui("type.pot"),
  Substrate: ui("type.substrate"),
  Fertilizer: ui("type.fertilizer"),
  "Plant agent": ui("type.plantAgent"),
  Other: ui("type.other"),
};

/** The types the code branches on, compared as values (FR-QG-12): a lamp has a light zone, a pot a size (DM-EQU-01, DM-EQU-05). */
export const LAMP_TYPE = "Lamp" as const;
export const POT_TYPE = "Pot" as const;

/** The statuses a row branches on, compared as values (FR-QG-12): a defect is an amber badge, a retirement a neutral one, both at the trailing edge of the row (US-QS-32). */
export const DEFECTIVE_STATUS = "defective" as const;
export const RETIRED_STATUS = "retired" as const;

export const STATUS_LABELS: Record<EquipmentStatus, string> = {
  active: ui("status.active"),
  defective: ui("status.defective"),
  retired: ui("status.retired"),
};

/** The German names of the supply levels of a consumable (DM-EQU-03). */
export const SUPPLY_LABELS: Record<SupplyLevel, string> = {
  available: ui("supply.available"),
  low: ui("supply.low"),
  empty: ui("supply.empty"),
};
