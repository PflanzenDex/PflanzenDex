import { PATHS, idAfterBase } from "./paths";

/** The mode "Geräte" of the Sammlung as its list shows it: the place the chevron of a device's page leads to. */
export const EQUIPMENT_MODE_ADDRESS = `${PATHS.collection}?view=equipment`;
/** The list "Geräte" as a page of its own, pushed in the stack of the Sammlung (US-QS-32, SG-NAV-04). */
export const COLLECTION_DEVICES_PATH = `${PATHS.collection}/devices`;
/** The value of `?tab=` for the filtered state of that page; `tab`, so a change of the filter is one view (SG-NAV-05). */
export const UNPRICED_TAB = "unpriced";
/** The page with the records without a price only (US-EQU-09): where "… ohne Preis" of the sheet "Kosten" leads. */
export const UNPRICED_DEVICES_ADDRESS = `${COLLECTION_DEVICES_PATH}?tab=${UNPRICED_TAB}`;
/** The pages of the devices, pushed in the stack of the Sammlung: `/collection/device/<id>` (US-QS-32, US-EQU-01, SG-NAV-04). */
export const COLLECTION_DEVICE_BASE = `${PATHS.collection}/device`;
/** The address of one device: its page in the stack of the Sammlung, the id URI-encoded, at every width. */
export const deviceAddress = (id: string, search = ""): string =>
  `${COLLECTION_DEVICE_BASE}/${encodeURIComponent(id)}${search}`;
/** The ID of the device whose page the path names (`/collection/device/<id>`), decoded; `null` for any other path (SG-NAV-09). */
export const deviceIdOfPath = (pathname: string): string | null =>
  idAfterBase(COLLECTION_DEVICE_BASE, pathname);

/** The mode of the list in the address, read from the address itself, so no literal of a mode stands in a comparison. */
const LIST_MODE = new URL(EQUIPMENT_MODE_ADDRESS, "http://app.invalid").searchParams.get("view");
const ITEM_LAYER = /^item-(.+)$/;
/** The former sheet of the list, on `?view=equipment` or on an address that names no mode (the device remembers it). */
const ITEMS_SHEET = "items";

/** The page the former sheet of the list leads to, filtered when it was (`&tab=unpriced`). */
const listPageOf = (params: URLSearchParams): string =>
  params.get("tab") === UNPRICED_TAB ? UNPRICED_DEVICES_ADDRESS : COLLECTION_DEVICES_PATH;

/**
 * Where the old address of a device's layer or of the list's sheet leads (US-QS-32, US-EQU-01): `/collection?view=equipment`
 * with `&sheet=item-<id>` to the page of that device, with `&sheet=items` to the page of the list. `null` for every other
 * address. The redirect replaces the entry, so Back does not return to the old address.
 */
export function legacyDeviceAddress(pathname: string, search: string): string | null {
  if (pathname !== PATHS.collection) return null;
  const params = new URLSearchParams(search);
  const mode = params.get("view");
  const sheet = params.get("sheet") ?? "";
  if (sheet === ITEMS_SHEET && (mode === null || mode === LIST_MODE)) return listPageOf(params);
  if (mode !== LIST_MODE) return null;
  const id = ITEM_LAYER.exec(sheet)?.[1];
  return id ? deviceAddress(id) : null;
}
