import { CalendarCheck, Compass, Users, Package, User, type LucideIcon } from "lucide-react";
import { DISPLAY_NAME, OPERATOR_HEADING, pageTitle, type NavItem } from "../nav-item";
import { START_MODES } from "./reselect-link/reselect-link";

/** Accessible name of every brand link; the brand leads to "Heute", the home screen (US-QS-16). */
export const BRAND_LINK_LABEL = `${DISPLAY_NAME}, zu Heute`;

export type View =
  "today" | "collection" | "discover" | "friends" | "review" | "operator" | "account";

/** What a link inside the app can open: a destination, or one of the three views that moved into the Sammlung (US-QS-14). */
export type LinkTarget = View | "species" | "light" | "carePhases" | "careProfile" | "addPlant";

/**
 * The five tabs of the bar and of the sidebar (SG-NAV-01, DS-25). Pflegephasen, Pflegeprofil and Standorte und Licht live in
 * the Sammlung (US-QS-14); "Prüfliste" and "Betreiber" are rows in "Konto" (`rolePages`), where "Konto" is the current tab.
 */
const ENTRIES: { id: View; text: string; icon: LucideIcon }[] = [
  { id: "today", text: "Heute", icon: CalendarCheck },
  { id: "collection", text: "Sammlung", icon: Package },
  { id: "discover", text: "Entdecken", icon: Compass },
  { id: "friends", text: "Freunde", icon: Users },
  { id: "account", text: "Konto", icon: User },
];

/** The pages only a role opens, in the order of their rows in "Konto" (US-BES-10, US-ACC-05). */
const ROLE_PAGES: { id: "review" | "operator"; text: string; role: "reviewer" | "operator" }[] = [
  { id: "review", text: "Prüfliste", role: "reviewer" },
  { id: "operator", text: OPERATOR_HEADING, role: "operator" },
];

/** The exchange (ADR 0012) lives below "Freunde", no destination of its own (US-SOZ-08). */
export const EXCHANGE_PATH = "/friends/exchange";
/** The match deck (epic TAU) is a mode of "Freunde" next to the exchange, no destination of its own (US-QS-14). */
export const MATCH_PATH = "/friends/match";

/** One URL path per view (English); the link texts above stay German. */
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
 * The catalog of the species is the mode "Katalog" of "Entdecken" (US-QS-14); the former destination "Arten" at
 * `/species` redirects there (`LEGACY_SPECIES_PATH`). The page of one species is pushed in the stack of the tab it was
 * opened from (US-QS-32, SG-NAV-08): below "Entdecken" (`/discover/species/:id`, also the place of a link that belongs to no
 * tab) or below "Sammlung" (`/collection/species/:id`). The bar keeps that tab selected; the old `/species/:id` redirects.
 */
/** The quick flow for a further plant, below the Sammlung (US-ONB-01). */
export const ADD_PLANT_PATH = `${PATHS.collection}/new`;
/** The print of the QR pot labels of the plants (US-BES-17); a sub-page of the Sammlung, shown only while "pot_labels" is on. */
export const LABELS_PATH = `${PATHS.collection}/labels`;
export const IMPORT_PATH = `${PATHS.collection}/import`;
export const LEGACY_SPECIES_PATH = "/species";
export const CATALOG_ADDRESS = `${PATHS.discover}?view=catalog`;
export const PROFILE_BASE = `${PATHS.discover}/species`;
export const COLLECTION_PROFILE_BASE = `${PATHS.collection}/species`;
export const profileAddress = (id: string) => `${PROFILE_BASE}/${encodeURIComponent(id)}`;
/** The layer of one plant is named after the plant: `plant-<id>` (US-QS-19); the plant rows open it, and so does every link to it. */
export const plantLayerId = (id: string): string => `plant-${id}`;
/**
 * The address of one plant: its layer in the plants of the Sammlung, `?view=plants&sheet=plant-<id>`, the id URI-encoded. A row
 * or a link that names a plant opens it with this address (US-QS-32, SG-NAV-04); a direct link reads the plant by its id.
 */
export const plantAddress = (id: string): string =>
  `${PATHS.collection}?view=plants&sheet=${encodeURIComponent(plantLayerId(id))}`;
/** The query parameter of the tab in a plant's layer (US-QS-23, `plant-layer.tsx`). */
export const PLANT_TAB_PARAM = "tab";
/**
 * The tab of a plant's layer that holds its location (US-QS-32, FR-PHA-03): `tab=standort` next to `sheet=plant-<id>` opens
 * it. Defined here, not in the plant layer, so the care rows reach it without the layer's module (`plant-layer.tsx`).
 */
export const PLANT_LOCATION_TAB = { [PLANT_TAB_PARAM]: "standort" } as const;

/** The former addresses of "Wunschliste" and "Artenvergleich": the third mode and an arrangement of the species of the Sammlung (US-QS-14). */
export const LEGACY_WISHLIST_PATH = "/wishlist";
export const LEGACY_DIFFICULTY_PATH = "/difficulty";
/** Where the wishlist lives now, and where the "to the wishlist" actions lead (US-POK-09, US-WUN-01). */
export const WISHLIST_MODE_ADDRESS = `${PATHS.collection}?view=wishlist`;
/** The comparison of the species by difficulty (US-BES-05). */
export const DIFFICULTY_ADDRESS = `${PATHS.collection}?view=species&sort=difficulty`;

/** The former Pokédex address: it opens the species mode of the Sammlung, so old links keep working (US-QS-14). */
export const LEGACY_POKEDEX_PATH = "/pokedex";
/** Where the old Pokédex address leads: the destination "Sammlung" in its species mode. */
export const SPECIES_MODE_ADDRESS = `${PATHS.collection}?view=species`;

/** The former addresses of the destinations "Behandlung" and "Hinweise": they open the sections of "Heute" (US-QS-14). */
export const LEGACY_TREATMENTS_PATH = "/treatments";
export const LEGACY_HINTS_PATH = "/hints";
/** The address that opens the layer of a topic of "Heute", e.g. `/today?sheet=treatments` (US-QS-18). */
export type TodaySection = "treatments" | "watering" | "hints";
export const todayAddress = (section: TodaySection) => `${PATHS.today}?sheet=${section}`;

/** The former address of the destination "Einstellungen": it opens the section "Einstellungen" of "Konto" (US-QS-14). */
export const LEGACY_SETTINGS_PATH = "/settings";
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

/** The former addresses of "Pflegephasen", "Pflegeprofil" and "Standorte und Licht" (US-QS-14). */
export const LEGACY_CARE_PHASES_PATH = "/care-phases";
export const LEGACY_CARE_PROFILE_PATH = "/care-profile";
export const LEGACY_LIGHT_PATH = "/light";
/** The query parameters below the plants of the Sammlung: the grouping and the open management of the locations. */
export const GROUP_PARAM = "group";
export const MANAGE_PARAM = "manage";
/** The plants grouped by care phase, with "Umstellen" (US-PHA-01, US-PHA-03). */
export const PHASES_ADDRESS = `${PATHS.collection}?view=plants&${GROUP_PARAM}=phase`;
/** The management of locations and light zones, opened in the plants of the Sammlung (US-LIC). */
export const MANAGE_ADDRESS = `${PATHS.collection}?view=plants&${MANAGE_PARAM}=locations`;
/** The address a link inside the app opens for a view: the three merged views lead to their place in the Sammlung. */
export const viewAddress = (v: LinkTarget): string =>
  v === "species"
    ? CATALOG_ADDRESS
    : v === "light"
      ? MANAGE_ADDRESS
      : v === "carePhases"
        ? PHASES_ADDRESS
        : v === "careProfile"
          ? SPECIES_MODE_ADDRESS
          : v === "addPlant"
            ? ADD_PLANT_PATH
            : PATHS[v];

type Who = {
  /** `false` hides "Freunde" (the function group "social" is off for the account, US-DEV-06). */
  social?: boolean | undefined;
  /** Destinations that are not open yet, with their text mark; they keep place, order and name (US-ONB-05, US-QS-09). */
  locks?: Partial<Record<View, string>> | undefined;
};

const FRIENDS_VIEW: View = "friends";
const ACCOUNT_VIEW: View = "account";

const visible = (id: View, who: Who) => (id === FRIENDS_VIEW ? who.social !== false : true);

const ROLE_ADDRESSES = ROLE_PAGES.map((page) => PATHS[page.id]);

/** The rows "Prüfliste" and "Betreiber" of "Konto" for the roles of an account (SG-NAV-01): a row only with its role. */
export function rolePages(roles: {
  reviewer?: boolean | undefined;
  operator?: boolean | undefined;
}): { href: string; label: string }[] {
  return ROLE_PAGES.filter((page) => roles[page.role] === true).map((page) => ({
    href: PATHS[page.id],
    label: page.text,
  }));
}

/** The five destinations of the shell (US-QS-07, DS-25, SG-NAV-01); "Freunde" is gone while its function is off. */
export function navItems(who: Who): NavItem[] {
  return ENTRIES.filter((e) => visible(e.id, who)).map((e) => ({
    href: PATHS[e.id],
    label: e.text,
    icon: <e.icon aria-hidden="true" className="size-5 shrink-0" />,
    ...(who.locks?.[e.id] ? { note: who.locks[e.id] } : {}),
    ...(e.id === ACCOUNT_VIEW ? { alsoOn: ROLE_ADDRESSES } : {}),
    ...(START_MODES[e.id] ?? {}),
  }));
}

/**
 * The page title of the address (US-QS-09, WCAG 2.4.2): the name of the navigation entry, so title, entry and heading
 * agree; a species profile has its own address below its tab (`/discover/species`, `/collection/species`). Unknown addresses redirect, so they only get the product.
 */
export function viewTitle(pathname: string): string {
  const entry = ENTRIES.find(
    (e) =>
      PATHS[e.id] === pathname ||
      (e.id === ACCOUNT_VIEW && pathname.startsWith(`${PATHS.account}/`)),
  );
  if (entry) return pageTitle(entry.text);
  const rolePage = ROLE_PAGES.find((page) => PATHS[page.id] === pathname);
  if (rolePage) return pageTitle(rolePage.text);
  if (pathname === ADD_PLANT_PATH) return pageTitle("Pflanze anlegen");
  if (pathname === EXCHANGE_PATH) return pageTitle("Tauschbörse");
  if (pathname === MATCH_PATH) return pageTitle("Passende Angebote");
  if (pathname.startsWith(`${PATHS.friends}/`)) return pageTitle("Sammlung eines Freundes");
  if (pathname.startsWith("/unlock/")) return pageTitle("Funktion freischalten");
  const species = [PROFILE_BASE, COLLECTION_PROFILE_BASE].some((b) => pathname.startsWith(`${b}/`));
  return species ? pageTitle("Artprofil") : pageTitle();
}
