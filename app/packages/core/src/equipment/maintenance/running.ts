import type { EquipmentType } from "../store/types";

/** The kinds that run, so a keeper follows their operation and maintenance (US-EQU-04, owner answer Q-104). */
export const RUNNING_TYPES: readonly EquipmentType[] = [
  "Lamp",
  "Timer",
  "Sensor",
  "Ventilation",
  "Pump",
];
