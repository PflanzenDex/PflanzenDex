// The addresses of my care profile of a species: a page above the species page (US-BES-09, US-QS-32).
import {
  CARE_PROFILE_PAGE,
  PLANT_SUBPAGE_PARAM,
} from "@/shared/patterns/navigation/navigation/navigation";

/** The tab of the species page, in the address as `?tab=`. */
export const SPECIES_TAB_PARAM = "tab";
/** The tab that carries the opener of my care profile: the way back from the page leads to it. */
export const CARE_TAB = "care";
/** The id of the sheet that my care profile was, in old addresses. */
const OLD_SHEET = "care";

/** Whether the address names the page of my care profile (`?page=`). */
export const isCarePage = (search: string): boolean =>
  new URLSearchParams(search).get(PLANT_SUBPAGE_PARAM) === CARE_PROFILE_PAGE;

/**
 * My care profile was a sheet, `?sheet=care`: that address leads to its page over the tab "Pflege" and keeps the rest
 * (US-QS-32, Q-98). The query of the new address, or `null` for any other address.
 */
export function careSheetSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  if (params.get("sheet") !== OLD_SHEET) return null;
  params.delete("sheet");
  params.set(PLANT_SUBPAGE_PARAM, CARE_PROFILE_PAGE);
  params.set(SPECIES_TAB_PARAM, CARE_TAB);
  return `?${params.toString()}`;
}

/** The query of the species page below my care profile: its tab "Pflege", without the page and its landing field. */
export function belowCarePage(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(PLANT_SUBPAGE_PARAM);
  params.delete("field");
  params.set(SPECIES_TAB_PARAM, CARE_TAB);
  return `?${params.toString()}`;
}
