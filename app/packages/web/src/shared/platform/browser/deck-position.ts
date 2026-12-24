import type { Suggestion } from "@pflanzendex/core";
import { readStored, removeStored, writeStored } from "./storage";

/**
 * The cards in hand of the suggestion stack, kept on this device only (US-ENT-12, issue 2067). It lives in `shared`, not
 * in the deck, because sign-out must drop it and the account area may not load the deck for that.
 */

/** The per-device key of the record (DS-10); the account id follows, so one account never reads the record of another. */
export const DECK_POSITION_KEY = "pflanzendex.deck-position";

/**
 * What is kept: the local day of the stream (it is derived per account and day, FR-ENT-05) and the cards, those whose
 * decision is still open first. A record of the earlier form (one species) counts as damaged.
 */
type StoredCards = { day: string; cards: Suggestion[] };

const recordKey = (account: string) => `${DECK_POSITION_KEY}.${account}`;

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

/** Keeps the cards for `account` and `day`, or forgets them when there is none. A device that cannot keep them just
 * forgets them (P-10: no crash). */
export function saveDeckCards(account: string, day: string, cards: readonly Suggestion[]): void {
  if (cards.length === 0) {
    removeStored(recordKey(account));
    return;
  }
  const record: StoredCards = { day, cards: [...cards] };
  writeStored(recordKey(account), JSON.stringify(record));
}

/**
 * Drops the record of every account on this device. Sign-out calls it: the session code does not know the id of the
 * account that leaves, and a shared device keeps no card of anybody who signed out (P-05).
 */
export function forgetDeckPositions(): void {
  const prefix = `${DECK_POSITION_KEY}.`;
  try {
    const store = window.localStorage;
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    for (const key of keys) if (key?.startsWith(prefix)) removeStored(key);
  } catch {
    // A device whose storage throws kept nothing: there is nothing to drop.
  }
}
