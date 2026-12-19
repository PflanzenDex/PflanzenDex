// The zone filter of the suggestions (US-ENT-07): how many candidates a light zone has, why its deck is empty and what
// the keeper can do next (P-09, P-10).
import type { CollectorCard } from "../../pokedex";
import { FIRST_ADULT_ZONE } from "../../light";
import type { ZoneStock } from "../../wishlist";
import { zoneEmptyOf } from "./deck";
import type { NoSuggestions, Suggestion, ZoneFilter } from "./types";

/** The name of the account's zone, or "Zone n" when the account has no such zone (no stock, P-08). */
const zoneNameOf = (zone: number, stock: readonly ZoneStock[]): string | null =>
  stock[zone - FIRST_ADULT_ZONE]?.name ?? null;

/** What is left of the zone, in words: no buffer number and no "nur 0" (SG-COPY-05); true for both causes. */
function leftOf(label: string, available: number): string {
  if (available === 0) return `Für ${label} ist keine passende Art mehr offen.`;
  return available === 1
    ? `Für ${label} ist nur noch 1 passende Art offen.`
    : `Für ${label} sind nur noch ${available} passende Arten offen.`;
}

/**
 * The zone filter of US-ENT-07: how many candidates the zone has and whether that is fewer than the buffer of the
 * account (US-WUN-02), then the way on is the proposal of a species (P-09). Without a stock the zone has no name.
 */
export function zoneFilterOf(
  zone: number,
  available: number,
  buffer: number,
  stock: readonly ZoneStock[],
): ZoneFilter {
  const name = zoneNameOf(zone, stock);
  return {
    zone,
    name,
    available,
    shortfall:
      available < buffer
        ? {
            text: leftOf(name ?? `Zone ${zone}`, available),
            nextAction: "Du kannst eine neue Art für den Katalog vorschlagen.",
          }
        : null,
  };
}

/**
 * Why the deck has no card. A deck filtered to a zone without a candidate has a reason of its own: the catalog has no
 * species of the zone, or the account owns or decided every one of them (F-0239). Every other deck keeps its reason.
 */
export function emptyOf(
  zone: number | undefined,
  inZone: readonly Suggestion[],
  deckEmpty: NoSuggestions | null,
  catalog: { readonly cards: readonly CollectorCard[]; readonly stock: readonly ZoneStock[] },
): NoSuggestions | null {
  if (zone === undefined || inZone.length > 0) return deckEmpty;
  // The no-break space keeps "Zone" and its number on one line (US-ENT-07). Only this label; `leftOf` keeps its own.
  return zoneEmptyOf(
    zoneNameOf(zone, catalog.stock) ?? `Zone\u00a0${zone}`,
    catalog.cards.some((c) => c.lightZone === zone),
  );
}
