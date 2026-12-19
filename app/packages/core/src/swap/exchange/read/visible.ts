import type { StoredSwapSide, SwapSide } from "../types";

/**
 * What the caller may see of its swaps at `now` (US-TAU-03, US-SOZ-12). The recipient's side is always shown. The giver's
 * side is shown only from `visibleFrom` on: a Yes is held for a few seconds, so an undone Yes never reaches the giver
 * (list, history, count). A shown giver's side carries `visibleFrom` as its time, so the hidden time of the Yes stays
 * hidden. The field `visibleFrom` itself is not part of the result.
 */
export function visibleSides(sides: readonly StoredSwapSide[], now: Date): SwapSide[] {
  return sides.flatMap(({ visibleFrom, ...side }) => {
    if (side.role === "recipient") return [side];
    // Fails closed: a side whose time is missing or not a time is not shown.
    if (!(Date.parse(visibleFrom) <= now.getTime())) return [];
    return [{ ...side, requestedAt: visibleFrom }];
  });
}
