import { appError } from "../error";
import { failed, ok, type Result } from "../result";
import { daysBetween, localToday } from "./date";

/**
 * The day a write is recorded under (US-QS-30): a write that waited on a device names the day it was logged, any other
 * takes the keeper's today at `now`. A day after that today is `input.invalid` on `date`, never corrected (P-03).
 */
export function writeDay(
  now: Date,
  { timeZone, date }: { readonly timeZone: string; readonly date: string | null },
): Result<string> {
  const today = localToday(now, timeZone);
  return date !== null && daysBetween(today, date) > 0
    ? failed(appError("input.invalid", { details: [{ field: "date", code: "input.invalid" }] }))
    : ok(date ?? today);
}
