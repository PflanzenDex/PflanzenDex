import type { EmptyReason, MatchCard as Card, MatchEntry } from "@pflanzendex/core";
import type { ReactNode } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { SwipeCard } from "@/shared/patterns/elements/swipe-card/swipe-card";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { useLargeText } from "@/shared/patterns/display/card/card-picture/use-large-text";
import table from "../../../swap.de.json";
import { MatchCard } from "../match-card/match-card";
import { AnswerLists } from "./answer-lists/answer-lists";
import type { DeckAction, DeckState } from "./deck-state";
import { Confirm, Empty, UndoButton, type Answer } from "./match-actions/match-actions";
import { End } from "./deck-end/deck-end";
import { BelowCard } from "./below-card/below-card";
import { DeckHelp } from "./deck-help/deck-help";
import { useDeck, type OnAnswer, type OnUndo, type OnYes } from "./use-deck";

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
  ask: (counter: string | null) => void;
  undo: () => void;
  lists: ReactNode;
  dispatch: (a: DeckAction) => void;
  /** Large text (US-QS-32): the row of decision buttons does not stick, because it would cover the card. */
  large: boolean;
}

function Current(props: CurrentProps) {
  const { s, c, dispatch, large } = props;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {props.note}
      {/* The row is as high as the 44 px target of the info button (SG-TOUCH-01), with no negative margin: the whole target and its
          4 px focus ring stand inside the frame, 4 px clear of the counter text (gap-2) and 4 px clear of the card (the column's
          gap-2). The 24 px of the taller row come from the card and the list region below it; the column gap, 4 px less than
          before at its three gaps, gives 12 of them back (US-QS-15, d-170, issue 2611). */}
      <div className="flex items-center justify-center gap-2">
        <p aria-live="polite" className="m-0 text-center text-sm text-muted-foreground">
          {`Karte ${s.pos + 1} von ${s.round.length}`}
        </p>
        <DeckHelp friend={c.ownerName} />
      </div>
      {s.notice !== null && (
        <p role="status" className="m-0 text-center text-sm">
          {s.notice}
        </p>
      )}
      <SwipeCard
        key={c.offerId}
        exit={props.exit}
        stamps={STAMPS}
        stacked={s.pos + 1 < s.round.length}
        disabled={props.busy}
        onSwipe={props.swipe}
        onExited={props.finish}
        className={cn(
          "mx-auto flex w-full min-w-0 max-w-md",
          // At large text the card keeps the height of its content (its own, not the free height of the frame): a card that
          // shrinks collapses to its stack reserve, and the buttons below it would lie over the card (issue 2637).
          large ? "flex-none" : "min-h-[18.25rem] flex-1 basis-0",
        )}
      >
        <MatchCard card={c} fill={!large} />
      </SwipeCard>
      {s.confirming && (
        <Confirm
          c={c}
          busy={props.busy}
          onYes={props.ask}
          onCancel={() => dispatch({ type: "confirm", on: false })}
        />
      )}
      {s.error !== null && <Banner variant="error">{s.error}</Banner>}
      {s.last !== null && <UndoButton onClick={props.undo} />}
      <BelowCard c={c} busy={props.busy} answer={props.answer} large={large} lists={props.lists} />
    </div>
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
  onUndo: OnUndo;
}) {
  const { s, dispatch, busy, current, heading, answer, swipe, finish, exit, ask, undo, takeBack } =
    useDeck(props);
  // Follows a text size set after mount (issue 2617, US-QS-32).
  const large = useLargeText();
  const lists = (
    <AnswerLists
      entries={s.entries}
      busy={busy}
      onShowLater={() => dispatch({ type: "again" })}
      onReconsider={(offerId) => takeBack(offerId, { type: "reconsider", offerId })}
      onRemove={(offerId) => takeBack(offerId, { type: "remove", offerId })}
    />
  );
  if (props.cards.length === 0 && props.entries.length === 0)
    return <Empty reason={props.empty ?? null} />;
  if (!current)
    return (
      <End
        calm={props.calm ?? false}
        s={s}
        undo={undo}
        lists={lists}
        dispatch={dispatch}
        heading={heading}
      />
    );
  return (
    <Current
      s={s}
      c={current}
      busy={busy}
      answer={answer}
      swipe={swipe}
      finish={finish}
      exit={exit}
      note={props.note ?? null}
      ask={ask}
      undo={undo}
      lists={lists}
      dispatch={dispatch}
      large={large}
    />
  );
}
