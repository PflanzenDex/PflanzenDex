import { bare } from "../candidates/stored-wish-test-helpers";
import type { InMemoryWishes } from "../test-helpers";
import type { WishChange } from "../types";

/** `WishStore.setZone` of the in-memory adapter for tests only; the real one lives in `db`. */
export async function setZoneInMemory(
  store: InMemoryWishes,
  userId: string,
  wishId: string,
  zoneId: string | null,
): Promise<WishChange | "not_found" | "not_open" | "zone_unknown"> {
  const row = store.rows.find((r) => r.userId === userId && r.id === wishId);
  if (!row) return "not_found";
  if (row.status !== "wishlist") return "not_open";
  if (zoneId !== null && !store.zones[userId]?.includes(zoneId)) return "zone_unknown";
  if (row.targetZoneId === zoneId) return { wish: bare(row), changed: false };
  store.writes += 1;
  Object.assign(row, { targetZoneId: zoneId });
  return { wish: bare(row), changed: true };
}
