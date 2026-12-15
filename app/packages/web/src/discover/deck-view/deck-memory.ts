import { useEffect, useState } from "react";
import { useLocation } from "react-router";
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
 * of this tab, and nothing reads it after a reload (the deck is derived again, P-01).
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
