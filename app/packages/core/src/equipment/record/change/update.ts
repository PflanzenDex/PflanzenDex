import {
  appError,
  choiceField,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  shape,
} from "../../../kernel";
import { EQUIPMENT_STATUSES, type EquipmentStore } from "../../store/types";
import { recordFields } from "../fields";
import { refusedFields } from "../rules";

export interface UpdateEquipmentDependencies {
  readonly equipment: EquipmentStore;
}

const schema = shape({
  id: idField("id"),
  ...recordFields,
  /** Only a device has a state; `null` keeps the one it has. */
  status: orNull(choiceField("status", EQUIPMENT_STATUSES)),
});

/**
 * Changes a record of the keeper's equipment (US-EQU-01, DM-EQU-01, US-QS-32): the same fields as `equipment.record`, for
 * every kind, and the state of a device. The type of a record never changes (the lamp data, the sensor target, the
 * supply and the pot placements hang on it): a record of another type is deleted and recorded again. A field left out
 * becomes unknown again (P-08). Nothing is written on refusal; the same Idempotency-Key writes once (US-QS-03).
 */
export const equipmentUpdate = (deps: UpdateEquipmentDependencies) =>
  defineOperation({
    name: "equipment.update",
    schema,
    run: async ({ userId }, { id, status, ...values }) => {
      const refused = refusedFields(values, status);
      if (refused.length > 0) return failed(appError("input.invalid", { details: refused }));
      const r = await deps.equipment.update(userId, id, { ...values, status });
      if (r === "not_found") return failed(appError("equipment.not_found"));
      if (r === "name_taken") return failed(appError("equipment.name_taken"));
      if (r === "zone_unknown") return failed(appError("light_zone.not_found"));
      if (r === "type_locked") return failed(appError("equipment.type_locked"));
      return ok(r);
    },
  });
