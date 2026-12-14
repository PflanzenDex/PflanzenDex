import { useLocation } from "react-router";
import {
  COLLECTION_DEVICE_BASE,
  COLLECTION_PLANT_BASE,
  COLLECTION_WISH_BASE,
  deviceIdOfPath,
  plantIdOfPath,
  wishIdOfPath,
} from "../navigation/navigation";

/**
 * The id of the page that an address names: the decoded id, or `""` for a page of this kind whose id does not decode, or
 * `null` for any other address. `""` names nothing: the page says the object is not there and keeps its address, and the
 * list does not stand in for it (SG-NAV-09, P-10).
 */
const pageIdAt = (
  pathname: string,
  base: string,
  idOf: (pathname: string) => string | null,
): string | null => idOf(pathname) ?? (pathname.startsWith(`${base}/`) ? "" : null);

/**
 * The plant whose page the address names (`/collection/plant/<id>`, FX-41.2), or `null`. The address decides, not a route
 * parameter, so the area, the list and the page agree wherever they are rendered (a test router has no routes).
 */
export function usePlantPageId(): string | null {
  return pageIdAt(useLocation().pathname, COLLECTION_PLANT_BASE, plantIdOfPath);
}

/** The wish whose page the address names (`/collection/wish/<id>`, F-0163), or `null`; read like the plant's page. */
export function useWishPageId(): string | null {
  return pageIdAt(useLocation().pathname, COLLECTION_WISH_BASE, wishIdOfPath);
}

/** The device whose page the address names (`/collection/device/<id>`, US-EQU-01), or `null`; read like the plant's page. */
export function useDevicePageId(): string | null {
  return pageIdAt(useLocation().pathname, COLLECTION_DEVICE_BASE, deviceIdOfPath);
}
