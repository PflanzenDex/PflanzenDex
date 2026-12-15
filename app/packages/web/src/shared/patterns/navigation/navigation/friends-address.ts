import { PATHS } from "./paths";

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

/**
 * The help of the match deck (`MATCH_PATH` of `navigation.tsx`, `/friends/match`) is a read topic, so it is a page below the deck
 * (US-QS-32, issue 2769 item 8, HIG), no sheet.
 */
export const MATCH_HELP_PATH = `${PATHS.friends}/match/help`;

/**
 * The entries of the exchange are pushed pages below it (US-QS-32, #2050, SG-NAV-04): one of my offers, one offer of a friend
 * and one request; the history opens the request page too. The row of a list opens its page, the chevron leads back to the list.
 */
export const EXCHANGE_ENTRIES = ["offers", "friend-offers", "requests"] as const;
export type ExchangeEntry = (typeof EXCHANGE_ENTRIES)[number];
export const exchangeEntryPattern = (entry: ExchangeEntry) => `${EXCHANGE_BASE}/${entry}/:entryId`;
export const exchangeEntryAddress = (entry: ExchangeEntry, id: string) =>
  `${EXCHANGE_BASE}/${entry}/${encodeURIComponent(id)}`;
