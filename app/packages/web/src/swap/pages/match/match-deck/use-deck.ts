import type { MatchCard as Card, MatchEntry } from "@pflanzendex/core";
import { useReducer, useState } from "react";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnlineOnly } from "@/shared/ui/button.online-only";
import { deckReducer, initialDeck, type DeckAction } from "./deck-state";
import {
  askFor,
  counterOf,
  saidOf,
  settled,
  storeAnswer,
  useRequestHold,
  type OnAnswer,
  type OnUndo,
  type OnYes,
} from "./answer-writes";
import type { Answer } from "./match-actions/match-actions";
import { useDeckFocus } from "./use-deck-focus";

/** A button answers the way its swipe would fly the card, so a button and a gesture show the same flight (US-TAU-02). */
const FLIGHT: Record<Answer, SwipeDirection> = { no: "left", yes: "right", later: "up" };
/** A flight decides: a vertical drag is Later in either direction (US-TAU-02). */
const ANSWER: Record<SwipeDirection, Answer> = {
  left: "no",
  right: "yes",
  up: "later",
  down: "later",
};

/** The actions that mean the keeper answered the card; "gone", a refusal and the take-backs are not answers (US-TAU-02). */
const ANSWERED: ReadonlySet<DeckAction["type"]> = new Set<DeckAction["type"]>([
  "yes",
  "no",
  "later",
]);

/** What the deck needs from the page: its cards and entries, and the writes (US-TAU-02, US-TAU-03). */
interface DeckProps {
  cards: readonly Card[];
  entries: readonly MatchEntry[];
  /** My open requests on matching offers, counted by the server (US-TAU-02); the session adds its own Yes answers. */
  requested?: number;
  /** A card was answered with Yes, No or Later (US-TAU-02): the calm gesture note counts as dismissed. */
  onDecided?: (() => void) | undefined;
  onYes: OnYes;
  onAnswer: OnAnswer;
  /** Takes a stored No or Later back (DELETE …/answer). */
  onUndo: OnUndo;
  /** Takes a request back while its undo window is open (DELETE …/yes, US-TAU-02). */
  onUndoYes: OnUndo;
  /** The page of the lists is shown in the place of the deck (US-TAU-06). */
  answersOpen?: boolean;
}

/**
 * The writes of the deck (US-TAU-02, US-TAU-03, US-TAU-06): the deck moves on only when the write succeeded, a refusal
 * stays visible (P-10). "Ablehnen" and "Später" are stored privately; `takeBack` removes a stored answer ("Wieder ansehen",
 * "Aus der Liste entfernen"), `undoYes` takes a request back inside its 8 s.
 */
export function useDeck(props: DeckProps) {
  const [s, dispatch] = useReducer(deckReducer, undefined, () =>
    initialDeck(props.cards, props.entries, props.requested),
  );
  const [busy, setBusy] = useState(false);
  /** The direction the card flies to while its answer is written; `null` while it rests in its place. */
  const [exit, setExit] = useState<SwipeDirection | null>(null);
  // The focus follows the deck to the heading of the card in front or of the end card (SG-BASE-01).
  const { heading, undoRef } = useDeckFocus(s, props.answersOpen ?? false);
  const request = useRequestHold();
  const current = s.round[s.pos];
  const announce = useAnnounce()?.announce;
  // An answer is written at once, so a swipe without a network decides nothing and says why (US-QS-30).
  const onlineOnly = useOnlineOnly(announce);
  const run = (write: () => Promise<DeckAction>, after?: (action: DeckAction) => void) => {
    setBusy(true);
    // The flight ends with the write: a refusal brings the card back with its error, a success moves on (P-10).
    void write().then((action) => {
      setBusy(false);
      dispatch(action);
      setExit(null);
      after?.(action);
      // No line lies over a card, so screen readers hear the result of an answer (SG-FEED-04, US-TAU-02).
      const said = saidOf(action);
      if (said !== null) announce?.(said);
      if (ANSWERED.has(action.type)) props.onDecided?.();
    });
  };
  /** A Yes writes the request at once; a card that fits both ways proposes the keeper's own offer with it (US-TAU-05). */
  const ask = (card: Card) =>
    run(() => askFor(card, props.onYes, counterOf(card)), request.after(card));
  const swipe = (d: SwipeDirection) => {
    if (current && !busy && exit === null) onlineOnly(() => setExit(d));
  };
  /** A button answers the card: it flies the way its swipe would (US-TAU-02). */
  const answer = (a: Answer) => swipe(FLIGHT[a]);
  /** The card has left the screen: the answer of its direction is written now. */
  const finish = (d: SwipeDirection) => {
    if (!current || busy) return;
    const a = ANSWER[d];
    if (a === "yes") ask(current);
    else run(() => storeAnswer(current, a, props.onAnswer));
  };
  const takeBack = (offerId: string, done: DeckAction) => {
    if (!busy) run(() => props.onUndo(offerId).then(settled(done)));
  };
  const yesCard = request.card;
  /** The button in the bar takes the request of the open window back; the card returns in front (US-TAU-02). */
  const undoYes = () => {
    if (yesCard && !busy && exit === null) run(request.takeBack(yesCard, props.onUndoYes));
  };
  return {
    s,
    dispatch,
    busy,
    current,
    heading,
    answer,
    swipe,
    finish,
    exit,
    takeBack,
    undoYes,
    /** The window of a Yes is open: the bar of the page carries its undo. */
    undoOpen: yesCard !== undefined,
    undoRef,
  };
}
