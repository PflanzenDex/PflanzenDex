import { useLocation } from "react-router";
import { ZONE_LIST_PARAM } from "@/shared/patterns/navigation/navigation/navigation";

/**
 * The list of plants that the address names (`?view=plants&in=<zone id>` or `in=uncounted`, US-LIC-05), or `null`: the
 * address decides, so the area, the list and the page agree wherever they are rendered. An empty value names no list and
 * the page says so (SG-NAV-09, P-10).
 */
export function useZoneList(): string | null {
  return new URLSearchParams(useLocation().search).get(ZONE_LIST_PARAM);
}
