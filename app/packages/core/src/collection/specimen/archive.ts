import {
  defineOperation,
  appError,
  failed,
  localToday,
  idField,
  orNull,
  shape,
  ok,
  textField,
  timeZoneField,
} from "../../kernel";
import { SPECIMEN_LIMITS } from "../shared/types";
import type { SpecimenRow, SpecimenStore } from "../shared/types";

export interface ArchiveDependencies {
  readonly specimens: SpecimenStore;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

// The time zone comes from the profile (US-ACC-02), with the device zone as fallback; it determines "today".
const schema = shape({
  specimenId: idField("specimenId"),
  timeZone: timeZoneField("timeZone"),
  // The reason is optional: the app archives at once and asks for none, so the archive says "Grund unbekannt" (P-08, issue 1977).
  reason: orNull(textField("reason", SPECIMEN_LIMITS.archivedReason)),
});

const schemaRestore = shape({ specimenId: idField("specimenId") });

const ERROR = {
  not_found: "specimen.not_found",
  already_archived: "specimen.already_archived",
  not_archived: "specimen.not_archived",
} as const;

/**
 * Archives a specimen (US-BES-07): status `archived`, date (local calendar date in the user's time zone, NFR-08) and
 * reason (none when the keeper gave none, issue 1977), in one statement. The history stays, the specimen is only missing from lists and evaluations. An already
 * archived specimen keeps the date and reason of the first archiving (P-10); a foreign or unknown one looks the same:
 * `specimen.not_found` (P-04).
 */
export const specimenArchive = (deps: ArchiveDependencies) =>
  defineOperation({
    name: "specimen.archive",
    schema,
    run: async ({ userId }, input) => {
      const today = localToday(deps.clock(), input.timeZone);
      const r = await deps.specimens.archive(userId, input.specimenId, input.reason, today);
      return typeof r === "string" ? failed(appError(ERROR[r])) : ok(r);
    },
  });

/**
 * Restores an archived specimen (US-BES-07): afterwards it has the status from before the archiving, date and reason
 * are deleted. Its name was taken all along, so it can never collide with a new one.
 */
export const specimenRestore = (deps: Pick<ArchiveDependencies, "specimens">) =>
  defineOperation({
    name: "specimen.restore",
    schema: schemaRestore,
    run: async ({ userId }, input) => {
      const r = await deps.specimens.restore(userId, input.specimenId);
      return typeof r === "string" ? failed(appError(ERROR[r])) : ok(r);
    },
  });

/**
 * Port of `specimen.set_archive_reason` (US-BES-07, issue 1977); its own port, so readers and the other writes do not need
 * it. One statement for the account `userId` (P-04): only `archived_reason` changes, `null` clears it ("unknown", P-08). A
 * specimen that is not archived answers `not_archived`; a foreign or unknown one answers `not_found`; nothing is written
 * then. Setting the reason it already has is a plain no-op, so the call is idempotent (US-QS-03).
 */
export interface ArchiveReasonStore {
  setArchivedReason(
    userId: string,
    id: string,
    reason: string | null,
  ): Promise<SpecimenRow | "not_found" | "not_archived">;
}

export interface ArchiveReasonDependencies {
  readonly specimens: ArchiveReasonStore;
}

// `null` (or no reason) clears the reason: the archive then says "Grund unbekannt" again (P-08).
const schemaReason = shape({
  specimenId: idField("specimenId"),
  reason: orNull(textField("reason", SPECIMEN_LIMITS.archivedReason)),
});

/**
 * Sets, changes or clears the reason of an archived specimen (US-BES-07, issue 1977): the app archives without a reason
 * (P-08), and the keeper names it later, as often as they like while the specimen stays archived. Only the reason changes;
 * status, date and history stay. A specimen that is not archived is `specimen.not_archived` (restoring deleted the reason,
 * so a reason on an active plant would be a stale fact); a foreign or unknown one looks the same: `specimen.not_found`
 * (P-04). The same reason twice is a no-op, so a repeated call writes nothing new (US-QS-03).
 */
export const specimenSetArchiveReason = (deps: ArchiveReasonDependencies) =>
  defineOperation({
    name: "specimen.set_archive_reason",
    schema: schemaReason,
    run: async ({ userId }, input) => {
      const r = await deps.specimens.setArchivedReason(userId, input.specimenId, input.reason);
      return typeof r === "string" ? failed(appError(ERROR[r])) : ok(r);
    },
  });

// The checks of the operation, so the AI tools derive their input schema from them (US-KI-14, FR-KI-17).
export { schemaRestore as specimenRestoreSchema };
