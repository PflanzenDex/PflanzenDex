import { useLocation, useNavigate } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  PLANT_TAB_PARAM,
  plantAddress,
  plantIdOfPath,
} from "@/shared/patterns/navigation/navigation/navigation";
import { belowIs } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "./plant-page.de.json";

const t = texts(table);

/**
 * The chevron of a sub-page of a plant (the notes, the observations): "Zurück zu <Name>", the same step as system Back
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
