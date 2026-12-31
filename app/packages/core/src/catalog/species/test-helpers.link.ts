// For tests only: the species link of the in-memory catalog (US-VAR-01), as the database writes it at the approval.
import type { Species } from "./types";

const APPROVED = ["curated", "reviewed"];

/** Links the cultivar entry `id` to the approved species `parentId`; `false` when it cannot be linked. */
export function linkRow<T extends Species>(rows: T[], id: string, parentId: string): boolean {
  const i = rows.findIndex((z) => z.id === id);
  const z = rows[i];
  const parent = rows.find((p) => p.id === parentId && APPROVED.includes(p.reviewStatus));
  if (!z?.cultivar || !parent || parent.cultivar !== null) return false;
  rows[i] = { ...z, parentSpecies: { id: parentId, latinName: parent.latinName } };
  return true;
}
