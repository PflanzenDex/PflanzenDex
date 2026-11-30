import type { ReactNode, Ref } from "react";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { texts } from "@/shared/lib/text-rules/texts";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../../../../swap.de.json";
import { countOf, laterCards, type DeckAction, type DeckState } from "../deck-state";
import { UndoButton } from "../match-actions/match-actions";

const t = texts(table);

/**
 * The end of the deck (US-TAU-02, US-TAU-06): what was requested, kept for later and declined, the way back to the cards for
 * later, and the answer lists below. Calm mode shows no counters (US-TAU-07, US-ACH-08).
 */
export function End(props: {
  calm: boolean;
  s: DeckState;
  undo: () => void;
  lists: ReactNode;
  dispatch: (a: DeckAction) => void;
  heading: Ref<HTMLHeadingElement>;
}) {
  const { s, dispatch } = props;
  const later = laterCards(s).length;
  return (
    <div className="grid gap-3">
      {s.notice !== null && (
        <p role="status" className="m-0 text-center text-sm">
          {s.notice}
        </p>
      )}
      <EmptyState
        title={
          // Calm mode: no counters (US-TAU-07, US-ACH-08).
          props.calm
            ? t("deck.end.calm")
            : t("deck.end.counts", {
                requested: s.requested,
                later,
                declined: countOf(s, "no"),
              })
        }
        description={later > 0 ? t("deck.end.laterLeft") : t("deck.end.nothingLeft")}
        titleRef={props.heading}
        action={
          later > 0
            ? { label: t("deck.end.again"), onClick: () => dispatch({ type: "again" }) }
            : { label: t("deck.end.requests"), href: `${EXCHANGE_PATH}?part=requests` }
        }
      />
      {s.last !== null && <UndoButton onClick={props.undo} />}
      {props.lists}
    </div>
  );
}
