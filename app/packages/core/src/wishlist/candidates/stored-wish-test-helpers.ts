import type { WishRow, WishStatus } from "../types";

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
