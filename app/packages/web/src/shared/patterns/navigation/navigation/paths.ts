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
