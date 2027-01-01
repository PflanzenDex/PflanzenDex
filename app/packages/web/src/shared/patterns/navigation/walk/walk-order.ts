// The order of a walk through neighbour pages (US-QS-34, "neighbours"): the list passes the ids it shows, in its order, in
// the history state of the page it opens. A reload keeps the state; a copied link has none, so its page has no neighbours.
// A leaf module: the lists import it without the walk itself.

const WALK_ORDER = "walkOrder";

/** The history state of a page that a list opens: its own marks and the order of the list. */
export const walkState = (
  order: readonly string[],
  state: Record<string, unknown> = {},
): Record<string, unknown> => ({ ...state, [WALK_ORDER]: order });

const NO_ORDER: readonly string[] = [];

/** The order a history state carries; empty for a page that no list opened. */
export function walkOrderOf(state: unknown): readonly string[] {
  const order = (state as Record<string, unknown> | null)?.[WALK_ORDER];
  return Array.isArray(order) && order.every((id) => typeof id === "string") ? order : NO_ORDER;
}

/**
 * The mark an entry of the same page keeps when it is replaced or pushed (a sheet's entry, a closed notice), so the walk
 * goes on there; nothing for a page without an order.
 */
export const walkMarks = (state: unknown): Record<string, unknown> => {
  const order = walkOrderOf(state);
  return order.length > 0 ? walkState(order) : {};
};

/** The way of one step through the order. */
export type WalkWay = "previous" | "next";

/** The id of the row of an entry in its list: a Back from the walk gives the last shown row the focus. */
export const walkRowId = (id: string): string => `walk-row-${id}`;
