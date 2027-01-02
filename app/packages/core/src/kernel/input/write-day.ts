import { appError } from "../error";
import { failed, ok, type Result } from "../result";
import { daysBetween, localToday } from "./date";

/** How far back the date of a waiting write may lie (US-QS-30); longer than a device keeps an entry. */
export const MAX_DAYS_BACK = 90;

interface DatedInput {
  readonly timeZone: string;
  readonly date: string | null;
}

/** The refusal of a client date the server does not record: `input.invalid` on `date`, never corrected (P-03). */
export const refusedDate = <T = never>(): Result<T> =>
  failed(appError("input.invalid", { details: [{ field: "date", code: "input.invalid" }] }));

/**
 * The day a write is recorded under (US-QS-30): a write that waited on a device names the day it was logged, any other
 * takes the keeper's today at `now`. A day after that today is refused.
 */
export function writeDay(now: Date, { timeZone, date }: DatedInput): Result<string> {
  const today = localToday(now, timeZone);
  return date !== null && daysBetween(today, date) > 0 ? refusedDate() : ok(date ?? today);
}

/** As `writeDay`, for the writes whose client date exists for the device queue only: at most 90 days back. */
export function recentWriteDay(now: Date, input: DatedInput): Result<string> {
  const day = writeDay(now, input);
  if (!day.ok) return day;
  const back = daysBetween(day.value, localToday(now, input.timeZone));
  return back > MAX_DAYS_BACK ? refusedDate() : day;
}
