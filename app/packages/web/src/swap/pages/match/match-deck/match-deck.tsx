import type { EmptyReason, MatchCard as Card, MatchEntry } from "@pflanzendex/core";
import { useEffect, useLayoutEffect, useMemo, useRef, type Dispatch, type ReactNode } from "react";
import { useRefusal } from "@/shared/patterns/elements/swipe-card/refusal-card/refusal-card";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  useReportActions,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { Banner, REFUSAL } from "@/shared/patterns/states/banner/banner";
import { AnswerLists } from "./answer-lists/answer-lists";
import type { DeckAction } from "./deck-state";
import { Empty, UndoYesButton } from "./match-actions/match-actions";
import { CurrentCard } from "./current-card/current-card";
import { End } from "./deck-end/deck-end";
import type { OnAnswer, OnUndo, OnYes } from "./answer-writes";
import { useDeck } from "./use-deck";

/** A refused write lies on the card as its own card until the keeper passes it (US-TAU-06). */
function useDeckRefusal({ s, dispatch }: ReturnType<typeof useDeck>) {
  return useRefusal(s.error === null ? null : { id: s.refusals, text: s.error }, () =>
    dispatch({ type: "dismiss" }),
  );
}

/** The undo of a Yes as the one action of the page's bar, while its window is open (US-TAU-02, SG-HEAD-05). */
function useUndoAction(deck: ReturnType<typeof useDeck>, report: ReportActions | undefined) {
  // The button is reported once; it always runs the handler of the latest render.
  const latest = useRef(deck.undoYes);
  useLayoutEffect(() => {
    latest.current = deck.undoYes;
  });
  const { undoOpen, undoRef } = deck;
  const actions = useMemo<PageActions | undefined>(
    () =>
      undoOpen
        ? [<UndoYesButton key="undo-yes" ref={undoRef} onClick={() => latest.current()} />]
        : undefined,
    [undoOpen, undoRef],
  );
  useReportActions(report, actions);
}

/** A refusal that was shown on the page of the lists does not follow the keeper back onto a card (US-TAU-06). */
function useDismissOnLeave(answersOpen: boolean, dispatch: Dispatch<DeckAction>) {
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !answersOpen) dispatch({ type: "dismiss" });
    wasOpen.current = answersOpen;
  }, [answersOpen, dispatch]);
}

/** The page of the lists "Später ansehen" and "Abgelehnt" (US-TAU-06), in the place of the deck, which stays as it is. */
function Answers(props: { deck: ReturnType<typeof useDeck>; onDeck: (() => void) | undefined }) {
  const { s, dispatch, busy, takeBack } = props.deck;
  return (
    <Stack>
      {s.error !== null && (
        <Banner key={s.refusals} {...REFUSAL} variant="error">
          {s.error}
        </Banner>
      )}
      <AnswerLists
        entries={s.entries}
        busy={busy}
        onShowLater={() => {
          dispatch({ type: "again" });
          props.onDeck?.();
        }}
        onReconsider={(offerId) => takeBack(offerId, { type: "reconsider", offerId })}
        onRemove={(offerId) => takeBack(offerId, { type: "remove", offerId })}
      />
    </Stack>
  );
}

/**
 * The match deck, one card at a time (US-TAU-01). "Anfragen" asks for the offer (US-TAU-03); "Ablehnen" and "Später" are stored
 * privately (US-TAU-02); every answer stays findable in the lists on their own page (`answersOpen`), an ended offer is marked,
 * and only the keeper removes an entry (US-TAU-06). Nothing lies over a card: the undo of a Yes is a button in the bar of the
 * page for the 8 s (`report`, issue 3316).
 */
export function MatchDeck(props: {
  cards: readonly Card[];
  entries: readonly MatchEntry[];
  /** Why there is no card, from the server (US-TAU-07). */
  empty?: EmptyReason | null;
  /** My open requests on matching offers, from the server, so the summary survives a reload (US-TAU-02). */
  requested?: number;
  /** Calm mode: no counters (US-TAU-07, US-ACH-08). */
  calm?: boolean;
  /** The calm gesture note above the card stack while it is due (US-TAU-02, US-ONB-07); `null` or absent: no note. */
  note?: ReactNode;
  /** A card was answered (Yes, No or Later; swipe or button): the note counts as dismissed (US-TAU-02). */
  onDecided?: () => void;
  onYes: OnYes;
  onAnswer: OnAnswer;
  /** Takes a stored No or Later back. */
  onUndo: OnUndo;
  /** Takes a request back while its undo window is open (DELETE …/yes, US-TAU-02). */
  onUndoYes: OnUndo;
  /** Shows the undo button in the bar of the page (US-TAU-02). */
  report?: ReportActions;
  /** The page of the lists is shown in the place of the deck (US-TAU-06). */
  answersOpen?: boolean;
  /** Leads from the page of the lists back to the deck. */
  onDeck?: () => void;
}) {
  const deck = useDeck(props);
  const { s, dispatch, busy, current } = deck;
  const refusal = useDeckRefusal(deck);
  useUndoAction(deck, props.report);
  useDismissOnLeave(props.answersOpen ?? false, dispatch);
  if (props.answersOpen) return <Answers deck={deck} onDeck={props.onDeck} />;
  if (props.cards.length === 0 && props.entries.length === 0)
    return <Empty reason={props.empty ?? null} />;
  if (!current)
    return <End calm={props.calm ?? false} s={s} dispatch={dispatch} heading={deck.heading} />;
  return (
    <CurrentCard
      s={s}
      c={current}
      busy={busy}
      answer={deck.answer}
      swipe={deck.swipe}
      finish={deck.finish}
      exit={deck.exit}
      note={props.note ?? null}
      refusal={refusal}
    />
  );
}
