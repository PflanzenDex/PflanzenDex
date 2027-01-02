import type { Ref } from "react";
import { Link } from "react-router";
import {
  EmptyState,
  type EmptyStateAction,
} from "@/shared/patterns/elements/empty-state/empty-state";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner, REFUSAL } from "@/shared/patterns/states/banner/banner";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { MATCH_ANSWERS_PATH } from "@/shared/patterns/navigation/navigation/friends-address";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";
import table from "../../../../swap.de.json";
import { countOf, laterCards, type DeckAction, type DeckState } from "../deck-state";
import { noticeText } from "../notice-text";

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

/** Nothing is requested and no card waits for later: only declined offers are left, and their page is the next step. */
const onlyDeclined = (requested: number, later: number, declined: number) =>
  requested === 0 && later === 0 && declined > 0;

/**
 * The one filled action of the end card, chosen by the counts (F-0283, P-09): the requests when one is open, else the cards for
 * later, else the page of the declined offers. With nothing at all the way on is the requests of the exchange.
 */
function endAction(
  requested: number,
  later: number,
  declined: number,
  dispatch: (a: DeckAction) => void,
): EmptyStateAction {
  if (requested === 0 && later > 0)
    return { label: t("match.later.showNow"), onClick: () => dispatch({ type: "again" }) };
  if (onlyDeclined(requested, later, declined))
    return { label: t("deck.end.actionDeclined"), to: MATCH_ANSWERS_PATH };
  return { label: t("deck.end.actionRequests"), to: `${EXCHANGE_PATH}?part=requests` };
}

/**
 * The end of the deck (US-TAU-02, US-TAU-06, F-0283): "Für jetzt durch", one meta line with what was requested, kept for later and
 * declined (only the counts above zero), the one action that fits and the line that new offers come by themselves. The lists of
 * the answers are a page below the deck (issue 3316), so a link leads there whenever they hold a row, unless the action does.
 * Calm mode shows no counts (US-TAU-07, US-ACH-08). The card is the shared compact `EmptyState` with its meta line (US-QS-32,
 * issue 2769 item 6), not a hand-built section. A refused write says why under the card, in the error banner the deck uses, which
 * comes into view (issue 3020, issue 3228).
 */
export function End(props: {
  calm: boolean;
  s: DeckState;
  dispatch: (a: DeckAction) => void;
  heading: Ref<HTMLHeadingElement>;
}) {
  const { s, dispatch } = props;
  const later = laterCards(s).length;
  const declined = countOf(s, "no");
  // Calm mode: no counters (US-TAU-07, US-ACH-08).
  const counts = props.calm ? null : countsOf(s.requested, later, declined);
  const action = endAction(s.requested, later, declined, dispatch);
  const listsLink = s.entries.length > 0 && !onlyDeclined(s.requested, later, declined);
  return (
    <Stack>
      {s.notice !== null && <p className="m-0 text-center text-sm">{noticeText(s)}</p>}
      <EmptyState
        compact
        titleRef={props.heading}
        title={t("deck.end.title")}
        meta={counts !== null ? <span data-end-counts="">{metaParts(counts)}</span> : undefined}
        description={t("deck.end.description")}
        action={action}
      />
      {listsLink && (
        <ControlRow justify="center">
          <Button asChild variant="link" size="touch">
            <Link to={MATCH_ANSWERS_PATH}>{t("match.answers.title")}</Link>
          </Button>
        </ControlRow>
      )}
      {s.error !== null && (
        <Banner key={s.refusals} {...REFUSAL} variant="error">
          {s.error}
        </Banner>
      )}
    </Stack>
  );
}
