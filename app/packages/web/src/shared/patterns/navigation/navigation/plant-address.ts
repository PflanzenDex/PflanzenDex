import { PATHS, idAfterBase } from "./paths";
import { GROUP_PARAM, MANAGE_PARAM } from "./sammlung-address";

export { GROUP_PARAM, MANAGE_PARAM };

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
/** Water or fertilize several plants at once (US-BES-20); a sub-page of the Sammlung, shown only while "batch_actions" is on. */
export const BATCH_PATH = `${PATHS.collection}/batch`;
/** The plants of the Sammlung as their list shows them: the place the chevron of a plant's page leads to. */
export const PLANTS_MODE_ADDRESS = `${PATHS.collection}?view=plants`;
/** The management of locations and light zones, opened in the plants of the Sammlung. */
export const MANAGE_ADDRESS = `${PLANTS_MODE_ADDRESS}&${MANAGE_PARAM}=locations`;
/** The plants grouped by care phase, with "Umstellen" (US-PHA-01, US-PHA-03). */
export const PHASES_ADDRESS = `${PLANTS_MODE_ADDRESS}&${GROUP_PARAM}=phase`;
/** `in=<zone id>` or `in=uncounted`: the plants behind a row of the page "Lichtzonen" (US-LIC-05, US-QS-32). */
export const ZONE_LIST_PARAM = "in";
export const UNCOUNTED_LIST = "uncounted";
export const zoneListAddress = (zoneId: string): string =>
  `${PLANTS_MODE_ADDRESS}&${ZONE_LIST_PARAM}=${encodeURIComponent(zoneId)}`;
/** The query parameter that turns the page of a plant into one of its own sub-pages: `?page=notes`, `?page=signs` or `?page=verlauf`. */
export const PLANT_SUBPAGE_PARAM = "page";
/** The sub-page with the keeper's care profile, `?page=care-profile`, under a plant and under a species (US-BES-09, US-QS-32). */
export const CARE_PROFILE_PAGE = "care-profile";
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
    params.set(PLANT_SUBPAGE_PARAM, CARE_PROFILE_PAGE);
    params.set(PLANT_TAB_PARAM, "pflege");
  }
  const rest = params.toString();
  return plantAddress(id, rest ? `?${rest}` : "");
}
