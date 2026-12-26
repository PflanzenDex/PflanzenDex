import { useLayoutEffect, useRef } from "react";
import { layerGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { stackEntries } from "@/shared/platform/routing/history-guard/history-guard";
import { fallbackBelow, formGuard, plantsListSearch } from "./address/form-address";
import type { Latest, Ref } from "./address/use-form-history";

/**
 * A form opened without the app (a reload or a link) gets the plant's page below it, and the list below that, so Back
 * returns to the plant and one more Back leaves to the list (US-QS-15, US-QS-32, owner answer Q-46). The page is the
 * entry directly below the form, which a Back onto it holds the form on (issue 2145).
 */
export function useOrdering(latest: Ref<Latest>, fromApp: boolean, key: string, hasForm: boolean) {
  const ordering = useRef(false);
  useLayoutEffect(() => {
    const c = latest.current;
    if (!hasForm || fromApp) {
      ordering.current = false;
      return;
    }
    if (ordering.current) return;
    ordering.current = true;
    const { pathname, hash, search } = c.location;
    const list = { pathname: PATHS.collection, search: plantsListSearch(search) };
    const below = fallbackBelow(c.location, c.current?.plantId);
    // The page entry carries the layer's flags, not the form's: deliberate (issue 2394).
    stackEntries(c.navigate, { ...list, hash }, [
      { at: { ...below, hash }, state: layerGuard.entryState(list) },
      { at: { pathname, search, hash }, state: formGuard.entryState(below) },
    ]);
  }, [key, fromApp, hasForm, latest]);
}
