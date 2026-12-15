import { DISPLAY_NAME, pageTitle } from "../nav-item";
import { entryTitle, todaySectionTitle } from "./nav-list/nav-list";
import { PATHS, idAfterBase, type View } from "./paths";
import { MATCH_HELP_PATH, isExchangePath } from "./friends-address";
import { COLLECTION_DEVICE_BASE } from "./device-address";
import { COLLECTION_WISH_BASE } from "./wish-address";
import { todaySectionOf } from "./today-sections";

// The destinations and the addresses of their views live in `nav-list/nav-list.tsx` and `paths.ts`; they are re-exported here, the one door.
export { navItems, rolePages, todaySectionTitle } from "./nav-list/nav-list";
export { PATHS, accountAddress, functionLayerId, type AccountSection, type View } from "./paths";
export { FRIENDS_PAGES, friendsPageAddress, type FriendsPage } from "./friends-address";
export {
  COLLECTION_DEVICE_BASE,
  EQUIPMENT_MODE_ADDRESS,
  deviceAddress,
  deviceIdOfPath,
  legacyDeviceAddress,
} from "./device-address";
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
export const IMPORT_PATH = `${PATHS.collection}/import`;
export const LEGACY_SPECIES_PATH = "/species";
export const CATALOG_ADDRESS = `${PATHS.discover}?view=catalog`;
export const PROFILE_BASE = `${PATHS.discover}/species`;
export const COLLECTION_PROFILE_BASE = `${PATHS.collection}/species`;
export const profileAddress = (id: string) => `${PROFILE_BASE}/${encodeURIComponent(id)}`;
/** The pages of the plants, pushed in the stack of the Sammlung: `/collection/plant/<id>` (US-QS-32, SG-NAV-04, FX-41.2). */
export const COLLECTION_PLANT_BASE = `${PATHS.collection}/plant`;
/**
 * The address of one plant: its page in the stack of the Sammlung, `/collection/plant/<id>`, the id URI-encoded, at every width.
 * A row or a link that names a plant opens it with this address (US-QS-32, SG-NAV-04); a direct link reads the plant by its id.
 * `search` is the part after the address (`?tab=pflege`).
 */
export const plantAddress = (id: string, search = ""): string =>
  `${COLLECTION_PLANT_BASE}/${encodeURIComponent(id)}${search}`;
/**
 * The ID of the plant whose page the path names (`/collection/plant/<id>`), decoded; `null` for any other path and for an id that
 * does not decode (a broken `%` escape): the page then shows its state for no plant, never a raw segment as an id (SG-NAV-09).
 */
export const plantIdOfPath = (pathname: string): string | null =>
  idAfterBase(COLLECTION_PLANT_BASE, pathname);
/** The plants of the Sammlung as their list shows them: the place the chevron of a plant's page leads to. */
export const PLANTS_MODE_ADDRESS = `${PATHS.collection}?view=plants`;
/** `in=<zone id>` or `in=uncounted`: the plants behind a row of the sheet "Lichtzonen" (US-LIC-05, US-QS-32). */
export const ZONE_LIST_PARAM = "in";
export const UNCOUNTED_LIST = "uncounted";
export const zoneListAddress = (zoneId: string): string =>
  `${PLANTS_MODE_ADDRESS}&${ZONE_LIST_PARAM}=${encodeURIComponent(zoneId)}`;
/** The query parameter that turns the page of a plant into one of its own sub-pages: `?page=notes`, `?page=signs` or `?page=verlauf`. */
export const PLANT_SUBPAGE_PARAM = "page";
/** The query parameter of the tab on the page of a plant (US-QS-23, FX-41.2). */
export const PLANT_TAB_PARAM = "tab";
/**
 * The tab of the page of a plant that holds its location (US-QS-32, FR-PHA-03): `tab=standort` on `/collection/plant/<id>` opens
 * it. Defined here, not in the plant page, so the care rows reach it without the page's module.
 */
export const PLANT_LOCATION_TAB = { [PLANT_TAB_PARAM]: "standort" } as const;
/** The page of a plant on its tab Standort, where its light zone is set (US-LIC-05). */
export const plantLocationAddress = (id: string): string =>
  plantAddress(id, `?${PLANT_TAB_PARAM}=${PLANT_LOCATION_TAB[PLANT_TAB_PARAM]}`);

/** The old address parts of a plant's layers and forms that are `?sheet=<kind>-<id>`: the redirect keeps `tab` and the like. */
const LEGACY_SHEET = /^(plant|profil|notes|signs)-(.+)$/;

/** A form of another plant than the layer names is dropped: the page of one plant never opens the form of a second (FX-41.2). */
function dropForeignForm(params: URLSearchParams, id: string): void {
  if (!params.has("plant") || params.get("plant") === id) return;
  params.delete("form");
  params.delete("plant");
}

/**
 * Where an old address of the plants leads (issue 1889, FX-41.2): `/collection?view=plants&sheet=plant-<id>` (the layer of a
 * plant, also with `tab=` and `teil=`), `profil-<id>` (the care profile), `notes-<id>` and `signs-<id>`, and
 * `?form=<kind>&plant=<id>` (the form of a plant, unless it came from the archive). The redirect replaces the entry, so Back
 * never returns to the old address. `null` for any other address.
 */
export function legacyPlantAddress(pathname: string, search: string): string | null {
  if (pathname !== PATHS.collection) return null;
  const params = new URLSearchParams(search);
  const sheet = LEGACY_SHEET.exec(params.get("sheet") ?? "");
  const formPlant = params.get("form") !== null ? params.get("plant") : null;
  const id = sheet?.[2] ?? (params.get("origin") === null ? formPlant : null);
  if (!id) return null;
  const kind = sheet?.[1];
  if (sheet) dropForeignForm(params, id);
  params.delete("sheet");
  params.delete("view");
  if (kind === "notes" || kind === "signs") params.set(PLANT_SUBPAGE_PARAM, kind);
  if (kind === "profil") {
    params.set("sheet", `profil-${id}`);
    params.set(PLANT_TAB_PARAM, "pflege");
  }
  const rest = params.toString();
  return plantAddress(id, rest ? `?${rest}` : "");
}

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

/**
 * The page title of the address (US-QS-09, WCAG 2.4.2): the name of the navigation entry, so title, entry and heading
 * agree; a species profile has its own address below its tab (`/discover/species`, `/collection/species`). Unknown addresses redirect, so they only get the product.
 */
export function viewTitle(pathname: string): string {
  const entry = entryTitle(pathname);
  if (entry) return pageTitle(entry);
  const section = todaySectionOf(pathname);
  if (section !== null) return pageTitle(todaySectionTitle(section));
  if (isExchangePath(pathname)) return pageTitle("Tauschbörse");
  if (pathname === MATCH_PATH) return pageTitle("Passende Angebote");
  if (pathname === MATCH_HELP_PATH) return pageTitle("So funktionieren Anfragen");
  if (pathname.startsWith(`${PATHS.friends}/`)) return pageTitle("Sammlung eines Freundes");
  if (pathname.startsWith("/unlock/")) return pageTitle("Funktion freischalten");
  if (pathname.startsWith(`${COLLECTION_PLANT_BASE}/`)) return pageTitle("Pflanze");
  if (pathname.startsWith(`${COLLECTION_WISH_BASE}/`)) return pageTitle("Wunsch");
  if (pathname.startsWith(`${COLLECTION_DEVICE_BASE}/`)) return pageTitle("Gerät");
  const species = [PROFILE_BASE, COLLECTION_PROFILE_BASE].some((b) => pathname.startsWith(`${b}/`));
  return species ? pageTitle("Artprofil") : pageTitle();
}
