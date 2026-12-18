import type { Suggestion, SuggestionDeck } from "@pflanzendex/core";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { todayLocal } from "@/shared/data";
import { readStored, removeStored, writeStored } from "@/shared/platform/browser/storage";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";

/** Where the deck stood when "Mehr" pushed the page of a card (US-QS-32): the deck number and the species of the card in front. */
export type DeckPlace = { deck: number; species: string };

/** How many visits of the list the memory keeps: Back reaches only the entries of this session's history, so a few suffice. */
const KEPT = 20;

/**
 * The places of the deck by the history entry of the list (`location.key`). Below 1024 px the page of a card replaces the
 * deck on screen, so the deck unmounts and its position would be lost; Back returns to the same entry, and its key finds the
 * place again (US-QS-32). A visit that starts anew (a tap on the tab, a link) is another entry with another key, so it
 * starts at the first card and nothing stale applies. Kept in memory, not in the address or the storage: it is a convenience
 * of this tab, and nothing reads it after a reload (the deck is derived again, P-01). What survives a reload is the card in
 * front, kept apart on this device (`saveDeckPosition`, US-ENT-01).
 */
const places = new Map<string, DeckPlace>();

/** Notes where the deck of the list entry `entry` stands, just before a page opens above it. */
export function rememberDeckPlace(entry: string, place: DeckPlace): void {
  places.delete(entry);
  places.set(entry, place);
  const oldest = places.keys().next().value;
  if (places.size > KEPT && oldest !== undefined) places.delete(oldest);
}

/** The place noted for the list entry `entry`, or `null` for a visit that left no page above it. */
export function recallDeckPlace(entry: string): DeckPlace | null {
  return places.get(entry) ?? null;
}

/**
 * Drops the place of the list entry `entry`. The deck reads it once, when it mounts, and drops it in an effect (reading twice
 * is safe, so StrictMode and a remount find it); a later return to the entry then starts at the first card of the deck it
 * shows, never at a card that the keeper has decided since.
 */
export function forgetDeckPlace(entry: string): void {
  places.delete(entry);
}

/**
 * The place the deck had when its entry of the history was left for the page of a card, and the way to note it
 * (`remember`, absent from 1024 px: there the page opens beside the deck, which stays, so there is nothing to note).
 * The place is read when the list mounts and dropped at once (US-QS-32).
 */
export function useDeckPlace() {
  const entry = useLocation().key;
  const [place] = useState(() => recallDeckPlace(entry));
  useEffect(() => forgetDeckPlace(entry), [entry]);
  const beside = useIsLg();
  const remember = beside ? undefined : (at: DeckPlace) => rememberDeckPlace(entry, at);
  return { place, remember };
}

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
 * The card in front of the deck at `position`, none at the end of the deck or in an empty one, and the memory of it on the
 * device while the deck is open (US-ENT-01): each change of the front card writes its species, the end of the deck drops the
 * record. Without an account nothing is kept. Unmounting keeps the record: leaving for the page of a card, or a reload, is
 * what it is for.
 */
export function useFrontCard(
  deck: SuggestionDeck,
  position: number,
  account: string | undefined,
): Suggestion | undefined {
  const front = deck.empty === null ? deck.suggestions[position] : undefined;
  const species = front?.species;
  useEffect(() => {
    if (account === undefined) return;
    if (species === undefined) clearDeckPosition(account);
    else saveDeckPosition(account, todayLocal(), species);
  }, [account, species]);
  return front;
}

/**
 * The species of the card the deck opens at (US-ENT-01, issue 2067): the card of the page the keeper came back from
 * (`place`, US-QS-32) in the deck of that visit; else the card this device kept from the last visit, but only in the deck this
 * visit opened with (read once, when the page mounts), never in a new deck ("Neuer Stapel"). `null`: the first card.
 */
export function useDeckStart(
  account: string | undefined,
  place: DeckPlace | null,
  deck: number,
): string | null {
  const [opened] = useState(() => ({
    deck,
    species: account === undefined ? null : readDeckPosition(account, todayLocal()),
  }));
  if (place && place.deck === deck) return place.species;
  return deck === opened.deck ? opened.species : null;
}
