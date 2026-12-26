import { defineOperation, appError, failed, idField, ok, shape } from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import type { JobQueue } from "../../../jobs";
import type { MeasurementStore } from "../types";
import { editableMeasurement } from "./guard";
import { orderMeasurementPurge } from "./purge";

export interface DeleteDependencies {
  readonly measurements: Pick<MeasurementStore, "get" | "remove">;
  readonly specimens: Pick<SpecimenStore, "find">;
  /** Orders the purge of the deleted row after its undo window (US-WAC-08). */
  readonly queue: JobQueue;
  /** The clock comes from outside so that the deletion time is testable (NFR-08). */
  readonly clock: () => Date;
}

const schema = shape({
  specimenId: idField("specimenId"),
  measurementId: idField("measurementId"),
});

/**
 * Deletes a measurement (US-WAC-08) and returns the row it had: the snapshot that `measurement.restore` takes back.
 * Nothing disappears silently (P-10), so the client shows the restore. The row and its photo object stay until the
 * purge job runs after the undo window. The purge is ordered before the row goes, so a deleted row always has its
 * purge. A foreign or unknown measurement gives `measurement.not_found` (P-04).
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
      const deletedAt = deps.clock();
      const ordered = await orderMeasurementPurge(
        { queue: deps.queue, now: () => deletedAt },
        userId,
        input.measurementId,
        deletedAt,
      );
      if (!ordered.ok) return failed(appError("system.unexpected", { cause: ordered.error }));
      const removed = await deps.measurements.remove(userId, input.measurementId, deletedAt);
      return removed ? ok(removed) : failed(appError("measurement.not_found"));
    },
  });

export { schema as measurementDeleteSchema };
