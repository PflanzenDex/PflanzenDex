import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { OLD_PARTS, LIST_PARTS } from "@/shared/patterns/responsive/entry-list/paging/address";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { layerTakenOver } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import { RESUME_PLACE } from "../scroll-memory/tab-places";
import {
  isRedirect,
  isWalkStep,
  keepsFocus,
  saidAlready,
  silentTitle,
  takeQuiet,
} from "./quiet-steps";
import { useInputKind } from "./use-input-kind";
import { claimedTitle, focusIt, mainHeading, mainRegion, returnsTo } from "./view-start";
import type { createFocusMover } from "./focus-moves";

type Mover = ReturnType<typeof createFocusMover>;

/**
 * The mover in `held`, loaded when there is none. A chunk that does not load (offline, or a new release has taken the
 * file away) gives `null` and empties `held`, so the next view change asks again (issue 2352). No text says so: the view
 * is there, and `moveWhenLoaded` still orients the keeper.
 */
const loadMover = (held: { current: Promise<Mover | null> | null }) =>
  (held.current ??= import("./focus-moves")
    .then((m) => m.createFocusMover())
    .catch(() => (held.current = null)));

/**
 * The address without the parts that are no view: a layer (`?sheet=`), the first entry of a list (every part of
 * `LIST_PARTS`, such as `?from=`, `?lfrom=`, `?vfrom=`), the tab or part of a layer (`ltab`, `tab`, `teil`) and the list of the
 * course of a plant (`course`, US-WAC-07) (US-QS-15, issue 1315). The old page numbers of the lists (`?page=`, `?lpage=`, `?verlauf=` …) go too: converting one to its first
 * entry (issue 1492) is then no view change, and neither is a turned page (issue 1550). The sub-page of a plant (`?page=notes`,
 * `?page=signs`) is a page of its own, pushed above the plant (SG-NAV-04): it keeps its value, so opening it moves the focus to its
 * heading and Back returns the focus to the row that opened it (WCAG 2.4.3, issue 1889).
 */
function viewSearch(search: string): string {
  const params = new URLSearchParams(search);
  const sub = params.get(PLANT_SUBPAGE_PARAM);
  params.delete("sheet");
  for (const part of [...LIST_PARTS, ...OLD_PARTS.values()]) params.delete(part);
  params.delete("ltab");
  params.delete("tab");
  params.delete("teil");
  params.delete("course");
  // A page number is a number; the name of a sub-page is not (the old `?page=2` stays no view).
  if (sub !== null && Number.isNaN(Number(sub))) params.set(PLANT_SUBPAGE_PARAM, sub);
  return params.toString();
}

/**
 * A layer or a form opened on the same view moves no focus, but Back to this view must find the control it opened from
 * (DS-68): the id of the view it was opened on, else `null`.
 */
function layerOpener(nav: {
  left: string | null;
  key: string;
  type: string;
  keepFocus: boolean;
  sameView: boolean;
}): string | null {
  const { left, key, type, keepFocus, sameView } = nav;
  return sameView && left !== null && left !== key && !keepFocus && type !== "POP" ? left : null;
}

/**
 * Whether an arrival from `left` moves no focus and says no title: the same entry, a `keepFocus` step, the same view, or
 * a step the app takes over its own history (a settle, issue 2165). Every change of entry takes the entry off the quiet
 * list, even one that is quiet for another reason, so a listed entry cannot silence a later change from it. The effect
 * runs again without a change of entry; then nothing is taken.
 */
function staysPut(nav: {
  left: string;
  key: string;
  keepFocus: boolean;
  sameView: boolean;
}): boolean {
  const { left, key, keepFocus, sameView } = nav;
  if (left === key) return true;
  const quiet = takeQuiet(left);
  return quiet || keepFocus || sameView;
}

/**
 * Moves the focus once the mover has loaded (a chunk of its own, DS-08). A key or tap before that is the person taking
 * over, too (issue 1362). Without the mover the focus still goes to the start of the new view and the title is said
 * (issue 2352). Returns the cleanup of the effect.
 */
function moveWhenLoaded(move: {
  mover: Promise<Mover | null>;
  left: string;
  key: string;
  type: string;
  announce: () => void;
  /** The change opened the sheet of a form over the view that is left. */
  sheet: boolean;
}): () => void {
  const { mover, left, key, type, announce, sheet } = move;
  let stop = () => {};
  let cancelled = false;
  const takeOver = () => void (cancelled = true);
  const watch = (change: "addEventListener" | "removeEventListener") => {
    for (const input of ["keydown", "pointerdown"]) document[change](input, takeOver, true);
  };
  watch("addEventListener");
  void mover.then((m) => {
    watch("removeEventListener");
    if (cancelled) return;
    if (m) {
      stop = m.move(left, key, type, announce);
      // A form's sheet has the focus by now: what opened it had the focus before, as with a layer (issue 1696).
      if (sheet) m.remember(left);
      return;
    }
    const target = mainHeading() ?? mainRegion();
    if (target) focusIt(target);
    announce();
  });
  return () => {
    cancelled = true;
    watch("removeEventListener");
    stop();
  };
}

/**
 * Orientation on a view change (US-QS-09, WCAG 2.4.2, 2.4.3): sets the page title (`titleOf` returns it whole), and once the new view has
 * loaded moves the focus to its main heading and announces the title politely (through the shared announcer, US-QS-10). Going back restores the focus to the
 * control that opened the view. It never moves the focus on the first load, so Tab still reaches the skip link first
 * (US-QS-08), also when the app redirects to its first view (issue 1423). A push whose result is already said (`RESULT_SAID`) moves the focus and announces nothing. A navigation with the state `keepFocus`, and one that only opens or closes a layer or turns the page of a list, only sets the title: the layer and the pager own their focus (US-QS-15). A step that the app takes over its own history (`quietFrom`, issue 2165) is no view change either. Render it inside the main region; it renders nothing itself.
 */
export function RouteFocus({ titleOf }: { titleOf: (pathname: string) => string }) {
  const { pathname, search, key, state } = useLocation();
  // A switch inside a view (a mode of a destination) keeps the focus on its control and announces itself (US-QS-14).
  const keepFocus = (state as { keepFocus?: boolean } | null)?.keepFocus === true;
  const type = useNavigationType();
  const said = saidAlready(state, type);
  const walking = isWalkStep(state, type);
  // The address names a form, which has taken the plant's page or layer over (`layerTakenOver`).
  const inForm = layerTakenOver(search);
  // A tab chosen again returns to its scroll position: the focus stays on the tab, which is on screen, and the title is said.
  // Only that arrival counts, as in ScrollMemory: a later step on the page may carry the state of the tab switch along.
  const resumed =
    type !== "POP" && (state as Record<string, unknown> | null)?.[RESUME_PLACE] === true;
  const title = titleOf(pathname);
  const announcer = useAnnounce();
  const previous = useRef<string | null>(null);
  const view = useRef<string | null>(null);
  const here = pathname + viewSearch(search);
  const mover = useRef<Promise<Mover | null> | null>(null);
  // Whether the person has pushed or popped a view on this page yet, and the path of the last view (issue 1423).
  const navigated = useRef(false);
  const viewPath = useRef<string | null>(null);
  const formBefore = useRef(false);

  useEffect(() => {
    void loadMover(mover);
    return () => {
      void mover.current?.then((m) => m?.dispose());
      mover.current = null;
    };
  }, []);

  useInputKind();

  useEffect(() => {
    // Every entry, so the mover can tell a Back from a Forward.
    void mover.current?.then((m) => m?.see(key, type));
    // The replace inside a walk back over a guard entry is no arrival: the step back after it is (issue 1696).
    if (walking) return;
    // A route that shows a page of its own (the not-found view) has claimed its title: that one counts for the address now.
    const shownTitle = claimedTitle() ?? title;
    document.title = shownTitle;
    const left = previous.current;
    const sameView = view.current === here;
    const moved = pathname !== viewPath.current;
    const arrival = isRedirect({ left, type, moved: moved && !said, navigated: navigated.current });
    if (left !== null && left !== key && type !== "REPLACE") navigated.current = true;
    previous.current = key;
    view.current = here;
    viewPath.current = pathname;
    const kept = keepsFocus(keepFocus, type, returnsTo(formBefore.current, left));
    const sheet = inForm && !formBefore.current;
    formBefore.current = inForm;
    const opener = layerOpener({ left, key, type, keepFocus, sameView });
    if (opener !== null) void loadMover(mover).then((m) => m?.remember(opener));
    const silent = silentTitle(left, key, said);
    const announce = () => {
      if (!silent) announcer?.announce(shownTitle);
    };
    if (left === null || staysPut({ left, key, keepFocus: kept, sameView })) return;
    if (arrival || (resumed && moved)) return announce();
    return moveWhenLoaded({ mover: loadMover(mover), left, key, type, announce, sheet });
  }, [key, type, title, announcer, keepFocus, here, pathname, said, resumed, walking, inForm]);

  return null;
}
