import { readStored, removeStored } from "../storage";

/**
 * The lines of the restock card as this device last showed them, one list for each account (US-WUN-02, DS-10, issue 3139,
 * P-04). A JSON array of strings; an empty one means the card did not exist. The loading picture reads them to give the card
 * the height it will have; it never draws them visibly, so no number is shown before it is read (P-08). Sign-out and the
 * loading picture are part of the first load (DS-08), so this module needs the storage only; the write, which asks whether
 * the account is still signed in, is `remember-restock-lines.ts`.
 */
const RESTOCK_KEY = "pflanzendex.wish.restock";

export const restockKey = (account: string) => `${RESTOCK_KEY}.${account}`;

/** The kept lines, or `undefined`: no account, nothing kept, a damaged value, or a device that cannot read its storage. */
export function rememberedRestock(account: string | undefined): readonly string[] | undefined {
  if (account === undefined) return undefined;
  const raw = readStored(restockKey(account));
  if (raw === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return undefined;
    return value.every((line): line is string => typeof line === "string") ? value : undefined;
  } catch {
    // A damaged value is nothing kept: the loading picture is the usual one.
    return undefined;
  }
}

/** An accepted account deletion drops the lines of that account (P-05, US-ACC-04). */
export const forgetRestockLinesOf = (account: string): void => {
  removeStored(restockKey(account));
};

/** A sign-out drops the lines of every account on this device (P-05): they name zones and counts. */
export function forgetRestockLines(): void {
  const prefix = `${RESTOCK_KEY}.`;
  try {
    const store = window.localStorage;
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    for (const key of keys) if (key?.startsWith(prefix)) removeStored(key);
  } catch {
    // A device whose storage throws kept nothing: there is nothing to drop.
  }
}
