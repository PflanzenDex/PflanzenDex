import { CalendarCheck, Compass, Users, Package, User, type LucideIcon } from "lucide-react";
import { texts } from "@/shared/lib/text-rules/texts";
import { OPERATOR_HEADING, type NavItem } from "../../nav-item";
import { accountTopicAddress } from "../account-address";
import { PATHS, type View } from "../paths";
import { FRIENDS_PAGES, friendsPageAddress } from "../friends-address";
import type { TodaySection } from "../today-sections";
import { START_MODES } from "../reselect-link/reselect-link";
import table from "./nav-list.de.json";

const t = texts(table);

/**
 * The five tabs of the bar and of the sidebar (SG-NAV-01, DS-25). Pflegephasen, Pflegeprofil and Standorte und Licht live in
 * the Sammlung (US-QS-14); "Prüfliste" and "Betreiber" are rows in "Konto" (`rolePages`), where "Konto" is the current tab.
 */
const ENTRIES: { id: View; text: string; icon: LucideIcon }[] = [
  { id: "today", text: t("entry.today"), icon: CalendarCheck },
  { id: "collection", text: t("entry.collection"), icon: Package },
  { id: "discover", text: t("entry.discover"), icon: Compass },
  { id: "friends", text: t("entry.friends"), icon: Users },
  { id: "account", text: t("entry.account"), icon: User },
];

/** The pages only a role opens, in the order of their rows in "Konto" (US-BES-10, US-ACC-05). */
const ROLE_PAGES: { id: "review" | "operator"; text: string; role: "reviewer" | "operator" }[] = [
  { id: "review", text: t("role.review"), role: "reviewer" },
  { id: "operator", text: OPERATOR_HEADING, role: "operator" },
];

/** Typed as `View`, so the ids are not enum literals of the registry (FR-QG-12): they are the keys of `PATHS`. */
const FRIENDS_VIEW: View = "friends";
/** The function "Freunde" of the unlock registry; its layer in "Was die App kann" is the answer of the tab while the function is off. */
const FRIENDS_ID = "friends";
const ACCOUNT_VIEW: View = "account";

type Roles = { reviewer?: boolean | undefined; operator?: boolean | undefined };

type Who = Roles & {
  /** `false`: the function group "social" is off for the account (US-DEV-06). "Freunde" stays and says so (SG-NAV-01). */
  social?: boolean | undefined;
  /** Destinations that are not open yet, with their text mark; they keep place, order and name (US-ONB-05, US-QS-09). */
  locks?: Partial<Record<View, string>> | undefined;
};

/** The rows "Prüfliste" and "Betreiber" of "Konto" for the roles of an account (SG-NAV-01): a row only with its role. */
export function rolePages(roles: Roles): { href: string; label: string }[] {
  return ROLE_PAGES.filter((page) => roles[page.role] === true).map((page) => ({
    href: PATHS[page.id],
    label: page.text,
  }));
}

/**
 * The five destinations of the shell (US-QS-07, DS-25, SG-NAV-01), the same for every account. "Konto" is also the current
 * tab on the role pages the account can open. "Freunde" while its function is off keeps its place and says "Aus", as
 * a locked destination says its mark (SG-NAV-06); a tap opens the page of "Freunde" in "Konto" › "Was die App kann", which says
 * who switched it off and, for the keeper's own switch, has the switch to turn it on again.
 */
export function navItems(who: Who): NavItem[] {
  const held = rolePages(who).map((page) => page.href);
  return ENTRIES.map((e) => {
    const off = e.id === FRIENDS_VIEW && who.social === false;
    const note = off ? t("off") : who.locks?.[e.id];
    return {
      href: PATHS[e.id],
      label: e.text,
      icon: <e.icon aria-hidden="true" className="size-5 shrink-0" />,
      ...(note ? { note } : {}),
      ...(off ? { leadsTo: accountTopicAddress("functions", FRIENDS_ID) } : {}),
      ...(e.id === ACCOUNT_VIEW && held.length > 0 ? { alsoOn: held } : {}),
      ...(START_MODES[e.id] ?? {}),
    };
  });
}

/** The title of the navigation entry or role page at `pathname` (and of the pages below "Konto" and "Freunde"), or `undefined` (US-QS-09). */
export function entryTitle(pathname: string): string | undefined {
  const entry = ENTRIES.find(
    (e) =>
      PATHS[e.id] === pathname ||
      (e.id === ACCOUNT_VIEW && pathname.startsWith(`${PATHS.account}/`)),
  );
  return (
    entry?.text ??
    ROLE_PAGES.find((page) => PATHS[page.id] === pathname)?.text ??
    friendsPageTitle(pathname)
  );
}

/** The title of a page below "Freunde" (the name of its row): "Anfragen", "Neu bei Freunden", "Was Freunde sehen", the help (US-QS-32). */
function friendsPageTitle(pathname: string): string | undefined {
  const page = FRIENDS_PAGES.find((name) => friendsPageAddress(name) === pathname);
  return page === undefined ? undefined : t(`friends.${page}`);
}

/**
 * The text mark of "Freunde" while its function is off: "Aus", the word of the switches of the settings. It is short on purpose:
 * "Ausgeschaltet" (the state in the overview) is wider than the 72 px of the rail and broke inside the word there (measured
 * 2026-12-04, issue 2778); a tap leads to the overview, which says "Ausgeschaltet" in full. The bar reads the mark from here.
 */
export const OFF_NOTE = t("off");

/** The name of a list of "Heute": the title of its page and of the document (US-QS-18, SG-COPY-03). */
export const todaySectionTitle = (section: TodaySection): string => t(`today.${section}`);
