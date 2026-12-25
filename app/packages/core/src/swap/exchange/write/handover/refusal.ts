import { appError, failed, type Result } from "../../../../kernel";
import type { HandoverContext } from "./ports";

/** The refusals of a confirmation that the swap's state gives. */
export const REFUSAL = {
  not_found: "swap.not_found",
  wrong_state: "swap.wrong_state",
  friendship_ended: "swap.friendship_ended",
} as const;

/** The refusals the store gives while it writes. */
export const STORE_REFUSAL = {
  name_taken: "specimen.name_taken",
  marker_taken: "specimen.marker_taken",
  species_unknown: "species.not_found",
  specimen_gone: "specimen.not_found",
} as const;

/** Refusals of the naming rule: only the recipient can settle them. */
const NAMING: readonly string[] = [
  "specimen.name_taken",
  "specimen.marker_taken",
  "specimen.marker_required",
  "specimen.markers_missing",
];

/** A refusal to the giver is the code only; for the naming rule it is the giver's next step (P-09). */
export const forCaller = <T>(role: HandoverContext["role"], result: Result<T>): Result<T> => {
  if (role !== "giver" || result.ok) return result;
  const { code } = result.error;
  return failed(appError(NAMING.includes(code) ? "swap.recipient_marker_needed" : code));
};
