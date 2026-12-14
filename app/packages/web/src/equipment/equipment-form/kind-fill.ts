import type { EquipmentFill } from "./equipment-form";

/**
 * The form of "Neues Gerät" with only the kind (and, for a lamp, its light zone) set: the next step of an empty list or zone
 * opens it, so the keeper does not choose what the list already names (US-QS-32, SG-STATE-01). Everything else stays empty (P-08).
 */
export const kindFill = (type: EquipmentFill["type"], lightZoneId?: string): EquipmentFill => ({
  type,
  name: "",
  productId: null,
  priceEur: null,
  ...(lightZoneId ? { lightZoneId } : {}),
});
