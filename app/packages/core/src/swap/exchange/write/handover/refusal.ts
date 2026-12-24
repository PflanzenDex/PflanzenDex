import { appError, failed, type Result } from "../../../../kernel";
import type { HandoverContext } from "./ports";

/** Refusals of the naming rule: only the recipient can settle them. */
const NAMING: readonly string[] = [
  "specimen.name_taken",
  "specimen.marker_taken",
  "specimen.marker_required",
  "specimen.markers_missing",
];

/** The giver gets the next step and the code only (P-09); the recipient gets what the form needs. */
export const forCaller = <T>(role: HandoverContext["role"], result: Result<T>): Result<T> =>
  role === "giver" && !result.ok && NAMING.includes(result.error.code)
    ? failed(appError("swap.recipient_marker_needed"))
    : result;
