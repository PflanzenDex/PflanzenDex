import { useLocation, useSearchParams } from "react-router";
import { SPECIES_TAB_PARAM } from "./care-page/care-address";

const TABS: readonly string[] = ["basics", "care", "origin"];

/**
 * The tab of the species page as it stands in the address (`?tab=`), so Back from a page above it shows the same tab
 * (SG-NAV-05). The first tab, and a name that is none, leave the parameter out. A tab is no step of its own: a change
 * replaces the entry and keeps its history state.
 */
export function useSpeciesTab() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const named = params.get(SPECIES_TAB_PARAM);
  return {
    value: named !== null && TABS.includes(named) ? named : "basics",
    choose: (next: string) => {
      const copy = new URLSearchParams(params);
      if (next === "basics") copy.delete(SPECIES_TAB_PARAM);
      else copy.set(SPECIES_TAB_PARAM, next);
      setParams(copy, { replace: true, state });
    },
  };
}
