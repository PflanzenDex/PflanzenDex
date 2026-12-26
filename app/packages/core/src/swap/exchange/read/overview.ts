import type { ExchangeDependencies, SwapSide } from "../types";
import { visibleSides } from "./visible";

export interface SwapOverview {
  /** Requests for my offers (I am the giver), newest first. */
  readonly received: readonly SwapSide[];
  /** Requests I sent (I am the recipient), newest first. */
  readonly sent: readonly SwapSide[];
}

/**
 * My side of every swap (US-SOZ-10): both sides see the state. A swap whose friendship ended is canceled first (the lazy
 * check of ADR 0012), so the list never shows a living swap behind a dead friendship. Each account reads only its own
 * rows (P-04). Finished swaps stay (P-10); the history view follows with US-SOZ-13. A request I received is listed from its
 * visible time on (US-TAU-03): a Yes that is still held or was taken back is not in the list.
 */
export async function swapOverview(
  deps: Pick<ExchangeDependencies, "swaps">,
  userId: string,
  now: Date,
  timeZone?: string,
): Promise<SwapOverview> {
  await deps.swaps.cancelOrphaned(userId);
  const [mine, names] = await Promise.all([
    deps.swaps.list(userId),
    deps.swaps.offeredNames(userId),
  ]);
  // The offered specimen of the giver's side only (P-05); the recipient's side names nothing. The date of a changed
  // counter-offer is the viewer's local date, when the viewer's time zone is known (US-SOZ-10, issue 2999).
  const sides = visibleSides(mine, now, timeZone).map((s) => {
    const offered = s.role === "giver" ? names.get(s.swapId) : undefined;
    return {
      ...s,
      specimenName: offered?.name ?? null,
      specimenArchived: offered?.archived ?? false,
    };
  });
  return {
    received: sides.filter((s) => s.role === "giver"),
    sent: sides.filter((s) => s.role === "recipient"),
  };
}
