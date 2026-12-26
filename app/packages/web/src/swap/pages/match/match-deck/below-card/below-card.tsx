import type { MatchCard as Card } from "@pflanzendex/core";
import type { ReactNode } from "react";
import {
  RefusalRow,
  type useRefusal,
} from "@/shared/patterns/elements/swipe-card/refusal-card/refusal-card";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../swap.de.json";
import { Actions, type Answer } from "../match-actions/match-actions";

const t = texts(table);

/**
 * What stands under the card of the match deck: the decision buttons and the answers below the deck, which scroll in a region
 * of their own so they never take the room of the card (US-QS-15, issue 2421). The region may shrink to 4 rem and grows to
 * 9 rem; in a window below 700 px of height it may shrink to 2.5 rem (the heading of the first list stays in view), so the gesture
 * note of the first deck (46 px and its gap) fits at 360 x 640 without the frame scrolling inside itself (issue 2720). The help of
 * requests is not here: it opens as a page from the info link in the row of the counter (`DeckHelp`, F-0279).
 */
export function BelowCard(props: {
  c: Card;
  busy: boolean;
  answer: (a: Answer) => void;
  lists: ReactNode;
  /** A refused answer or undo lies on the card: the row has "Weiter" alone, so nothing decides the covered card. */
  refusal: ReturnType<typeof useRefusal>;
}) {
  const { c } = props;
  return (
    <>
      {props.refusal.refusal !== null ? (
        <RefusalRow state={props.refusal} />
      ) : (
        <Actions card={c} busy={props.busy} onAnswer={props.answer} />
      )}
      <section aria-label={t("deck.listsLabel")} className="flex min-w-0 flex-col">
        {props.lists}
      </section>
    </>
  );
}
