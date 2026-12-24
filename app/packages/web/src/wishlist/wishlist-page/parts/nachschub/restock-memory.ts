import { readStored, writeStored } from "@/shared/platform/browser/storage";

/**
 * The lines of the restock card as this device last showed them (US-WUN-02, DS-10, issue 3139). The loading picture reads
 * them to give the card the height it will have; it never draws them visibly, so no number is shown before it is read (P-08).
 * A JSON array of strings; an empty one means the card did not exist.
 */
export const RESTOCK_KEY = "pflanzendex.wish.restock";

/** Keeps the lines for the next loading picture. A device that cannot keep them draws its usual picture (P-10: no crash). */
export function rememberRestock(lines: readonly string[]): void {
  writeStored(RESTOCK_KEY, JSON.stringify(lines));
}

/** The kept lines, or `undefined`: nothing kept, a damaged value, or a device that cannot read its storage. */
export function rememberedRestock(): readonly string[] | undefined {
  const raw = readStored(RESTOCK_KEY);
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
