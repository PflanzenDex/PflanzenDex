import { useLocation, useSearchParams } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  PLANT_LOCATION_TAB,
  PLANT_TAB_PARAM,
} from "@/shared/patterns/navigation/navigation/navigation";
import { LAYER_PARTS } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import table from "../plant-layers/plant-layers.de.json";

const t = texts(table);

/**
 * The tabs of the page of a plant and their values in the address (`?tab=`, `PLANT_TAB_PARAM`); an absent or unknown value
 * means the overview (US-QS-23). The Standort value is shared with the care rows that open it (`PLANT_LOCATION_TAB`).
 */
export const TABS = [
  { value: "ueberblick", label: t("tabs.overview") },
  { value: "verlauf", label: t("tabs.history") },
  { value: "pflege", label: t("tabs.care") },
  { value: PLANT_LOCATION_TAB[PLANT_TAB_PARAM], label: t("tabs.location") },
] as const;

/** The parts of the address that belong to one tab (the part of "Pflege", the lists of "Verlauf"): a change of tab drops them. */
const TAB_PARTS = LAYER_PARTS.filter((part) => part !== PLANT_TAB_PARAM && part !== "ltab");

/**
 * The active tab, kept in the address (US-QS-23, SG-NAV-05, SG-CTRL-01). A tab change replaces the entry instead of pushing
 * one, so one Back from any tab leaves the plant, and a reload or a copied link opens the same tab. The parts of the tab that
 * was left (`teil=profil` of "Pflege", the lists of "Verlauf") leave the address with it, so a tab opens on its first part
 * (issue 1967, F-0195).
 */
export function usePlantTab() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const raw = params.get(PLANT_TAB_PARAM);
  const tab = TABS.find((entry) => entry.value === raw)?.value ?? TABS[0].value;
  const choose = (value: string) => {
    const next = new URLSearchParams(params);
    if (value !== tab) for (const part of TAB_PARTS) next.delete(part);
    next.set(PLANT_TAB_PARAM, value);
    setParams(next, { replace: true, state: location.state });
  };
  return { tab, choose };
}
