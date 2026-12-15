/** The views of the app: the five destinations of the bar and the two pages only a role opens (SG-NAV-01). */
export type View =
  "today" | "collection" | "discover" | "friends" | "review" | "operator" | "account";

/** One URL path per view (English); the link texts stay German. */
export const PATHS: Record<View, string> = {
  today: "/today",
  collection: "/collection",
  discover: "/discover",
  friends: "/friends",
  review: "/review",
  operator: "/operator",
  account: "/account",
};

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

/** The sections of "Konto", each with its own address `/account/<segment>`, e.g. `/account/settings` (US-QS-17). */
export type AccountSection =
  | "profile"
  | "settings"
  | "achievements"
  | "reminders"
  | "aiClients"
  | "measured"
  | "functions"
  | "news"
  | "data";

/** The path segment of a section is its key in kebab-case (`aiClients` is `ai-clients`). */
export const accountAddress = (section: AccountSection) =>
  `${PATHS.account}/${section.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}`;

/** The layer of one function in "Was die App kann" is `?sheet=fn-<id>` (US-ONB-06); the overview and the tab "Freunde" use it. */
export const functionLayerId = (id: string) => `fn-${id}`;
export const functionLayerAddress = (id: string) =>
  `${accountAddress("functions")}?sheet=${functionLayerId(id)}`;

/**
 * The ID that the path of a pushed page names after its base (`/collection/plant/<id>`), decoded. `null` for any other path,
 * for no id and for an id that does not decode (a broken `%` escape): the page then shows its state for no object, never a raw
 * segment as an id (SG-NAV-09).
 */
export function idAfterBase(base: string, pathname: string): string | null {
  const prefix = `${base}/`;
  if (!pathname.startsWith(prefix)) return null;
  const id = pathname.slice(prefix.length).split("/")[0] ?? "";
  try {
    return id === "" ? null : decodeURIComponent(id);
  } catch {
    return null;
  }
}
