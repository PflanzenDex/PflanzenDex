import { appError, defineOperation, failed, idField, ok, shape } from "../../../kernel";
import type { EquipmentStore } from "../../store/types";

export interface DeleteEquipmentDependencies {
  readonly equipment: EquipmentStore;
}

const schema = shape({ id: idField("id") });

/**
 * Deletes a record of the keeper's equipment for good (US-EQU-01, US-QS-32): the measurements of a lamp and the
 * placement history of a pot go with it. A pot that holds a plant stays, because the plant would lose its pot without a
 * word (P-10). The undo of the app is its own hold of 8 seconds before this operation is called (SG-FEED-03); calling it
 * again for a gone record answers `equipment.not_found`, so a second tap never deletes anything else.
 */
export const equipmentDelete = (deps: DeleteEquipmentDependencies) =>
  defineOperation({
    name: "equipment.delete",
    schema,
    run: async ({ userId }, { id }) => {
      const r = await deps.equipment.delete(userId, id);
      if (r === "not_found") return failed(appError("equipment.not_found"));
      if (r === "in_use") return failed(appError("equipment.in_use"));
      return ok({ id });
    },
  });
