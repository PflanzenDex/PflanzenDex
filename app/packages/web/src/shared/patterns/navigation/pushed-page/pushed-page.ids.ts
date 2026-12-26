import { matchPath, useLocation } from "react-router";
import { withoutLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import {
  cardIdOfPath,
  COLLECTION_DEVICE_BASE,
  COLLECTION_DEVICES_PATH,
  COLLECTION_PLANT_BASE,
  COLLECTION_WISH_BASE,
  deviceIdOfPath,
  isCardPath,
  PLANT_SUBPAGE_PARAM,
  plantIdOfPath,
  readPageOf,
  type ReadPage,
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

/** Whether the address names the page of the list "Geräte" (`/collection/devices`, US-QS-32, SG-NAV-04). */
export function useDevicesPage(): boolean {
  return matchPath(COLLECTION_DEVICES_PATH, useLocation().pathname) !== null;
}

/** The read topic whose page the address names (`/collection/costs`, …), or `null` (US-QS-32, SG-NAV-04). */
export function useReadPage(): ReadPage | null {
  return readPageOf(useLocation().pathname);
}

/**
 * The species whose card page the address names (`/collection/card/<species>` or `/discover/card/<species>`, US-QS-32), or `null`;
 * read like the plant's page. A card page of either tab names its card the same way, so the route needs no tab here.
 */
export function useCardPageId(): string | null {
  const { pathname } = useLocation();
  return cardIdOfPath(pathname) ?? (isCardPath(pathname) ? "" : null);
}

/**
 * The parts of the list in an address, as a page that opens beside the list keeps them (US-QS-32): neither the layer nor the
 * page above the one that was shown, so a row opens the page of its object.
 */
export function listParts(search: string): string {
  const params = new URLSearchParams(withoutLayer(search));
  params.delete(PLANT_SUBPAGE_PARAM);
  const text = params.toString();
  return text ? `?${text}` : "";
}
