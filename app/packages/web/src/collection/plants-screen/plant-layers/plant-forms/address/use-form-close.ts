import { useCallback, type Dispatch, type SetStateAction } from "react";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { walkOverGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import { SHEET_PARAM, fallbackBelow, onPlantPage, plantsListSearch } from "./form-address";
import { stepOffGuard, type Latest, type Refs } from "./use-form-history";

/**
 * Whether the entry below the form is a page or a layer (the plant's page, or the archive): leaving to the list then goes one
 * entry further back (US-QS-32). A form without one below it (none is opened so) leaves in one step.
 */
const layerBelow = (refs: Refs): boolean => {
  const below = refs.named.current?.below;
  return (
    below !== undefined &&
    below !== null &&
    (onPlantPage(below.pathname) || new URLSearchParams(below.search).has(SHEET_PARAM))
  );
};

/**
 * Closes the form from the guard entry above it (US-QS-15, issue 2158): the guard becomes a plain entry of the entry the
 * form closes to, and the step back reaches it over the form's own entry (`walkOverGuard`). That is the plant's layer, or
 * with `toList` the list below it (US-QS-32). The guard is read from `refs.guarded` by the caller, since the router may not
 * show the guard entry yet.
 */
function closeOverGuard(c: Latest, refs: Refs, toList: boolean): void {
  const { hash, search } = c.location;
  const layer = refs.named.current?.below ?? fallbackBelow(c.location, c.current?.plantId);
  if (toList && layerBelow(refs)) {
    walkOverGuard(
      c.navigate,
      { pathname: PATHS.collection, search: plantsListSearch(search), hash },
      3,
    );
    return;
  }
  walkOverGuard(c.navigate, { ...layer, hash });
}

/** The handlers that close a form, and the question "Eingabe verwerfen?" (US-QS-15). */
export function useCloseActions(
  latest: { current: Latest },
  refs: Refs,
  setAsking: Dispatch<SetStateAction<boolean>>,
  setNotice: Dispatch<SetStateAction<string | null>>,
) {
  const closeNow = useCallback(
    (text?: string, toList = false) => {
      const c = latest.current;
      // Read before the refs are cleared: the guard entry is on the history at once, while the latest render may not show it
      // yet (issue 2158).
      const overGuard = refs.guarded.current;
      refs.dirty.current = false;
      refs.guarded.current = false;
      refs.asked.current = null;
      setAsking(false);
      if (text !== undefined) setNotice(text);
      // A held form is on screen too (issue 2145): its close walks back from its entry, as a shown form (issue 2154).
      if (!c.current && !c.held) return;
      if (overGuard) {
        closeOverGuard(c, refs, toList);
        return;
      }
      refs.leaving.current = true;
      // The form's own entry, and with `toList` the layer below it (US-QS-32).
      void c.navigate(toList && layerBelow(refs) ? -2 : -1);
    },
    [latest, refs, setAsking, setNotice],
  );
  const requestLeave = useCallback(() => {
    refs.asked.current = null;
    if (refs.dirty.current) setAsking(true);
    else closeNow();
  }, [closeNow, refs, setAsking]);
  const followLink = useCallback(
    (action: () => void) => {
      if (!refs.dirty.current) return stepOffGuard(latest.current, refs, action);
      refs.asked.current = action;
      setAsking(true);
    },
    [latest, refs, setAsking],
  );
  const keepEditing = useCallback(() => {
    refs.asked.current = null;
    setAsking(false);
  }, [refs, setAsking]);
  const discard = () => {
    const link = refs.asked.current;
    if (!link) return closeNow();
    refs.asked.current = null;
    refs.dirty.current = false;
    setAsking(false);
    stepOffGuard(latest.current, refs, link);
  };
  // Buttons call these with their event: only the notice text is taken from an argument.
  return {
    leave: (text?: string, toList?: boolean) => closeNow(text, toList),
    requestLeave,
    followLink,
    keepEditing,
    discard,
  };
}
