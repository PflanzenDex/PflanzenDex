/*
 * The address parts of "Sammlung" that the start frame reads (issue 2252). A module of its own, without imports, so the start
 * chunk carries only these.
 */

/** The address of the destination (equals `PATHS.collection`). */
export const COLLECTION_ADDRESS = "/collection";
/** The per-device copy of the mode of "Sammlung" (DS-10, SG-NAV-03): the address always wins. */
export const SAMMLUNG_VIEW_KEY = "pflanzendex.collection-view";
/** The query parameter of the mode in the address, e.g. `/collection?view=species`. */
export const VIEW_PARAM = "view";
/** The query parameter that opens the management of locations and light zones over the plants (US-LIC). */
export const MANAGE_PARAM = "manage";
/** The query parameter that groups the plants of the Sammlung. */
export const GROUP_PARAM = "group";

/** The mode the management of locations lies over. */
const PLANTS = "plants";

/**
 * Whether the address opens the management of locations and light zones, which lies over the plants only (US-LIC). `view`
 * is the mode the address or the device names, none for the plants.
 */
export function managesLocations(
  params: URLSearchParams,
  view: string | null | undefined,
): boolean {
  return (view ?? PLANTS) === PLANTS && params.get(MANAGE_PARAM) === "locations";
}
