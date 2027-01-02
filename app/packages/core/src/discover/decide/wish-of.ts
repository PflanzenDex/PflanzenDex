// What a Yes or a No of Discover writes for a suggestion (US-ENT-04, US-KI-09): the one derivation of `discover.decide`
// and of the preview the drafts inbox shows, so the keeper reads what adopting writes (P-01, P-03).
import { FIRST_ADULT_ZONE } from "../../light";
import { commonsLicenseName } from "../../pokedex";
import { WISH_LIMITS, wishNameKey, type ZoneStock } from "../../wishlist";
import type { Suggestion } from "../suggestions";

/**
 * The source of the picture: the Commons file page of the card's picture when it has one that fits the column limit, else
 * the card's source link (US-ENT-04). The file page names the picture itself; the article names only the species.
 */
function sourceOf(s: Suggestion): string | null {
  const page = s.imageCredit?.fileUrl ?? null;
  return page !== null && page.length <= WISH_LIMITS.imageSource.max ? page : s.sourceUrl;
}

/**
 * Only an https image with a source that fits the column limits is taken over (US-ENT-04), with the license of the card's
 * picture in the Commons spelling (`commonsLicenseName`, the one a local copy of the file stores). A picture never comes
 * without its source, and a license never without its picture (P-08): when the picture is not taken over, all three values
 * are `null`, whatever the card credits. A card without a credit has no license (P-08).
 */
function image(s: Suggestion) {
  const source = sourceOf(s);
  const usable =
    s.imageUrl !== null &&
    s.imageUrl.startsWith("https://") &&
    s.imageUrl.length <= WISH_LIMITS.imageUrl.max &&
    source !== null &&
    source.length <= WISH_LIMITS.imageSource.max &&
    !/^https:\/\/[^/?#]*@/i.test(s.imageUrl);
  return usable
    ? {
        imageUrl: s.imageUrl,
        imageSource: source,
        license: s.imageCredit ? commonsLicenseName(s.imageCredit.license) : null,
      }
    : { imageUrl: null, imageSource: null, license: null };
}

/**
 * The values of the wish from the card: the target zone is the account's zone n-th (as in US-ENT-03); the picture with its
 * source and license is taken over together or not at all (`image`); the reasons are those the keeper saw, joined into one
 * text.
 */
export function wishValuesOf(found: Suggestion, stock: readonly ZoneStock[]) {
  const zone = found.lightZone === null ? undefined : stock[found.lightZone - FIRST_ADULT_ZONE];
  return {
    german: found.germanName,
    targetZoneId: zone?.zoneId ?? null,
    difficulty: found.difficulty,
    reasoning: found.reasons.join(" ").slice(0, WISH_LIMITS.reasoning.max),
    ...image(found),
  };
}

/**
 * For one account, the card a decision for a species is about, or why there is none: the species has a wish of any status
 * already (FR-WUN-06), or it is not among the account's suggestions. The name keys are built once, so a preview of many
 * drafts does not read every suggestion again for each of them (NFR-12, issue 3450).
 */
export function cardLookup({
  candidates,
  names,
}: {
  candidates: readonly Suggestion[];
  names: readonly string[];
}) {
  // Reversed, so the first card of a key wins.
  const cards = new Map([...candidates].reverse().map((c) => [wishNameKey(c.species), c]));
  const wished = new Set(names.map(wishNameKey));
  return (species: string): Suggestion | "already_wished" | "not_suggested" => {
    const key = wishNameKey(species);
    return cards.get(key) ?? (wished.has(key) ? "already_wished" : "not_suggested");
  };
}
