import { PATHS, idAfterBase } from "./paths";

// Addresses of the pages below "Freunde": kept out of `paths.ts`, which the first load holds, because only the pages and
// the navigation of the lazy parts use them (DS-08).

/**
 * The pages below "Freunde" that its rows open (US-QS-32, SG-NAV-04, HIG: a list of people and a read topic are pushed pages):
 * `/friends/<page>`. They stand before a friend's id in the router, so no friendship can take their address.
 */
export const FRIENDS_PAGES = ["requests", "news", "sharing", "help"] as const;
export type FriendsPage = (typeof FRIENDS_PAGES)[number];
export const friendsPageAddress = (page: FriendsPage) => `${PATHS.friends}/${page}`;

/** The exchange lives below "Freunde" (ADR 0012); the address `EXCHANGE_PATH` of `navigation.tsx` is the same. */
const EXCHANGE_BASE = `${PATHS.friends}/exchange`;
/** An address of the exchange: the page itself or one of its entries (US-QS-32, #2050). */
export const isExchangePath = (pathname: string) =>
  pathname === EXCHANGE_BASE || pathname.startsWith(`${EXCHANGE_BASE}/`);

/** The match deck lives below "Freunde" (US-TAU-01); the address `MATCH_PATH` of `navigation.tsx` is the same. */
const MATCH_BASE = `${PATHS.friends}/match`;

/**
 * The help of the match deck (`MATCH_PATH` of `navigation.tsx`, `/friends/match`) is a read topic, so it is a page below the deck
 * (US-QS-32, issue 2769 item 8, HIG), no sheet.
 */
export const MATCH_HELP_PATH = `${MATCH_BASE}/help`;

/**
 * The private lists "Später ansehen" and "Abgelehnt" of the deck are a page below it (US-TAU-06, SG-NAV-04), so the deck itself
 * does not scroll. The page and the deck are one route element (`MatchPage`), which keeps the deck's answers and the undo.
 */
export const MATCH_ANSWERS_PATH = `${MATCH_BASE}/answers`;

/** The titles of the two pages below the deck, keys of the navigation's message table (US-QS-09). */
export const MATCH_PAGE_TITLES = {
  [MATCH_HELP_PATH]: "title.matchHelp",
  [MATCH_ANSWERS_PATH]: "title.matchAnswers",
} as const;

/**
 * The details of a match card ("Mehr") are a page pushed above the deck (US-TAU-01, US-QS-32, #2931, SG-NAV-04, HIG object
 * details): `/friends/match/card/<offerId>`, the id of the offer URI-encoded. Like the card pages of the tabs (`card-address.ts`)
 * it has its own address, but "Freunde" is no tab with a stack (`PageTab`), so the deck and the page are one route element
 * (`MatchPage`) that keeps the deck mounted while the page shows: the position in the deck and the undo of a Yes stay.
 */
export const MATCH_CARD_BASE = `${MATCH_BASE}/card`;
export const MATCH_CARD_PATTERN = `${MATCH_CARD_BASE}/:offerId`;
export const matchCardAddress = (offerId: string) =>
  `${MATCH_CARD_BASE}/${encodeURIComponent(offerId)}`;
/** The offer whose card page the path names, decoded; `null` for any other path or an id that does not decode (SG-NAV-09). */
export const matchCardIdOfPath = (pathname: string): string | null =>
  idAfterBase(MATCH_CARD_BASE, pathname);
/** Whether the path is one of a match card page, also one whose id does not decode, so the page can say it is not there. */
export const isMatchCardPath = (pathname: string): boolean =>
  pathname.startsWith(`${MATCH_CARD_BASE}/`);

/**
 * The entries of the exchange are pushed pages below it (US-QS-32, #2050, SG-NAV-04): one of my offers, one offer of a friend
 * and one request; the history opens the request page too. The row of a list opens its page, the chevron leads back to the list.
 */
export const EXCHANGE_ENTRIES = ["offers", "friend-offers", "requests"] as const;
export type ExchangeEntry = (typeof EXCHANGE_ENTRIES)[number];
export const exchangeEntryPattern = (entry: ExchangeEntry) => `${EXCHANGE_BASE}/${entry}/:entryId`;
export const exchangeEntryAddress = (entry: ExchangeEntry, id: string) =>
  `${EXCHANGE_BASE}/${entry}/${encodeURIComponent(id)}`;
