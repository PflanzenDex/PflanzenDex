import type { MatchCard as Card } from "@pflanzendex/core";
import type { ReactNode } from "react";
import {
  RefusalCard,
  RefusalRow,
  type useRefusal,
} from "@/shared/patterns/elements/swipe-card/refusal-card/refusal-card";
import { SwipeCard } from "@/shared/patterns/elements/swipe-card/swipe-card";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { useFitScreen } from "@/shared/patterns/elements/swipe-card/use-fit-screen";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../../../swap.de.json";
import { MatchCard } from "../../match-card/match-card";
import { AnswersLink, DeckHelp } from "../deck-help/deck-help";
import type { DeckState } from "../deck-state";
import { Actions, type Answer } from "../match-actions/match-actions";
import { noticeText } from "../notice-text";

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
  /** A refused answer or undo as a card on the stack (P-10, US-TAU-06). */
  refusal: ReturnType<typeof useRefusal>;
}

/**
 * The card in front with the counter row above it and the decision buttons under it. Nothing lies over the card, and on a
 * phone the page does not scroll (issue 3316): `useFitScreen` makes the picture smaller first, then cuts long names with "…".
 */
export function CurrentCard(props: CurrentProps) {
  const { s, c } = props;
  const fit = useFitScreen<HTMLDivElement>();
  return (
    <div ref={fit} className="group/fit contents">
      <Stack dense fill>
        {props.note}
        {/* The row is as high as the 44 px targets of its two links (SG-TOUCH-01), with no negative margin: each whole target and
            its 4 px focus ring stand inside the frame (issue 2611). */}
        <ControlRow nowrap justify="center">
          <AnswersLink />
          <p aria-live="polite" className="m-0 text-center text-sm text-muted-foreground">
            {t("deck.counter", { pos: s.pos + 1, total: s.round.length })}
          </p>
          <DeckHelp />
        </ControlRow>
        {/* A card that went without a request says why above the next card ("Schon angefragt: …"); a screen reader hears it once
            through the shared live region. */}
        {s.notice !== null && <p className="m-0 text-center text-sm">{noticeText(s)}</p>}
        <div className="mx-auto flex w-full min-w-0 max-w-md flex-none flex-col">
          <RefusalCard state={props.refusal}>
            <SwipeCard
              key={c.offerId}
              exit={props.exit}
              stamps={STAMPS}
              stacked={s.pos + 1 < s.round.length}
              disabled={props.busy}
              onSwipe={props.swipe}
              onExited={props.finish}
              // The card keeps the height of its content: what does not fit a phone is taken from the picture and the names.
              className="flex-none"
            >
              <MatchCard card={c} />
            </SwipeCard>
          </RefusalCard>
        </div>
        {props.refusal.refusal !== null ? (
          // "Weiter" alone while the refusal lies on the card, so nothing decides the covered card.
          <RefusalRow state={props.refusal} />
        ) : (
          <Actions card={c} busy={props.busy} onAnswer={props.answer} />
        )}
      </Stack>
    </div>
  );
}
