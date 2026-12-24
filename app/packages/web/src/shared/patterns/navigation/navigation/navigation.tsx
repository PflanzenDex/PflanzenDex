import { texts } from "@/shared/lib/text-rules/texts";
import { DISPLAY_NAME, pageTitle } from "../nav-item";
import { entryTitle, todaySectionTitle } from "./nav-list/nav-list";
import { PATHS, type View } from "./paths";
import { MATCH_HELP_PATH, isExchangePath, isMatchCardPath } from "./friends-address";
import { COLLECTION_CARD_BASE, DISCOVER_CARD_BASE } from "./card-address";
import { COLLECTION_DEVICE_BASE, COLLECTION_DEVICES_PATH } from "./device-address";
import { COLLECTION_PROFILE_BASE, PROFILE_BASE } from "./species-address";
import { COLLECTION_WISH_BASE } from "./wish-address";
import { COLLECTION_PLANT_BASE } from "./plant-address";
import { todaySectionOf } from "./today-sections";
import table from "./nav-list/nav-list.de.json";

const ui = texts(table);

// The destinations and the addresses of their views live in `nav-list/nav-list.tsx` and `paths.ts`; they are re-exported here, the one door.
export { navItems, rolePages, todaySectionTitle } from "./nav-list/nav-list";
export { PATHS, accountAddress, functionLayerId, type AccountSection, type View } from "./paths";
export { FRIENDS_PAGES, friendsPageAddress, type FriendsPage } from "./friends-address";
export {
  COLLECTION_CARD_BASE,
  DISCOVER_CARD_BASE,
  SUGGESTIONS_ADDRESS,
  cardIdOfPath,
  isCardPath,
} from "./card-address";
export {
  COLLECTION_PROFILE_BASE,
  PROFILE_BASE,
  legacyComparisonAddress,
  legacySpeciesSheet,
  profileAddress,
} from "./species-address";
export {
  COLLECTION_DEVICE_BASE,
  COLLECTION_DEVICES_PATH,
  EQUIPMENT_MODE_ADDRESS,
  UNPRICED_DEVICES_ADDRESS,
  UNPRICED_TAB,
  deviceAddress,
  deviceIdOfPath,
  legacyDeviceAddress,
} from "./device-address";
export {
  COLLECTION_PLANT_BASE,
  PLANTS_MODE_ADDRESS,
  PLANT_LOCATION_TAB,
  PLANT_SUBPAGE_PARAM,
  PLANT_TAB_PARAM,
  UNCOUNTED_LIST,
  ZONE_LIST_PARAM,
  legacyPlantAddress,
  plantAddress,
  plantIdOfPath,
  plantLocationAddress,
  zoneListAddress,
} from "./plant-address";
export {
  COLLECTION_WISH_BASE,
  WISHLIST_MODE_ADDRESS,
  WISH_LIST_PARAM,
  legacyWishAddress,
  wishAddress,
  wishIdOfPath,
  wishSubPageAddress,
  wishSubPageOf,
  type WishSubPage,
} from "./wish-address";
export {
  TODAY_SECTION,
  TODAY_SECTIONS,
  formerTodayAddress,
  todayAddress,
  todaySectionOf,
  type TodaySection,
} from "./today-sections";

/** Accessible name of every brand link; the brand leads to "Heute", the home screen (US-QS-16). */
export const BRAND_LINK_LABEL = `${DISPLAY_NAME}, zu Heute`;

/** What a link inside the app can open: a destination, or one of the three views that moved into the Sammlung (US-QS-14). */
export type LinkTarget = View | "species" | "light" | "carePhases" | "careProfile" | "addPlant";

/** The exchange (ADR 0012) lives below "Freunde", no destination of its own (US-SOZ-08). */
export const EXCHANGE_PATH = "/friends/exchange";
/** The match deck (epic TAU) is a mode of "Freunde" next to the exchange, no destination of its own (US-QS-14). */
export const MATCH_PATH = "/friends/match";

/**
 * The catalog of the species is the mode "Katalog" of "Entdecken" (US-QS-14); the former destination "Arten" at
 * `/species` redirects there (`LEGACY_SPECIES_PATH`). The page of one species is pushed in the stack of the tab it was
 * opened from (US-QS-32, SG-NAV-08): below "Entdecken" (`/discover/species/:id`, also the place of a link that belongs to no
 * tab) or below "Sammlung" (`/collection/species/:id`). The bar keeps that tab selected; the old `/species/:id` redirects.
 */
/** The quick flow for a further plant (US-ONB-01) is the sheet `new-plant` of the plants (US-QS-32, SG-SHEET-09). */
export const NEW_PLANT_LAYER = "new-plant";
export const ADD_PLANT_ADDRESS = `${PATHS.collection}?view=plants&sheet=${NEW_PLANT_LAYER}`;
/** The former page of the flow: `legacyRoutes` redirects it to `ADD_PLANT_ADDRESS`, so old links keep working. */
export const ADD_PLANT_PATH = `${PATHS.collection}/new`;
/** The print of the QR pot labels of the plants (US-BES-17); a sub-page of the Sammlung, shown only while "pot_labels" is on. */
export const LABELS_PATH = `${PATHS.collection}/labels`;
/** `plant=<id>`: the plant that is already picked on the print page (owner answer Q-133). */
export const LABELS_PLANT_PARAM = "plant";
export const labelsAddress = (plantId: string): string =>
  `${LABELS_PATH}?${LABELS_PLANT_PARAM}=${encodeURIComponent(plantId)}`;
export const IMPORT_PATH = `${PATHS.collection}/import`;
/** The page of the milestones, below the species of the Sammlung (US-POK-11, Q-96). */
export const MILESTONES_PATH = `${PATHS.collection}/milestones`;
/** Where the old address of the milestones layer leads (`/collection?sheet=milestones`), else `null`. */
export function legacyMilestonesAddress(pathname: string, search: string): string | null {
  const sheet = new URLSearchParams(search).get("sheet");
  return pathname === PATHS.collection && sheet === "milestones" ? MILESTONES_PATH : null;
}
/** The page of the archive, below the plants of the Sammlung (US-BES-07, issue 1855). */
export const ARCHIVE_PATH = `${PATHS.collection}/archive`;
/** Where the old address of the Archiv layer leads (`/collection?view=plants&sheet=archive`), else `null`. */
export function legacyArchiveAddress(pathname: string, search: string): string | null {
  const sheet = new URLSearchParams(search).get("sheet");
  return pathname === PATHS.collection && sheet === "archive" ? ARCHIVE_PATH : null;
}
export const LEGACY_SPECIES_PATH = "/species";
export const CATALOG_ADDRESS = `${PATHS.discover}?view=catalog`;
/** The proposal layer of the catalog (`?sheet=propose`, US-QS-21): "Art vorschlagen" opens its form at once, not the list (F-0240). */
export const PROPOSE_ADDRESS = `${CATALOG_ADDRESS}&sheet=propose`;
/** The proposal form that starts with a light zone 2 to 4 (`&zone=<n>`): "Art vorschlagen" of a deck for one zone (US-ENT-07). */
export const proposeAddress = (zone?: number): string =>
  zone === undefined ? PROPOSE_ADDRESS : `${PROPOSE_ADDRESS}&zone=${zone}`;
/** The former addresses of "Wunschliste" and "Artenvergleich": the third mode and an arrangement of the species of the Sammlung (US-QS-14). */
export const LEGACY_WISHLIST_PATH = "/wishlist";
export const LEGACY_DIFFICULTY_PATH = "/difficulty";
/** The comparison of the species by difficulty (US-BES-05). */
export const DIFFICULTY_ADDRESS = `${PATHS.collection}?view=species&sort=difficulty`;

/** The former Pokédex address: it opens the species mode of the Sammlung, so old links keep working (US-QS-14). */
export const LEGACY_POKEDEX_PATH = "/pokedex";
/** Where the old Pokédex address leads: the destination "Sammlung" in its species mode. */
export const SPECIES_MODE_ADDRESS = `${PATHS.collection}?view=species`;

/** The former addresses of the destinations "Behandlung" and "Hinweise": they open the sections of "Heute" (US-QS-14). */
export const LEGACY_TREATMENTS_PATH = "/treatments";
export const LEGACY_HINTS_PATH = "/hints";
/** The former address of the destination "Einstellungen": it opens the section "Einstellungen" of "Konto" (US-QS-14). */
export const LEGACY_SETTINGS_PATH = "/settings";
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
            ? ADD_PLANT_ADDRESS
            : PATHS[v];

/** The pages with one fixed address each and their titles. */
const FIXED_TITLES: Readonly<Record<string, Parameters<typeof ui>[0]>> = {
  [MATCH_PATH]: "title.match",
  [ARCHIVE_PATH]: "title.archive",
  [MILESTONES_PATH]: "title.milestones",
  [COLLECTION_DEVICES_PATH]: "title.devices",
  [MATCH_HELP_PATH]: "title.matchHelp",
};
/**
 * The page title of the address (US-QS-09, WCAG 2.4.2): the name of the navigation entry, so title, entry and heading
 * agree; a species profile has its own address below its tab (`/discover/species`, `/collection/species`). Unknown addresses redirect, so they only get the product.
 */
export function viewTitle(pathname: string): string {
  const entry = entryTitle(pathname);
  if (entry) return pageTitle(entry);
  const section = todaySectionOf(pathname);
  if (section !== null) return pageTitle(todaySectionTitle(section));
  if (isExchangePath(pathname)) return pageTitle(ui("title.exchange"));
  const fixed = FIXED_TITLES[pathname];
  if (fixed !== undefined) return pageTitle(ui(fixed));
  if (isMatchCardPath(pathname)) return pageTitle(ui("title.card"));
  if (pathname.startsWith(`${PATHS.friends}/`)) return pageTitle(ui("title.friend"));
  if (pathname.startsWith("/unlock/")) return pageTitle(ui("title.unlock"));
  if (pathname.startsWith(`${COLLECTION_PLANT_BASE}/`)) return pageTitle(ui("title.plant"));
  if (pathname.startsWith(`${COLLECTION_WISH_BASE}/`)) return pageTitle(ui("title.wish"));
  if (pathname.startsWith(`${COLLECTION_DEVICE_BASE}/`)) return pageTitle(ui("title.device"));
  if ([COLLECTION_CARD_BASE, DISCOVER_CARD_BASE].some((b) => pathname.startsWith(`${b}/`)))
    return pageTitle(ui("title.card"));
  const species = [PROFILE_BASE, COLLECTION_PROFILE_BASE].some((b) => pathname.startsWith(`${b}/`));
  return species ? pageTitle(ui("title.species")) : pageTitle();
}
