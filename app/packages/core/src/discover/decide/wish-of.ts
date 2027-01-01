// What a Yes or a No of Discover writes for a suggestion (US-ENT-04, US-KI-09): the one derivation of `discover.decide`
// and of the preview the drafts inbox shows, so the keeper reads what adopting writes (P-01, P-03).
import { FIRST_ADULT_ZONE } from "../../light";
import { WISH_LIMITS, wishNameKey, type ZoneStock } from "../../wishlist";
import type { Suggestion } from "../suggestions";

/** Only an https image with a source that fits the column limits is taken over; a picture never comes without its source (P-08). */
function image(s: Suggestion) {
  const usable =
    s.imageUrl !== null &&
    s.imageUrl.startsWith("https://") &&
    s.imageUrl.length <= WISH_LIMITS.imageUrl.max &&
    s.sourceUrl !== null &&
    s.sourceUrl.length <= WISH_LIMITS.imageSource.max &&
    !/^https:\/\/[^/?#]*@/i.test(s.imageUrl);
  return usable
    ? { imageUrl: s.imageUrl, imageSource: s.sourceUrl }
    : { imageUrl: null, imageSource: null };
}

/**
 * The values of the wish from the card: the target zone is the account's zone n-th (as in US-ENT-03); the license is not
 * taken over and stays unknown (P-08); the reasons are those the keeper saw, joined into one text.
 */
export function wishValuesOf(found: Suggestion, stock: readonly ZoneStock[]) {
  const zone = found.lightZone === null ? undefined : stock[found.lightZone - FIRST_ADULT_ZONE];
  return {
    german: found.germanName,
    targetZoneId: zone?.zoneId ?? null,
    difficulty: found.difficulty,
    reasoning: found.reasons.join(" ").slice(0, WISH_LIMITS.reasoning.max),
    ...image(found),
    license: null,
  };
}

/**
 * The card a decision for `species` is about, or why there is none: the species has a wish of any status already
 * (FR-WUN-06), or it is not among the account's suggestions.
 */
export function suggestedCard(
  { candidates, names }: { candidates: readonly Suggestion[]; names: readonly string[] },
  species: string,
): Suggestion | "already_wished" | "not_suggested" {
  const key = wishNameKey(species);
  const found = candidates.find((c) => wishNameKey(c.species) === key);
  if (found) return found;
  return names.some((n) => wishNameKey(n) === key) ? "already_wished" : "not_suggested";
}
