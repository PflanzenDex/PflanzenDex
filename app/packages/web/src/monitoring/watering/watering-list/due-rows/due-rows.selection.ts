import { useEffect, useRef, useState, type RefObject } from "react";
import { useLocation, useNavigate } from "react-router";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import { withExtraEntries } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import type { WateringDueRow } from "../../../api/reminders-api";
import type { WaterEntry } from "../use-due-write";

/** The key of the history state that marks the selection mode of the layer "Gießen" (US-QS-18, SG-NAV-05). */
const SELECTING = "wateringSelect";

const stateOf = (state: unknown): Record<string, unknown> =>
  (state as Record<string, unknown> | null) ?? {};

/**
 * Whether an entry lies below the one the page stands on. react-router keeps the position of the entry in the history state
 * (`idx`); a page that a session restore or a fresh tab opened on the entry of the mode stands at 0, and a step back would
 * leave the layer or the app. Without that number (a memory router) the entry below is there.
 */
function hasEntryBelow(): boolean {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx !== "number" || idx > 0;
}

/**
 * The selection mode of the layer "Gießen" (US-QS-18, issue 2434). The mode is one history entry above the layer's own, so
 * Back leaves the mode and not the layer; "Fertig" and Escape take that entry off again (`navigate(-1)`), so one entry goes in
 * and one comes out. The state of the layer's entry stays in the new one (the layer's own flags), and `keepFocus` leaves the
 * focus where it is (`RouteFocus`). A reload keeps the entry, and with it the mode, but not the marks. When no entry lies
 * below it (`hasEntryBelow`), leaving replaces the entry with one without the flag instead of going back.
 *
 * The entry counts itself above the layer's own entry (`LAYER_EXTRA`, issue 2713): the close of the layer (button, swipe
 * down, outside tap) steps back over it and shuts the layer in one action, while Back and Escape leave the mode only. Leaving
 * in place takes the count off again.
 */
function useMode() {
  const location = useLocation();
  const navigate = useNavigate();
  const selecting = stateOf(location.state)[SELECTING] === true;
  const enter = () => {
    if (selecting) return;
    const { pathname, search, hash } = location;
    void navigate(
      { pathname, search, hash },
      { state: { ...withExtraEntries(location.state, 1), [SELECTING]: true, keepFocus: true } },
    );
  };
  const leave = () => {
    if (!selecting) return;
    if (hasEntryBelow()) {
      void navigate(-1);
      return;
    }
    const { pathname, search, hash } = location;
    void navigate(
      { pathname, search, hash },
      {
        replace: true,
        state: { ...withExtraEntries(location.state, -1), [SELECTING]: false, keepFocus: true },
      },
    );
  };
  return { selecting, enter, leave };
}

/** Escape leaves the mode and nothing else: the layer around it does not see the key (as a popup does, `usePopup`). */
function useEscape(selecting: boolean, leave: () => void, toggle: RefObject<HTMLElement | null>) {
  const latest = useRef(leave);
  useEffect(() => {
    latest.current = leave;
  });
  useEffect(() => {
    if (!selecting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      latest.current();
      toggle.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [selecting, toggle]);
}

/**
 * The marks of the selection mode: the mode itself, the plants marked in it and the keys that leave it. Leaving drops the
 * marks. A held plant is no longer a pick: its row shows the result until the window ends.
 */
export function useSelection(
  rows: readonly WateringDueRow[],
  held: ReadonlyMap<string, Held<WateringDueRow>>,
  toggle: RefObject<HTMLElement | null>,
) {
  const { selecting, enter, leave } = useMode();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!selecting) setChosen((c) => (c.size === 0 ? c : new Set()));
  }, [selecting]);
  useEscape(selecting, leave, toggle);
  const mark = (id: string) =>
    setChosen((c) => {
      const next = new Set(c);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const picked: WaterEntry[] = selecting
    ? rows
        .map((row, index) => ({ row, index }))
        .filter((e) => chosen.has(e.row.specimenId) && !held.has(e.row.specimenId))
    : [];
  return {
    selecting,
    picked,
    isMarked: (id: string) => chosen.has(id),
    mark,
    enter,
    leave,
    /** A long press: enters the mode and marks the pressed row. */
    enterWith: (id: string) => {
      enter();
      setChosen(new Set([id]));
    },
    /** After a bulk write: the mode ends and the marks go. */
    finish: () => {
      setChosen(new Set());
      leave();
    },
  };
}
