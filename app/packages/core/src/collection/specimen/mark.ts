import { defineOperation, appError, described, failed, idField, ok, shape } from "../../kernel";
import type { ErrorDetail } from "../../kernel";
import { markerTaken } from "../shared/markers";
import { speciesDisplayName, specimenName } from "../shared/name";
import { withDerivations } from "../shared/read";
import { SPECIMEN_LIMITS, SPECIMEN_STATUS_ARCHIVED } from "../shared/types";
import type { SpeciesSource, SpecimenStore } from "../shared/types";

export interface MarkDependencies {
  readonly specimens: SpecimenStore;
  readonly species: SpeciesSource;
}

const { max } = SPECIMEN_LIMITS.marker;

/**
 * The marker of a rename. It is required, so a forgotten property never empties it (P-03); `null` or a blank text
 * means "no marker" (US-BES-03, issue 2844).
 */
function markerField(value: unknown): string | null | ErrorDetail {
  if (value === null) return null;
  const text = typeof value === "string" ? value.trim() : undefined;
  if (text === undefined || text.length > max) return { field: "marker", code: "input.invalid" };
  return text === "" ? null : text;
}
described(markerField, { type: ["string", "null"], maxLength: max });

const schema = shape({ specimenId: idField("specimenId"), marker: markerField });

const ERROR = {
  not_found: "specimen.not_found",
  archived: "specimen.archived",
  name_taken: "specimen.name_taken",
  marker_taken: "specimen.marker_taken",
} as const;

/**
 * Gives a specimen a marker, changes it or empties it (US-BES-03). A marker is unique per species, case-insensitive
 * (its own current marker may change case). The name follows the naming rule (DM-BES-03): without a marker it is the
 * species name, so emptying is refused while another specimen of the account has that title (`specimen.name_taken`).
 * The name is display text: the ID, and with it every reference, stays (renaming changes no references). An archived
 * specimen is not renamed (its name stays taken, US-BES-07); a foreign or unknown one looks the same:
 * `specimen.not_found` (P-04).
 */
export const specimenMark = (deps: MarkDependencies) =>
  defineOperation({
    name: "specimen.mark",
    schema,
    run: async ({ userId }, input) => {
      const row = await deps.specimens.find(userId, input.specimenId);
      if (!row) return failed(appError(ERROR.not_found));
      if (row.status === SPECIMEN_STATUS_ARCHIVED) return failed(appError(ERROR.archived));
      const species = await deps.species.find(userId, row.speciesId);
      if (!species) return failed(appError("species.not_found"));
      const others = (await deps.specimens.list(userId)).filter(
        (z) => z.speciesId === row.speciesId && z.id !== row.id,
      );
      if (input.marker !== null && markerTaken(others, input.marker))
        return failed(appError(ERROR.marker_taken));
      const name = specimenName(speciesDisplayName(species), input.marker);
      const r = await deps.specimens.mark(userId, row.id, { name, marker: input.marker });
      return typeof r === "string" ? failed(appError(ERROR[r])) : ok(withDerivations(r));
    },
  });

// The checks of the operation, so the AI tools derive their input schema from them (US-KI-14, FR-KI-17).
export { schema as specimenMarkSchema };
