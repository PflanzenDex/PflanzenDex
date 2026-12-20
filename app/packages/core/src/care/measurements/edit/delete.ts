import { defineOperation, appError, failed, idField, ok, shape } from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import type { MeasurementStore } from "../types";
import { editableMeasurement } from "./guard";

export interface DeleteDependencies {
  readonly measurements: Pick<MeasurementStore, "get" | "remove">;
  readonly specimens: Pick<SpecimenStore, "find">;
}

const schema = shape({
  specimenId: idField("specimenId"),
  measurementId: idField("measurementId"),
});

/**
 * Deletes a measurement (US-WAC-08) and returns the row it had: the snapshot that `measurement.restore` takes back.
 * Nothing disappears silently (P-10), so the client shows the restore. The photo object stays in the storage, the
 * operation does not touch it. A foreign or unknown measurement gives `measurement.not_found` (P-04).
 */
export const measurementDelete = (deps: DeleteDependencies) =>
  defineOperation({
    name: "measurement.delete",
    schema,
    run: async ({ userId }, input) => {
      const current = await editableMeasurement(
        deps,
        userId,
        input.specimenId,
        input.measurementId,
      );
      if (!current.ok) return current;
      const removed = await deps.measurements.remove(userId, input.measurementId);
      return removed ? ok(removed) : failed(appError("measurement.not_found"));
    },
  });

export { schema as measurementDeleteSchema };
