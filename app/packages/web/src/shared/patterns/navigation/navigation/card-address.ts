import { PATHS, idAfterBase } from "./paths";

/** The mode "Vorschläge" of "Entdecken" as its deck shows it: the place the chevron of a suggestion card's page leads to. */
export const SUGGESTIONS_ADDRESS = `${PATHS.discover}?view=suggestions`;
/**
 * The pages of the details of a card ("Mehr"), pushed in the stack of the tab the card stands in (US-QS-32, SG-NAV-04): the
 * collector card of the Sammlung at `/collection/card/<species>`, the suggestion card of the deck at `/discover/card/<species>`.
 * The id is the scientific name of the species, URI-encoded.
 */
export const COLLECTION_CARD_BASE = `${PATHS.collection}/card`;
export const DISCOVER_CARD_BASE = `${PATHS.discover}/card`;
/** The species whose card page the path names, decoded, in either tab; `null` for any other path (SG-NAV-09). */
export const cardIdOfPath = (pathname: string): string | null =>
  idAfterBase(COLLECTION_CARD_BASE, pathname) ?? idAfterBase(DISCOVER_CARD_BASE, pathname);
/** Whether the path is one of a card page in either tab, also one whose id does not decode. */
export const isCardPath = (pathname: string): boolean =>
  [COLLECTION_CARD_BASE, DISCOVER_CARD_BASE].some((b) => pathname.startsWith(`${b}/`));
