import { appError, failed, type Result } from "../../../../kernel";
import type { HandoverContext } from "./ports";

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
