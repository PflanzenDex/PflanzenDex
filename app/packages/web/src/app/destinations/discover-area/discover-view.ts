import { useLocation, useSearchParams } from "react-router";
import { modeChangeState } from "@/shared/platform/routing/tab-stack/tab-stack";
import { readStored, writeStored } from "@/shared/platform/browser/storage";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { leaveShownPage } from "@/shared/platform/routing/leave-gate/leave-gate";
import { DISCOVER_VIEW_KEY } from "@/shared/patterns/navigation/nav-item";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./discover-area.de.json";
import {
  DISCOVER_VIEW_PARAM,
  discoverViewOf,
  useSuggestionsOn,
  type DiscoverView,
} from "./discover-mode";

/** The mode and its switches, read by the area and by the route's fallback (`discover-mode.ts`, the light part). */
export { discoverViewOf, useSuggestionsOn, type DiscoverView };
/** Per-device convenience only: the address always wins, and a failing storage changes nothing (DS-10). The key lives in the navigation (SG-NAV-03). */
export { DISCOVER_VIEW_KEY };

const ui = texts(table);

export const DISCOVER_VIEWS: readonly { value: DiscoverView; label: string }[] = [
  { value: "suggestions", label: ui("view.suggestions") },
  { value: "catalog", label: ui("view.catalog") },
];

/**
 * The mode of the destination "Entdecken" (US-QS-14), see `discoverViewOf`. Switching replaces the history entry, so one
 * Back leaves Entdecken (SG-NAV-05), remembers the choice and tells screen readers; the state `keepFocus` leaves the focus
 * on the control (RouteFocus). A pushed species page beside the catalog (US-QS-32) changes nothing here: its address keeps
 * the mode of the list (`useOpenPage`).
 */
export function useDiscoverView(): { view: DiscoverView; choose: (v: DiscoverView) => void } {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const announce = useAnnounce();
  const suggestions = useSuggestionsOn();
  const view = discoverViewOf(
    params.toString(),
    readStored(DISCOVER_VIEW_KEY) ?? null,
    suggestions,
  );
  const choose = (next: DiscoverView) => {
    if (next === view) return;
    // The switch replaces a page beside the catalog: with unsaved input there it asks first (SG-FORM-06).
    leaveShownPage(() => {
      writeStored(DISCOVER_VIEW_KEY, next);
      setParams({ [DISCOVER_VIEW_PARAM]: next }, { replace: true, state: modeChangeState(state) });
      announce?.announce(DISCOVER_VIEWS.find((o) => o.value === next)?.label ?? "");
    });
  };
  return { view, choose };
}
