import { useEffect } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  CARE_PROFILE_PAGE,
  PLANT_SUBPAGE_PARAM,
  PLANT_TAB_PARAM,
  plantAddress,
  plantIdOfPath,
} from "@/shared/patterns/navigation/navigation/navigation";
import { belowIs } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "./plant-page.de.json";

const t = texts(table);

/**
 * The chevron of a sub-page of a plant: "Zurück zu <Name>", the same step as system Back
 * (SG-HEAD-04, SG-NAV-05). The label names the plant, so the target is the plant's page: when the entry below is known to be
 * that page (the opener pushed the sub-page from it, `pushedFrom`), it goes one entry back and the plant shows as it was, on
 * its tab. For any other history, a direct link, a reload in a new tab or some other page below, it replaces the sub-page by
 * the plant's page on the tab the address names, so it never leaves the app and never lands on another page than the label names.
 */
export function useSubpageBack(card: Pick<SpecimenCard, "id" | "name">) {
  const navigate = useNavigate();
  const { state, search } = useLocation();
  // The tab of the address stays: a reload or a direct link on a sub-page leads back to the plant on its own tab.
  const tab = new URLSearchParams(search).get(PLANT_TAB_PARAM);
  const plant = plantAddress(
    card.id,
    tab === null ? "" : `?${PLANT_TAB_PARAM}=${encodeURIComponent(tab)}`,
  );
  return {
    label: t("back.plant", { name: card.name }),
    onBack: () => {
      if (belowIs(state, (pathname) => plantIdOfPath(pathname) === card.id)) void navigate(-1);
      else void navigate(plant, { replace: true });
    },
  };
}

/**
 * `?page=` names no page of the plant (a part that is not wired, or a name that does not exist): the plant shows, and the name
 * leaves the address by a replace, so no stale param stays (US-QS-32, P-10). A number is an old page number of a list, which the
 * list strips; it is no name, so it stays out of this (`stale` is false for it).
 */
export function useDropStaleSubPage(stale: boolean): void {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const name = params.get(PLANT_SUBPAGE_PARAM);
  const isName = name !== null && Number.isNaN(Number(name));
  useEffect(() => {
    if (!stale || !isName) return;
    const next = new URLSearchParams(params);
    next.delete(PLANT_SUBPAGE_PARAM);
    setParams(next, { replace: true, state });
  }, [stale, isName, params, setParams, state]);
}

/**
 * The care profile of a plant was a sheet, `?sheet=profil-<id>`: that address leads to its page over the tab "Pflege" and keeps
 * the rest (US-QS-32, Q-98). Where the replace goes, or `null` for any other address.
 */
export function useOldCareSheet(id: string) {
  const { search, state } = useLocation();
  const params = new URLSearchParams(search);
  if (params.get("sheet") !== `profil-${id}`) return null;
  params.delete("sheet");
  params.set(PLANT_SUBPAGE_PARAM, CARE_PROFILE_PAGE);
  params.set(PLANT_TAB_PARAM, "pflege");
  return { to: { search: `?${params.toString()}` }, state };
}
