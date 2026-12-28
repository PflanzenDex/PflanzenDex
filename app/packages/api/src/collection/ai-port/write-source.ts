import {
  execute,
  type Operation,
  type SpecimenWriteSource,
  type WriteRunner,
} from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";
import { specimenOperations, type SpecimenOperationOptions } from "../markers/specimen-operations";

/** An operation bound to the idempotency store, exactly as the route helper `write` runs it (P-03). */
export function writeRunnerOf<E, A>(
  op: Operation<E, A> & Pick<WriteRunner, "check">,
  pool: Pool,
): WriteRunner {
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  return {
    name: op.name,
    schema: op.schema,
    run: (userId, input, key) =>
      execute(op, deps, { context: { userId }, input, idempotencyKey: key }),
    ...(op.check ? { check: op.check } : {}),
  };
}

/** The two writes that belong to other modules: the measurement (care) and the watering (today). */
export type ExternalWrites = Pick<SpecimenWriteSource, "record_measurement" | "record_watering">;

/**
 * The write tools of the collection (US-KI-14): the specimens over the operations the app's routes run (KI-R10, FR-KI-14),
 * with the same factories and clock. The app's wiring passes in the two writes of care and today, so this module imports
 * neither of them.
 */
export function collectionWriteSourceFor(
  pool: Pool,
  opt: SpecimenOperationOptions,
  external: ExternalWrites,
): SpecimenWriteSource {
  const ops = specimenOperations(pool, opt);
  return {
    create_specimen: writeRunnerOf(ops.create, pool),
    set_specimen_marker: writeRunnerOf(ops.mark, pool),
    correct_catch_date: writeRunnerOf(ops.correctCatchDate, pool),
    set_specimen_location: writeRunnerOf(ops.setLocation, pool),
    set_specimen_light_zone: writeRunnerOf(ops.setLightZone, pool),
    repot_specimen: writeRunnerOf(ops.repot, pool),
    restore_specimen: writeRunnerOf(ops.restore, pool),
    ...external,
  };
}
