import { appError, defineOperation, failed, ok } from "../../kernel";
import { CONSUMABLE_TYPES, EQUIPMENT_TYPE_SUBSTRATE, type EquipmentStore } from "../store/types";
import { recordSchema } from "./fields";
import { refusedFields } from "./rules";

export interface RecordEquipmentDependencies {
  readonly equipment: EquipmentStore;
}

/**
 * Records a piece of equipment (US-EQU-01, DM-EQU-01): only type and name are required; everything else stays unknown
 * instead of guessed (P-08). A device starts `active`, a consumable has no operating status. The name is unique per
 * account (case-insensitive); a lamp needs a light zone of the account, any other type none; for several of a kind the text says to append " – <distinction>". The product id must not
 * be a URL (FR-EQU-03). Nothing is written on refusal, the same Idempotency-Key writes once (US-QS-03).
 */
export const equipmentRecord = (deps: RecordEquipmentDependencies) =>
  defineOperation({
    name: "equipment.record",
    schema: recordSchema,
    run: async ({ userId }, input) => {
      // Substrate is kept in the substrate stock since US-SUB-01; an entry here would not show anywhere.
      if (input.type === EQUIPMENT_TYPE_SUBSTRATE)
        return failed(appError("equipment.substrate_moved"));
      const refused = refusedFields(input);
      if (refused.length > 0) return failed(appError("input.invalid", { details: refused }));
      const status = CONSUMABLE_TYPES.includes(input.type) ? null : "active";
      const row = await deps.equipment.create(userId, input, status);
      if (row === "name_taken") return failed(appError("equipment.name_taken"));
      if (row === "zone_unknown") return failed(appError("light_zone.not_found"));
      return ok(row);
    },
  });
