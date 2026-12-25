import type { Suggestion } from "@pflanzendex/core";
import { removeStored, removeStoredByPrefix, writeStored } from "./storage";

/**
 * The cards in hand of the suggestion stack, kept on this device only (US-ENT-12, issue 2067). It lives in `shared`, not
 * in the deck, because sign-out must drop it and the account area may not load the deck for that. The reads of the cards
 * are in `deck-position.cards.ts`, which the later pages load; the key, the writes and the sign-out clean-up stay here.
 */

/** The per-device key of the record (DS-10); the account id follows, so one account never reads the record of another. */
export const DECK_POSITION_KEY = "pflanzendex.deck-position";

/**
 * What is kept: the local day of the stream (it is derived per account and day, FR-ENT-05) and the cards, those whose
 * decision is still open first. A record of the earlier form (one species) counts as damaged.
 */
export type StoredCards = { day: string; cards: Suggestion[] };

/** The record of one account (P-05). */
export const recordKey = (account: string) => `${DECK_POSITION_KEY}.${account}`;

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
  removeStoredByPrefix(`${DECK_POSITION_KEY}.`);
}
