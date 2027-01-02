// What a write of the care shows before and after (US-KI-14, FR-KI-19): the planned treatments, the treatment as it was and
// is, the moved plants with their locations, the measurement that got the photo, or a corrected one as it was and is.
import { collectionView, type CollectionView } from "../reads/collection/views";
import type { CollectionReadSource } from "../reads/types";
import type { ResolvedWrite } from "./resolve-write";
import { measurementsOf } from "./refs/measurement-ref";
import type { TreatmentPort } from "./refs/treatment-ref";
import {
  COMPLETE_WRITE,
  CORRECT_WRITE,
  MOVE_WRITE,
  type CareWrite,
} from "./specs/care-write-specs";

const PLANNED = ["reason", "agent"].map((field) => `treatments[].${field}`);
const PLACED = ["name", "marker", "location.name", "lightZone.name"];
const both = (fields: readonly string[]) =>
  ["before", "after"].flatMap((side) => fields.map((field) => `${side}[].${field}`));

/** The free texts in the answer, marked as data (FR-KI-07); a path without a value names nothing. */
export const CARE_DATA: Readonly<Record<CareWrite, readonly string[]>> = {
  plan_treatment: ["result", "after"].flatMap((side) => PLANNED.map((path) => `${side}.${path}`)),
  complete_treatment: ["result.treatment", "before", "after"].flatMap((side) => [
    `${side}.reason`,
    `${side}.agent`,
  ]),
  confirm_care_phase_move: both(PLACED),
  attach_measurement_photo: [],
  correct_measurement: ["result.note", "before.note", "after.note"],
};

export interface CareStateDependencies {
  readonly source: CollectionReadSource;
  readonly treatments: TreatmentPort;
}

const moved = (view: CollectionView, ids: unknown) =>
  view.specimens.filter((s) => Array.isArray(ids) && ids.includes(s.id));

/** Reads the state before the write; the returned function gives both sides after it. */
export async function watchCare(
  deps: CareStateDependencies,
  userId: string,
  write: CareWrite,
  { input, view }: ResolvedWrite,
): Promise<(result: unknown) => Promise<{ before: unknown; after: unknown }>> {
  if (write === MOVE_WRITE) {
    const before = moved(view, input["specimenIds"]);
    return async () => ({
      before,
      after: moved(await collectionView(deps.source, userId, "UTC"), input["specimenIds"]),
    });
  }
  if (write === COMPLETE_WRITE) {
    const [before = null] = await deps.treatments.findMany(userId, [String(input["id"])]);
    return async (result) => ({ before, after: (result as { treatment: unknown }).treatment });
  }
  if (write === CORRECT_WRITE) {
    const rows = await measurementsOf(deps.source, userId, String(input["specimenId"]));
    const before = rows.find((m) => m.id === input["measurementId"]) ?? null;
    return async (result) => ({ before, after: result });
  }
  // A plan adds treatments and a photo is attached only where none is, so there is nothing before.
  return async (result) => ({ before: null, after: result });
}
