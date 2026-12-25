// Only lazy pages read this, so it stays out of the first load (DS-08).
import { CARE_PROFILE_PAGE, PLANT_SUBPAGE_PARAM } from "../navigation/navigation";
import { pushedFrom } from "../pushed-page/pushed-page.state";

/**
 * The link that pushes the care profile page over the page at `pathname`, a plant or a species (US-BES-09, US-QS-32,
 * SG-SHEET-01). The rest of the address stays, so Back leads to the page as it was.
 */
export function careProfileLink(pathname: string, search: string) {
  const params = new URLSearchParams(search);
  params.set(PLANT_SUBPAGE_PARAM, CARE_PROFILE_PAGE);
  return { to: `${pathname}?${params.toString()}`, state: pushedFrom(pathname) };
}
