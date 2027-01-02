import {
  VARIEGATION_KEEPER_SWITCH,
  VARIEGATION_PHOTO_PURGE_JOB,
  keeperOffOf,
  removeImage,
  variegationCorrect,
  variegationPhoto,
  variegationPhotoPurgeJob,
  variegationRecord,
  variegationRemove,
  type ObjectStore,
  type PhotoStorage,
} from "@pflanzendex/core";
import {
  JobsPostgres,
  KeeperSwitchPostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  VariegationPostgres,
} from "@pflanzendex/db";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { digestOf } from "../photo-operation";

/** Whether the keeper switched the variegation function off (US-ONB-09): no writes (US-VAR-07), no warning (US-VAR-08). */
export function variegationOff(pool: Pool) {
  const switches = new KeeperSwitchPostgres(pool);
  return async (userId: string) =>
    keeperOffOf(await switches.list(userId)).has(VARIEGATION_KEEPER_SWITCH);
}

/** The ports every write and read of a variegation event share (US-VAR-07), with one clock (NFR-08). */
function variegationPorts(pool: Pool, clock: () => Date) {
  return {
    events: new VariegationPostgres(pool),
    specimens: new SpecimenPostgres(pool),
    species: new SpeciesPostgres(pool),
    queue: new JobsPostgres(pool),
    clock,
    keeperOff: variegationOff(pool),
  };
}

/**
 * The variegation operations of an app (US-VAR-07), built once: log, correct and remove, plus the photo, which needs the
 * uploaded bytes of one request. A removed or replaced photo orders its purge job (`variegationPurgeHandlers`).
 */
export function variegationOperations(pool: Pool, clock: () => Date) {
  const ports = variegationPorts(pool, clock);
  return {
    ports,
    record: variegationRecord(ports),
    correct: variegationCorrect(ports),
    remove: variegationRemove(ports),
    photo: (storage: PhotoStorage, upload: { bytes: Uint8Array; contentType: string }) =>
      variegationPhoto({ ...ports, storage, newName: randomUUID, upload }),
  };
}

/** The photo operation's input; the digest stands for the bytes in the repeat guard (US-QS-03). */
export const variegationPhotoInput = (
  place: { specimenId: unknown; eventId: unknown; replace?: true | undefined },
  bytes: Uint8Array,
) => ({ ...place, digest: digestOf(bytes) });

/**
 * The job handler that drops the photo object of a removed or replaced event photo (US-VAR-07). Without a photo store
 * (`NO_STORE`) the removal fails, so the job retries and ends dead, visibly (P-10).
 */
export function variegationPurgeHandlers(store: ObjectStore) {
  const photos = {
    remove: (accountId: string, name: string) => removeImage(store, accountId, name),
  };
  return { [VARIEGATION_PHOTO_PURGE_JOB]: variegationPhotoPurgeJob({ photos }) };
}
