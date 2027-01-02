// The place of a light zone in the order of the account: it follows the lux ceiling (US-LIC-05, Q-123).
import { LIMITS, type LightZone } from "./types";

interface Placement {
  /** The place of the zone in the whole list, counted from 0 (the cutting light is 0). */
  readonly index: number;
  /** The order number the zone gets. */
  readonly sortOrder: number;
  /** The zones behind it that must move up, with their new order numbers; the others keep theirs. */
  readonly moves: ReadonlyMap<string, number>;
}

/**
 * Where a zone with a given lux ceiling goes among `others`, the zones of the account without it, in their order
 * (Q-123, F-0187). The first of them is the cutting light and stays first by its own rule, so the zone stands behind it;
 * from there it goes before the first zone with a higher ceiling, after a zone with the same ceiling, and last when no
 * zone has a higher one. The zones behind it move up by one only where they must (no gap is closed, no number is reused).
 * `null` when the account has no other zone, or when the order numbers would pass their limit: the adapter then appends.
 */
export function place(others: readonly LightZone[], luxCeiling: number): Placement | null {
  const [first, ...rest] = others;
  if (!first) return null;
  const at = rest.findIndex((z) => z.luxCeiling > luxCeiling);
  const before = at < 0 ? others : [first, ...rest.slice(0, at)];
  const behind = at < 0 ? [] : rest.slice(at);
  const last = before[before.length - 1] as LightZone;
  const sortOrder = Math.max(behind[0]?.sortOrder ?? 0, last.sortOrder + 1);
  const moves = new Map<string, number>();
  let floor = sortOrder;
  for (const z of behind) {
    floor = Math.max(z.sortOrder, floor + 1);
    if (floor !== z.sortOrder) moves.set(z.id, floor);
  }
  if (floor > LIMITS.sortOrder.max) return null;
  return { index: before.length, sortOrder, moves };
}

/**
 * The new place of a zone that changes its lux ceiling without an order given; `null` when it stays where it is. The
 * cutting light, the first zone, never moves.
 */
export function newPlace(
  own: readonly LightZone[],
  id: string,
  { sortOrder, luxCeiling }: { sortOrder: number | null; luxCeiling: number | undefined },
): Placement | null {
  const now = own.findIndex((z) => z.id === id);
  if (now <= 0 || sortOrder !== null || luxCeiling === undefined) return null;
  if (own[now]?.luxCeiling === luxCeiling) return null;
  const placed = place(
    own.filter((z) => z.id !== id),
    luxCeiling,
  );
  return placed?.index === now ? null : placed;
}
