// The writes that decide a review case: one status change, and the approval with its checks (US-BES-10, US-VAR-01).
import type { PoolClient } from "pg";
import { COLUMNS } from "./review-columns.ts";
import { lockedTwin } from "./species/latin-twin.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { ApprovedTwin, ReviewCase } from "@pflanzendex/core";

/** Sets the status of an open case and returns it; `null` if there is no such case. */
export async function setStatus(
  c: PoolClient,
  id: string,
  status: "reviewed" | "rejected",
  reason: string | null,
): Promise<ReviewCase | null> {
  const r = await c.query<ReviewCase>(
    `update review_case set status = $2, reason = $3 where id = $1 returning ${COLUMNS}`,
    [id, status, reason],
  );
  return r.rows[0] ?? null;
}

/**
 * Approves an open species case in the caller's transaction. `{ twin }` names the approved species with the same Latin
 * name, `{ parentGone }` says that the species of a cultivar (`parentId`) is no approved species any more; in both cases
 * nothing is written.
 */
export async function approveCase(
  c: PoolClient,
  id: string,
  latinKey: string,
  parentId: string | null,
): Promise<ReviewCase | { twin: ApprovedTwin } | { parentGone: true } | null> {
  const twin = await lockedTwin(c, id, latinKey);
  if (twin) return { twin };
  if (parentId !== null) {
    const r = await c.query<{ linked: boolean }>("select catalog_link_parent($1, $2) as linked", [
      id,
      parentId,
    ]);
    if (r.rows[0]?.linked !== true) return { parentGone: true };
  }
  return setStatus(c, id, "reviewed", null);
}
