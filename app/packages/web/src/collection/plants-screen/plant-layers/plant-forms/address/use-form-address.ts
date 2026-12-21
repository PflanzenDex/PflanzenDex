import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { BELOW } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { quietFrom } from "@/shared/platform/routing/route-focus/quiet-steps";
import { walkOverGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import {
  FROM_APP,
  GUARD,
  SHEET_PARAM,
  fallbackBelow,
  formOf,
  formSearch,
  onPlantPage,
  originIsArchive,
  plantsListSearch,
  stateFlag,
  type FormAddress,
  type FormKind,
} from "./form-address";
import {
  armGuard,
  isHeldForm,
  useArmGuard,
  useKeepNamed,
  useLatest,
  type Latest,
  type Refs,
} from "./use-form-history";
import { usePopGuard } from "./use-pop-guard";
import { useOrdering } from "../use-form-ordering";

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
function useCloseActions(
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
    if (refs.dirty.current) setAsking(true);
    else closeNow();
  }, [closeNow, refs, setAsking]);
  const keepEditing = useCallback(() => setAsking(false), [setAsking]);
  // Buttons call these with their event: only the notice text is taken from an argument.
  return {
    leave: (text?: string, toList?: boolean) => closeNow(text, toList),
    requestLeave,
    keepEditing,
    discard: () => closeNow(),
  };
}

/** The handlers that open a form and note its changed state: a changed form arms the guard, a save settles it. */
function useFormInput(
  latest: { current: Latest },
  refs: Refs,
  setNotice: Dispatch<SetStateAction<string | null>>,
) {
  const open = useCallback(
    (kind: FormKind, plantId: string) => {
      const c = latest.current;
      setNotice(null);
      // The entry below the form is the one it is opened from: the plant's layer on its tab, the Archiv layer, or the list
      // (US-QS-32). The form is pushed above it, so Back, the chevron and "Abbrechen" return there (SG-NAV-05, Q-46).
      const below = { pathname: c.location.pathname, search: c.location.search };
      void c.navigate(
        {
          pathname: c.location.pathname,
          search: formSearch(c.location.search, kind, plantId),
          hash: c.location.hash,
        },
        { state: { [FROM_APP]: true, [BELOW]: below } },
      );
    },
    [latest, setNotice],
  );
  // The form reports whether it differs from its start value, whatever the address names at that moment (issue 3064).
  const changed = useCallback(
    (dirty: boolean) => {
      refs.dirty.current = dirty;
      if (dirty) armGuard(latest.current, refs);
    },
    [latest, refs],
  );
  const settle = useCallback(() => {
    // The save is the form's input written: nothing is unsaved, with or without a guard entry above the form.
    refs.dirty.current = false;
    if (!refs.guarded.current) return;
    refs.guarded.current = false;
    // Two steps back, over the guard entry and the form's own entry, to the entry below the form: `usePopGuard` pushes the
    // form again there, so no guard entry stays ahead of it (issue 2165). A plain step back would leave the guard ahead.
    refs.settling.current = true;
    // The focus stays where the save left it: the steps of the settle are the app's, not the person's (issue 2165).
    quietFrom(latest.current.location.key);
    void latest.current.navigate(-2);
  }, [latest, refs]);
  return { open, changed, settle };
}

/** The forms of a plant as full views with an address (US-QS-15, DS-59, DS-68); the history guard is `usePopGuard`. */
export function useFormAddress(enabled: boolean): FormAddress {
  const location = useLocation();
  const navigate = useNavigate();
  const type = useNavigationType();
  const current = enabled ? formOf(location.search) : null;
  const fromApp = stateFlag(location.state, FROM_APP) || stateFlag(location.state, GUARD);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [refs] = useState<Refs>(() => ({
    dirty: { current: false },
    guarded: { current: false },
    leaving: { current: false },
    named: { current: null },
    settling: { current: false },
    pushing: { current: false },
  }));
  // A Back that passes the form with unsaved input holds it on screen until its question is answered (issue 2145).
  const landed = { pathname: location.pathname, search: location.search };
  const held = isHeldForm({ enabled, current, type, state: location.state, landed, refs });
  // The form the render shows: the one the address names, or the one a held render keeps.
  const shown = current ?? (held ? refs.named.current : null);
  // A held form keeps the way back it had: the address no longer names it, its last entry does.
  const heldSearch = held ? (refs.named.current?.at.search ?? "") : "";
  const shownSearch = current ? location.search : heldSearch;
  const latest = useLatest({ location, current, held, navigate, type });
  useKeepNamed(refs, location, current);
  useOrdering(latest, fromApp, location.key, current !== null);
  usePopGuard(latest, refs, setAsking, location.key);
  useArmGuard(latest, refs, location.key);
  return {
    kind: shown?.kind ?? null,
    plantId: shown?.plantId ?? null,
    fromArchive: originIsArchive(shownSearch),
    ...useFormInput(latest, refs, setNotice),
    ...useCloseActions(latest, refs, setAsking, setNotice),
    asking,
    notice,
  };
}
