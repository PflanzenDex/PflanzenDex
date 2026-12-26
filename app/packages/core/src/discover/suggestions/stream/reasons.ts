// The reasons of a card of the stack (US-ENT-12): own data only, no percentage (FR-ENT-06, P-08). The kind a card was dealt
// as sets its lead: a near card leads with the preference it comes from, a fresh card with its family, an open card has
// none. The shares follow as in the deck mode (US-ENT-03).
import { familyName, type CollectorCard } from "../../../pokedex";
import type { ZoneStock } from "../../../wishlist";
import { preferenceReason, type Tally } from "../../preferences";
import { MAX_REASONS, sharesOf, suggestionOf } from "../suggestions";
import type { Suggestion } from "../types";
import type { Drawn } from "./draw";

/** The lead of a card of a family that nobody has touched (the wording of the exploration picks, FR-ENT-06). */
const freshReasonOf = (card: CollectorCard): string | null =>
  card.family === null
    ? null
    : `Aus der Familie ${familyName(card.familyGerman, card.family)} hast du noch keine Art im Pokédex.`;

/** The lead of a dealt card: the family of a fresh card, the preference of a near card, none for an open card. */
function leadOf(entry: Drawn, tally: Tally): string | null {
  const { card } = entry;
  if (entry.kind === "fresh") return freshReasonOf(card);
  if (entry.kind === "near") return preferenceReason(tally, card);
  return null;
}

/**
 * The suggestion of a dealt card: its reasons, and `exploration` for a card dealt as a fresh family. The family reason
 * already names the new family, so the shares leave out their own "new family" reason.
 */
export function suggestionFor(entry: Drawn, tally: Tally, stock: readonly ZoneStock[]): Suggestion {
  const { card } = entry;
  const lead = leadOf(entry, tally);
  const shares = sharesOf(card, false, stock, tally).reasons;
  const all = lead === null ? shares : [lead, ...shares.filter((r) => r !== lead)];
  return {
    ...suggestionOf(card, all.slice(0, MAX_REASONS)),
    exploration: entry.kind === "fresh",
  };
}
