import type { WishRow, WishStatus } from "../types";
import { wishNameKey } from "../repair/name-key";

/** A stored wish with its owner; `keyless`: no name key (migration 0020), exempt from the unique name rule (FR-WUN-06, #303). */
export type Stored = Omit<WishRow, "status"> & {
  status: WishStatus;
  userId: string;
  nameKey?: string;
  keyless?: boolean;
  source?: string;
  decidedAt?: string | undefined;
  lastDecision?: "yes" | "no" | null;
};

export const bare = (row: Stored): WishRow => {
  const { userId, nameKey, keyless, source, decidedAt, ...wish } = row;
  void [userId, nameKey, keyless, source, decidedAt];
  return wish;
};

/** Only open wishes hold a name (FR-WUN-06): a discarded or bought wish, or a key-less one, does not block it. */
export const holdsOpenName = (rows: readonly Stored[], userId: string, nameKey: string): boolean =>
  rows.some(
    (r) =>
      r.userId === userId &&
      r.status === "wishlist" &&
      !r.keyless &&
      (r.nameKey ?? wishNameKey(r.name)) === nameKey,
  );
