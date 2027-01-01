import * as React from "react";
import { useLocation, useNavigate } from "react-router";
import { PARAM as SHEET_PARAM } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import type { UnsavedGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { preloadUnsavedQuestion } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-question/unsaved-question";
import { useQuestion } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-question/use-question";
import { useSay } from "@/shared/platform/announcer/use-say";
import { quietFrom } from "@/shared/platform/routing/route-focus/quiet-steps";
import { focusOnBack } from "@/shared/platform/routing/route-focus/view-start";
import { walkOrderOf, walkRowId } from "./walk-order";
import type { WalkWay } from "./walk-step/walk-step";

export type WalkOptions = {
  /** The id the page shows. */
  id: string;
  /** The path of the page of a neighbour. */
  address: (id: string) => string;
  /** No neighbours here, such as on a sub-page of the page. */
  off?: boolean;
  /**
   * The steps stand back for a moment, such as while "Rückgängig" has their room in the bar: no controls and, as a swipe needs
   * a visible control (SG-TOUCH-03), no swipe. The page stays a walked one (`listed`).
   */
  held?: boolean;
  /** The query parameters a neighbour keeps, such as the chosen tab; every other part of the address is dropped. */
  keep?: readonly string[];
};

/**
 * The order of the list that opened the page (`walkState`). A sheet or a form above the page has a history entry of its
 * own, without the order: the page below keeps it.
 */
function useWalkOrder(): readonly string[] {
  const location = useLocation();
  const stated = walkOrderOf(location.state);
  const [kept, setKept] = React.useState({ at: location, order: stated });
  if (stated.length > 0 && kept.at.key !== location.key) setKept({ at: location, order: stated });
  if (stated.length > 0) return stated;
  const above = new URLSearchParams(location.search).has(SHEET_PARAM);
  return above && kept.at.pathname === location.pathname ? kept.order : stated;
}

/** The address parts of the page that stay for the neighbour. */
function keptSearch(search: string, keep: readonly string[]): string {
  const from = new URLSearchParams(search);
  const kept = keep.flatMap((name) => {
    const value = from.get(name);
    return value === null ? [] : [[name, value]];
  });
  const query = new URLSearchParams(kept).toString();
  return query ? `?${query}` : "";
}

/** A neighbour starts at its top: a page in a pane scrolls in its own box, a page of its own with the window. */
function toTop(box: Element | null): void {
  const pane = box?.closest<HTMLElement>("[data-pane-body]");
  if (pane) pane.scrollTop = 0;
  else window.scrollTo({ top: 0, behavior: "instant" });
}

/**
 * The control that stepped keeps the focus also when the page is built anew around it. The wish ends with the keeper's
 * next own move.
 */
function useStepWish() {
  const [wish, setWish] = React.useState<WalkWay | null>(null);
  React.useEffect(() => {
    if (wish === null) return;
    const drop = () => setWish(null);
    window.addEventListener("pointerdown", drop, true);
    window.addEventListener("keydown", drop, true);
    return () => {
      window.removeEventListener("pointerdown", drop, true);
      window.removeEventListener("keydown", drop, true);
    };
  }, [wish]);
  return [wish, setWish] as const;
}

/** The unsaved input of the page (SG-FORM-06): its inline forms report it, and a step asks before it discards it. */
function useStepGuard() {
  const dirty = React.useRef(false);
  const question = useQuestion(dirty);
  const guard = React.useMemo<UnsavedGuard>(
    () => ({
      setDirty: (value) => {
        dirty.current = value;
        if (value) preloadUnsavedQuestion();
      },
      // A cancel of a form of the page runs at once, as on every page without a layer.
      leave: (action) => action(),
      setStepBack: () => undefined,
    }),
    [],
  );
  const beforeLeaving = (step: () => void) => (dirty.current ? question.ask(step) : step());
  return { guard, beforeLeaving, ...question };
}

/** Says what shows once the neighbour a step went to knows its name. */
function useSayArrival(id: string) {
  const say = useSay();
  const awaited = React.useRef<string | null>(null);
  const shown = React.useCallback(
    (name: string) => {
      if (awaited.current !== id) return;
      awaited.current = null;
      say(name);
    },
    [id, say],
  );
  return { awaited, shown };
}

/**
 * The walk through the neighbours of a page (US-QS-34, "neighbours"): the ones before and after it in the order of the list
 * that opened it, which does not change while walking. A step **replaces** the entry and keeps its state, so one Back
 * returns to the list, which then gives the row of the last shown page the focus (`walkRowId`). Without an order there are
 * no neighbours. Use it with `WalkArea` (swipe and question) and `WalkStep` (the controls of the bar).
 */
export function useWalk({ id, address, off = false, held = false, keep = [] }: WalkOptions) {
  const location = useLocation();
  const navigate = useNavigate();
  const order = useWalkOrder();
  const at = off ? -1 : order.indexOf(id);
  const previous = at > 0 ? order[at - 1] : undefined;
  const next = at >= 0 ? order[at + 1] : undefined;
  const box = React.useRef<HTMLDivElement>(null);
  const [wish, setWish] = useStepWish();
  const { guard, beforeLeaving, asking, keep: stay, discard } = useStepGuard();
  const { awaited, shown } = useSayArrival(id);
  const opened = !off && walkOrderOf(location.state).length > 0;
  React.useEffect(() => {
    if (opened) focusOnBack(location.key, walkRowId(id));
  }, [opened, location.key, id]);

  /** `fromControl`: a control of the bar stepped and keeps the focus. */
  const step = (way: WalkWay, fromControl: boolean) => {
    const to = way === "previous" ? previous : next;
    if (to === undefined) return;
    beforeLeaving(() => {
      awaited.current = to;
      setWish(fromControl ? way : null);
      toTop(box.current);
      quietFrom(location.key);
      void navigate(
        { pathname: address(to), search: keptSearch(location.search, keep) },
        { replace: true, state: location.state },
      );
    });
  };

  return {
    listed: at >= 0,
    held,
    previous,
    next,
    step,
    wish,
    shown,
    box,
    guard,
    asking,
    stay,
    discard,
  };
}

export type Walk = ReturnType<typeof useWalk>;
