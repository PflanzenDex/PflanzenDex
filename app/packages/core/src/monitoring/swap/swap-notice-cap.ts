// The daily cap of the swap notice (US-SOZ-12, issue 3015): at most one swap push per giver, requester and local day of
// the giver. The requests that were pushed to a requester today are settled in app and not pushed again (P-10: they stay
// in the list). The day log is a port; the PostgreSQL adapter keeps one row per giver and requester (db swap module).
import type { DueSwapNotice } from "./swap-notice";

/** Port: the requesters that got a swap push from the giver's account on a local day; every call is for that account (P-04). */
export interface SwapPushDays {
  /** The requester ids pushed on `day` (YYYY-MM-DD in the giver's time zone, NFR-08). */
  pushedTo(userId: string, day: string): Promise<readonly string[]>;
  /** Records the push of `day` to each requester; a requester recorded before gets the new day. */
  recordPush(userId: string, requesterIds: readonly string[], day: string): Promise<void>;
}

/**
 * Splits the due requests by the cap: `capped` are the requests of a requester who was pushed today (settled in app),
 * `pushable` are the rest, which go out in this push. A request without a requester id is never capped.
 */
export function splitByDailyCap(
  due: readonly DueSwapNotice[],
  pushedToday: readonly string[],
): { pushable: DueSwapNotice[]; capped: DueSwapNotice[] } {
  const pushed = new Set(pushedToday);
  const isCapped = (d: DueSwapNotice) => d.requesterId !== null && pushed.has(d.requesterId);
  return {
    pushable: due.filter((d) => !isCapped(d)),
    capped: due.filter(isCapped),
  };
}

/** The requesters of the given requests, each once: a requester with two requests gets one day record. */
export function requestersOf(due: readonly DueSwapNotice[]): string[] {
  const ids = due.flatMap((d) => (d.requesterId === null ? [] : [d.requesterId]));
  return [...new Set(ids)];
}
