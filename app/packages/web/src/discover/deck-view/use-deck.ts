import { useEffect, useRef, useState } from "react";
import { MATCH_ANSWER_LATER } from "@pflanzendex/core";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnline } from "@/shared/platform/browser/network";
import { offlineReason } from "@/shared/ui/button.network-gate";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../discover.de.json";
import { SIDE_OF, type StackState, type Verdict } from "../stack/stack-types";
import type { StackStore } from "../stack/stack-store";
import { useResultLine, type Shown } from "./decision-line/use-result-line";
import { useStackFocus } from "./deck-stack/use-stack-focus";
import { frontOf, type Flight, type Front } from "./deck-stack/front";

const t = texts(table);

/** What a screen reader hears after "Rückgängig" (US-QS-10, US-ENT-10). */
const UNDONE = t("deck.result.undone");

/** A flight decides: a vertical drag is Later in either direction. */
const DECISION: Record<SwipeDirection, Verdict> = {
  left: "no",
  right: "yes",
  up: "later",
  down: "later",
};

/** The result line as far as the stack still holds it: a refused write or "Rückgängig" ends it (US-ENT-04, P-10). */
function lineOf(shown: Shown | null, state: StackState): Shown | null {
  if (shown === null || state.voided.has(shown.n) || shown.n === state.undoneSeq) return null;
  return { ...shown, undoable: shown.undoable && state.taken?.seq === shown.n };
}

/** The side a card that has just come back comes in from; a view that opens does not replay it. */
function useReturned(state: StackState, front: Front | null): SwipeDirection | null {
  const [atMount] = useState(state.returned);
  const { returned } = state;
  if (returned === null || returned === atMount) return null;
  return returned.species === front?.key ? returned.side : null;
}

/** Says once that "Rückgängig" put the card back. */
function useUndoneSaid(undoneSeq: number | null, announce: ((text: string) => void) | undefined) {
  const said = useRef(undoneSeq);
  useEffect(() => {
    if (said.current === undoneSeq) return;
    said.current = undoneSeq;
    if (undoneSeq !== null) announce?.(UNDONE);
  }, [undoneSeq, announce]);
}

/** Runs `run` with the network, else says why nothing happens (US-QS-30). */
function useOnlineOnly(announce: ((text: string) => void) | undefined) {
  const online = useOnline();
  return (run: () => void) => (online ? run() : announce?.(offlineReason));
}

/**
 * What the keeper does with the stack (US-ENT-12): a button, a key or a swipe lets the top card fly; at the end of the flight
 * it is decided and the next one is in front at once, the write follows. A second act during a flight is ignored. A decision
 * and "Rückgängig" write, so they need the network; the summary card does not.
 */
export function useDeck(store: StackStore, state: StackState) {
  const [flight, setFlight] = useState<Flight | null>(null);
  const front = frontOf(state, flight);
  const announce = useAnnounce()?.announce;
  const onlineOnly = useOnlineOnly(announce);
  const line = useResultLine();
  // The empty state shows only once no write is on its way (`statusOf`): named before, its heading would not take the focus.
  const emptyShown = state.empty !== null && state.pending.length === 0;
  const focus = useStackFocus(front?.key ?? (emptyShown ? "#empty" : null));
  useUndoneSaid(state.undoneSeq, announce);
  const fly = (side: SwipeDirection) => {
    if (front === null || front.flying !== null) return;
    const start = () => setFlight({ key: front.key, side });
    if (front.card === undefined) start();
    else onlineOnly(start);
  };
  const exited = (side: SwipeDirection) => {
    setFlight(null);
    focus.follow();
    if (front === null) return;
    if (front.card === undefined) return store.pass();
    const entry = store.decide(front.card.species, DECISION[side]);
    if (entry)
      line.show(entry.card, entry.verdict, entry.verdict !== MATCH_ANSWER_LATER, entry.seq);
  };
  const takeBack = () =>
    onlineOnly(() => {
      focus.follow();
      store.takeBack();
    });
  const result = lineOf(line.result, state);
  return {
    front,
    result,
    enterFrom: useReturned(state, front),
    title: focus.title,
    fly,
    /** A button flies the card the way its swipe would, so both give the same result (US-ENT-01). */
    decide: (verdict: Verdict) => fly(SIDE_OF[verdict]),
    pass: () => fly("up"),
    exited,
    takeBack,
  };
}
