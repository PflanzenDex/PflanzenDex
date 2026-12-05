import type { ReactNode, Ref } from "react";
import { Link } from "react-router";
import { Button } from "@/shared/ui/button";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../../../../swap.de.json";
import { DECLINED_TITLE } from "../answer-lists/answer-lists";
import { countOf, laterCards, type DeckAction, type DeckState } from "../deck-state";
import { UndoButton } from "../match-actions/match-actions";

const t = texts(table);

/** The counts above zero as one meta line, "1 angefragt · 2 abgelehnt"; zero counts are left out, so no line stands for an empty deck. */
function countsOf(requested: number, later: number, declined: number): string | null {
  const parts = [
    requested > 0 ? t("deck.end.requestedCount", { count: requested }) : null,
    later > 0 ? t("deck.end.laterCount", { count: later }) : null,
    declined > 0 ? t("deck.end.declinedCount", { count: declined }) : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The answer list "Abgelehnt" is below the card already: the action takes the keeper to it (scroll and focus on its heading, SC 2.4.3). */
function showDeclined() {
  const heading = document.getElementById(DECLINED_TITLE);
  heading?.scrollIntoView?.({ block: "start" });
  heading?.focus();
}

/**
 * The one filled action of the end card, chosen by the counts (F-0283, P-09): the requests when one is open, else the cards for
 * later, else the declined offers; with nothing at all the way on is the requests of the exchange.
 */
function EndAction(props: {
  requested: number;
  later: number;
  declined: number;
  dispatch: (a: DeckAction) => void;
}) {
  if (props.requested === 0 && props.later > 0)
    return (
      <Button onClick={() => props.dispatch({ type: "again" })}>{t("deck.end.actionLater")}</Button>
    );
  if (props.requested === 0 && props.declined > 0)
    return <Button onClick={showDeclined}>{t("deck.end.actionDeclined")}</Button>;
  return (
    <Button asChild>
      <Link to={`${EXCHANGE_PATH}?part=requests`}>{t("deck.end.actionRequests")}</Link>
    </Button>
  );
}

/**
 * The end of the deck (US-TAU-02, US-TAU-06, F-0283): "Für jetzt durch", one meta line with what was requested, kept for later and
 * declined (only the counts above zero), the one action that fits, the line that new offers come by themselves, and the answer
 * lists below. Calm mode shows no counts (US-TAU-07, US-ACH-08). The card has the look of the compact empty state, which has no
 * place for a meta line between the title and the description.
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
  const declined = countOf(s, "no");
  // Calm mode: no counters (US-TAU-07, US-ACH-08).
  const counts = props.calm ? null : countsOf(s.requested, later, declined);
  return (
    <div className="grid gap-3">
      {s.notice !== null && (
        <p role="status" className="m-0 text-center text-sm">
          {s.notice}
        </p>
      )}
      <section className="flex min-w-0 flex-col items-center gap-2 rounded-card bg-card p-4 text-center shadow-elevation-1">
        <h2
          ref={props.heading}
          tabIndex={-1}
          className="m-0 break-words text-base font-semibold focus:outline-none"
        >
          {t("deck.end.title")}
        </h2>
        {counts !== null && (
          <p data-end-counts="" className="m-0 text-sm">
            {metaParts(counts)}
          </p>
        )}
        <p className="m-0 max-w-prose break-words text-sm text-muted-foreground">
          {t("deck.end.description")}
        </p>
        <EndAction requested={s.requested} later={later} declined={declined} dispatch={dispatch} />
      </section>
      {s.last !== null && <UndoButton onClick={props.undo} />}
      {props.lists}
    </div>
  );
}
