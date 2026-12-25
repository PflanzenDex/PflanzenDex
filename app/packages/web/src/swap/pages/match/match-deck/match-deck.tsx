import type { EmptyReason, MatchCard as Card, MatchEntry } from "@pflanzendex/core";
import type { ReactNode, Ref } from "react";
import { OverCard } from "@/shared/patterns/elements/swipe-card/over-card/over-card";
import {
  RefusalCard,
  useRefusal,
} from "@/shared/patterns/elements/swipe-card/refusal-card/refusal-card";
import { SwipeCard } from "@/shared/patterns/elements/swipe-card/swipe-card";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../../swap.de.json";
import { MatchCard } from "../match-card/match-card";
import { AnswerLists } from "./answer-lists/answer-lists";
import { hasAnswerUndo, type DeckState } from "./deck-state";
import { noticeText } from "./notice-text";
import { Empty, UndoButton, type Answer } from "./match-actions/match-actions";
import { End } from "./deck-end/deck-end";
import { BelowCard } from "./below-card/below-card";
import { DeckHelp } from "./deck-help/deck-help";
import { ResultLine } from "./result-line/result-line";
import type { OnAnswer, OnUndo, OnYes } from "./answer-writes";
import { useDeck } from "./use-deck";

const t = texts(table);

/** The stamps show the texts of the buttons (US-TAU-02). */
const STAMPS: Record<SwipeDirection, string> = {
  left: t("stamp.no"),
  right: t("stamp.yes"),
  up: t("stamp.later"),
  down: t("stamp.later"),
};

/** What the current card of the deck needs from the deck. */
interface CurrentProps {
  s: DeckState;
  c: Card;
  busy: boolean;
  answer: (a: Answer) => void;
  /** The card's drag ended past the threshold (US-TAU-02). */
  swipe: (d: SwipeDirection) => void;
  /** The card has left the screen: the answer is written (US-TAU-02). */
  finish: (d: SwipeDirection) => void;
  /** The direction the card flies to while its answer is written. */
  exit: SwipeDirection | null;
  /** The calm gesture note above the stack while it is due (US-TAU-02, US-ONB-07). */
  note: ReactNode;
  /** The line "Angefragt · Rückgängig" is open (US-TAU-02). */
  yesOpen: boolean;
  undo: () => void;
  /** The ref of the badge "Angefragt" of the line, which takes the focus after a new request (SG-BASE-01). */
  badge: Ref<HTMLSpanElement>;
  lists: ReactNode;
  /** A refused answer or undo as a card on the stack (P-10, US-TAU-06). */
  refusal: ReturnType<typeof useRefusal>;
}

function Current(props: CurrentProps) {
  const { s, c } = props;
  return (
    <Stack dense fill>
      {props.note}
      {/* The row is as high as the 44 px target of the info button (SG-TOUCH-01), with no negative margin: the whole target and its
          4 px focus ring stand inside the frame, 4 px clear of the counter text (gap-2) and 4 px clear of the card (the column's
          gap-2). The 24 px of the taller row come from the card and the list region below it; the column gap, 4 px less than
          before at its three gaps, gives 12 of them back (US-QS-15, issue 2611). */}
      <ControlRow nowrap justify="center">
        <p aria-live="polite" className="m-0 text-center text-sm text-muted-foreground">
          {t("deck.counter", { pos: s.pos + 1, total: s.round.length })}
        </p>
        <DeckHelp />
      </ControlRow>
      {/* A notice with no way back ("Schon angefragt: …") stands above the card; the one of "Ablehnen" or "Später" lies over it. */}
      {s.notice !== null && !hasAnswerUndo(s) && (
        <p role="status" className="m-0 text-center text-sm">
          {noticeText(s)}
        </p>
      )}
      {/* The last answer lies over the top of the card and takes no room, so nothing moves (US-TAU-02, SG-FEED-05). */}
      <OverCard
        className="mx-auto max-w-md flex-none"
        line={
          hasAnswerUndo(s) ? (
            <UndoButton over notice={noticeText(s)} onClick={props.undo} />
          ) : (
            <ResultLine over open={props.yesOpen} onUndo={props.undo} badge={props.badge} />
          )
        }
      >
        <RefusalCard state={props.refusal}>
          <SwipeCard
            key={c.offerId}
            exit={props.exit}
            stamps={STAMPS}
            stacked={s.pos + 1 < s.round.length}
            disabled={props.busy}
            onSwipe={props.swipe}
            onExited={props.finish}
            // The card keeps the height of its content at every size (issue 2777): a card that takes the free height squeezes
            // its chips under the frame, and the page scrolls as one view (US-QS-32), as the card of the suggestion deck does.
            className="flex-none"
          >
            <MatchCard card={c} />
          </SwipeCard>
        </RefusalCard>
      </OverCard>
      <BelowCard
        c={c}
        busy={props.busy}
        answer={props.answer}
        lists={props.lists}
        refusal={props.refusal}
      />
    </Stack>
  );
}

/** A refused write lies on the card as its own card until the keeper passes it (US-TAU-06). */
function useDeckRefusal({ s, dispatch }: ReturnType<typeof useDeck>) {
  return useRefusal(s.error === null ? null : { id: s.refusals, text: s.error }, () =>
    dispatch({ type: "dismiss" }),
  );
}

/**
 * The match deck, one card at a time (US-TAU-01). "Anfragen" asks for the offer (US-TAU-03); "Ablehnen" and "Später" are stored
 * privately (US-TAU-02); every answer stays findable in the lists below the card, an ended offer is marked, and only the
 * keeper removes an entry (US-TAU-06).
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
  /** Takes a request back while the line "Angefragt · Rückgängig" is open (US-TAU-02). */
  onUndoYes: OnUndo;
}) {
  const deck = useDeck(props);
  const { s, dispatch, busy, current } = deck;
  const refusal = useDeckRefusal(deck);
  const lists = (
    <AnswerLists
      entries={s.entries}
      // The end card carries the action for the cards for later itself while nothing is requested (issue 2769 item 7).
      laterAction={current !== undefined || s.requested > 0}
      busy={busy}
      onShowLater={() => dispatch({ type: "again" })}
      onReconsider={(offerId) => deck.takeBack(offerId, { type: "reconsider", offerId })}
      onRemove={(offerId) => deck.takeBack(offerId, { type: "remove", offerId })}
    />
  );
  if (props.cards.length === 0 && props.entries.length === 0)
    return <Empty reason={props.empty ?? null} />;
  if (!current)
    return (
      <End
        calm={props.calm ?? false}
        s={s}
        undo={deck.undo}
        yesOpen={deck.yesOpen}
        badge={deck.badge}
        lists={lists}
        dispatch={dispatch}
        heading={deck.heading}
      />
    );
  return (
    <Current
      s={s}
      c={current}
      busy={busy}
      answer={deck.answer}
      swipe={deck.swipe}
      finish={deck.finish}
      exit={deck.exit}
      note={props.note ?? null}
      yesOpen={deck.yesOpen}
      badge={deck.badge}
      undo={deck.undo}
      lists={lists}
      refusal={refusal}
    />
  );
}
