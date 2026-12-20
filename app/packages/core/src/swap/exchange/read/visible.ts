import { localToday } from "../../../kernel";
import type { StoredSwapSide, SwapSide } from "../types";

/** The local calendar date (YYYY-MM-DD) of an instant in the viewer's time zone; `null` when there is no instant (US-SOZ-10). */
function changedOn(changedAt: string | null, timeZone: string): string | null {
  return changedAt === null ? null : localToday(new Date(changedAt), timeZone);
}

/**
 * What the caller may see of its swaps at `now` (US-TAU-03, US-SOZ-12). The recipient's side is always shown. The giver's
 * side is shown only from `visibleFrom` on: a Yes is held for a few seconds, so an undone Yes never reaches the giver
 * (list, history, count). A shown giver's side carries `visibleFrom` as its time, so the hidden time of the Yes stays
 * hidden. The fields `visibleFrom` and `counterChangedAt` are not part of the result; with a time zone, the giver's side
 * carries the date of the last change of its counter-offer instead (US-SOZ-10, issue 2999).
 */
export function visibleSides(
  sides: readonly StoredSwapSide[],
  now: Date,
  timeZone?: string,
): SwapSide[] {
  return sides.flatMap(({ visibleFrom, counterChangedAt, ...side }) => {
    if (side.role === "recipient") return [side];
    // Fails closed: a side whose time is missing or not a time is not shown.
    if (!(Date.parse(visibleFrom) <= now.getTime())) return [];
    const date =
      timeZone === undefined ? {} : { counterChangedOn: changedOn(counterChangedAt, timeZone) };
    return [{ ...side, requestedAt: visibleFrom, ...date }];
  });
}
