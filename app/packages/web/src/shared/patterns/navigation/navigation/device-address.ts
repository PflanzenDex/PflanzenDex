import { PATHS, idAfterBase } from "./paths";

/** The mode "Geräte" of the Sammlung as its list shows it: the place the chevron of a device's page leads to. */
export const EQUIPMENT_MODE_ADDRESS = `${PATHS.collection}?view=equipment`;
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

/**
 * Where the old address of a device's layer leads (US-QS-32, US-EQU-01): `/collection?view=equipment&sheet=item-<id>` to the
 * page of that device. `null` for every other address. The redirect replaces the entry, so Back does not return to the old
 * address.
 */
export function legacyDeviceAddress(pathname: string, search: string): string | null {
  if (pathname !== PATHS.collection) return null;
  const params = new URLSearchParams(search);
  if (params.get("view") !== LIST_MODE) return null;
  const id = ITEM_LAYER.exec(params.get("sheet") ?? "")?.[1];
  return id ? deviceAddress(id) : null;
}
