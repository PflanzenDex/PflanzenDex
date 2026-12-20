import type { MatchCard as Card } from "@pflanzendex/core";
import type { ReactNode } from "react";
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
  /** The error banner of a refused answer or undo: it stands in the decision row, above the line and the buttons (issue 3002). */
  notice?: ReactNode;
  /** The result line of a Yes: it stands in the decision row (US-TAU-02). */
  line?: ReactNode;
}) {
  const { c } = props;
  return (
    <>
      <Actions
        card={c}
        busy={props.busy}
        onAnswer={props.answer}
        notice={props.notice}
        line={props.line}
      />
      <section aria-label={t("deck.listsLabel")} className="flex min-w-0 flex-col">
        {props.lists}
      </section>
    </>
  );
}
