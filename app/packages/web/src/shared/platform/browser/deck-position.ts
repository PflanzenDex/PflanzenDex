import { readStored, removeStored, writeStored } from "./storage";

/**
 * The card of the suggestion deck the keeper saw last, kept on this device only (US-ENT-01, issue 2067). It lives in
 * `shared`, not in the deck, because sign-out must drop it and the account area may not load the deck for that.
 */

/** The per-device key of the deck position (DS-10); the account id follows, so one account never reads the record of another. */
export const DECK_POSITION_KEY = "pflanzendex.deck-position";

/** What is kept: the local day of the deck (the deck is derived per account and day, FR-ENT-05) and the species in front. */
type StoredPosition = { day: string; species: string };

const positionKey = (account: string) => `${DECK_POSITION_KEY}.${account}`;

/**
 * The species of the card the keeper saw last in the deck of `day` on this device (US-ENT-01, issue 2067), or `null`:
 * nothing kept, another day, a damaged record, or a device that cannot read its storage (P-10: the deck then starts at the
 * first card). Only the record of `account` is read, never that of another account (P-05). The server holds nothing of it.
 */
export function readDeckPosition(account: string, day: string): string | null {
  const raw = readStored(positionKey(account));
  if (raw === undefined) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredPosition> | null;
    return typeof value?.species === "string" && value.species !== "" && value.day === day
      ? value.species
      : null;
  } catch {
    // A damaged record is no position: the deck starts at its first card.
    return null;
  }
}

/** Keeps the species of the card in front for `account` and `day`. A device that cannot keep it just forgets it (P-10: no crash). */
export function saveDeckPosition(account: string, day: string, species: string): void {
  const position: StoredPosition = { day, species };
  writeStored(positionKey(account), JSON.stringify(position));
}

/** Drops the position of `account`: the deck is done, so the next visit starts at its first card. */
export function clearDeckPosition(account: string): void {
  removeStored(positionKey(account));
}

/**
 * Drops the position of every account on this device. Sign-out calls it: the session code does not know the id of the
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
