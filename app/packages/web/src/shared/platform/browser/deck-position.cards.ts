import type { Suggestion } from "@pflanzendex/core";
import { recordKey, type StoredCards } from "./deck-position";
import { readStored } from "./storage";

/**
 * The reads of the cards in hand of the suggestion stack (US-ENT-12, issue 2067), loaded by the later pages (DS-08). The key,
 * the writes and the sign-out clean-up are in `deck-position.ts`.
 */

/** What a card needs to be drawn; a record that misses it is damaged. */
function isCard(value: unknown): value is Suggestion {
  const card = value as Partial<Suggestion> | null;
  return (
    typeof card?.species === "string" &&
    card.species !== "" &&
    typeof card.attributes === "object" &&
    card.attributes !== null &&
    Array.isArray(card.reasons)
  );
}

/**
 * The cards kept for `account` on `day` (US-ENT-12), or `null`: nothing kept, another day, a damaged record, or a device
 * that cannot read its storage (P-10: the stack is then read fresh). Only the record of `account` is read (P-05). The
 * server holds nothing of it.
 */
export function readDeckCards(account: string, day: string): Suggestion[] | null {
  const raw = readStored(recordKey(account));
  if (raw === undefined) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredCards> | null;
    const cards = value?.day === day && Array.isArray(value.cards) ? value.cards : null;
    return cards !== null && cards.length > 0 && cards.every(isCard) ? cards : null;
  } catch {
    // A damaged record is no record: the stack is read fresh.
    return null;
  }
}
