import type { ReactNode, Ref } from "react";
import {
  EmptyState,
  type EmptyStateAction,
} from "@/shared/patterns/elements/empty-state/empty-state";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../../../../swap.de.json";
import { countOf, hasAnswerUndo, laterCards, type DeckAction, type DeckState } from "../deck-state";
import { UndoButton } from "../match-actions/match-actions";
import { ResultLine } from "../result-line/result-line";

const t = texts(table);

/** A refusal comes into view: a press on a row of the long lists below may leave the error above the window (P-10). */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: "nearest" });

/** The counts above zero as one meta line, "1 angefragt · 2 abgelehnt"; zero counts are left out, so no line stands for an empty deck. */
function countsOf(requested: number, later: number, declined: number): string | null {
  const parts = [
    requested > 0 ? t("deck.end.requestedCount", { count: requested }) : null,
    later > 0 ? t("deck.end.laterCount", { count: later }) : null,
    declined > 0 ? t("deck.end.declinedCount", { count: declined }) : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * The one filled action of the end card, chosen by the counts (F-0283, P-09): the requests when one is open, else the cards for
 * later. Declined offers only: no action, because the list "Abgelehnt" stands below the card already and no button may point at
 * what is in view (issue 2769 item 2). With nothing at all the way on is the requests of the exchange.
 */
function endAction(
  requested: number,
  later: number,
  declined: number,
  dispatch: (a: DeckAction) => void,
): EmptyStateAction | undefined {
  if (requested === 0 && later > 0)
    return { label: t("match.later.showNow"), onClick: () => dispatch({ type: "again" }) };
  if (requested === 0 && declined > 0) return undefined;
  return { label: t("deck.end.actionRequests"), to: `${EXCHANGE_PATH}?part=requests` };
}

/**
 * The end of the deck (US-TAU-02, US-TAU-06, F-0283): "Für jetzt durch", one meta line with what was requested, kept for later and
 * declined (only the counts above zero), the one action that fits, the line that new offers come by themselves, and the answer
 * lists below. Calm mode shows no counts (US-TAU-07, US-ACH-08). The card is the shared compact `EmptyState` with its meta line
 * (US-QS-32, issue 2769 item 6), not a hand-built section. A refused write says why under the card, where "Rückgängig" stood,
 * in the error banner the deck uses (P-10, issue 3020).
 */
export function End(props: {
  calm: boolean;
  s: DeckState;
  undo: () => void;
  /** The line "Angefragt · Rückgängig" of the last Yes is open (US-TAU-02); absent: closed. */
  yesOpen?: boolean;
  /** The ref of the badge "Angefragt" of that line, which takes the focus after a new request (SG-BASE-01). */
  badge?: Ref<HTMLSpanElement>;
  lists: ReactNode;
  dispatch: (a: DeckAction) => void;
  heading: Ref<HTMLHeadingElement>;
}) {
  const { s, dispatch } = props;
  const later = laterCards(s).length;
  const declined = countOf(s, "no");
  // Calm mode: no counters (US-TAU-07, US-ACH-08).
  const counts = props.calm ? null : countsOf(s.requested, later, declined);
  const action = endAction(s.requested, later, declined, dispatch);
  return (
    <Stack>
      {s.notice !== null && (
        <p role="status" className="m-0 text-center text-sm">
          {s.notice}
        </p>
      )}
      <EmptyState
        compact
        titleRef={props.heading}
        title={t("deck.end.title")}
        meta={counts !== null ? <span data-end-counts="">{metaParts(counts)}</span> : undefined}
        description={t("deck.end.description")}
        {...(action ? { action } : {})}
      />
      {s.error !== null && (
        <Banner ref={intoView} variant="error">
          {s.error}
        </Banner>
      )}
      {hasAnswerUndo(s) && <UndoButton onClick={props.undo} />}
      {/* The last card was a Yes: its line keeps its room when the window ends, so nothing moves (SG-FEED-05, US-TAU-02). */}
      <ResultLine
        open={props.yesOpen ?? false}
        reserve={s.last === "yes"}
        onUndo={props.undo}
        {...(props.badge ? { badge: props.badge } : {})}
      />
      {props.lists}
    </Stack>
  );
}
