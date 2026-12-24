import type { NoSuggestions, ZoneFilter } from "@pflanzendex/core";
import type { ReactNode, RefObject } from "react";
import { Link } from "react-router";
import { DecisionRow } from "@/shared/patterns/elements/swipe-card/decision-row/decision-row";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Button } from "@/shared/ui/button";
import {
  SUGGESTIONS_ADDRESS,
  proposeAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Verdict } from "../../stack/stack-types";
import table from "../../discover.de.json";

const t = texts(table);

/**
 * "Wünschen", and below it "Kein Interesse · Später", as the decision row of the decks; the buttons are the way without a
 * swipe gesture (NFR-13). All three write, so none works offline (US-QS-30). `notice` is the error of a decision that was not
 * saved: it stands above the row, over the card.
 */
export function Actions(props: { onDecide: (verdict: Verdict) => void; notice?: ReactNode }) {
  const decide = (verdict: Verdict) => ({
    onClick: () => props.onDecide(verdict),
    needsNetwork: true,
  });
  return (
    <DecisionRow
      yes={{ label: t("deck.yes"), ...decide("yes") }}
      no={{ label: t("deck.no"), ...decide("no") }}
      later={{ label: t("deck.later"), ...decide("later") }}
      notice={props.notice}
    />
  );
}

/** The one button under the summary card (US-ENT-12): it writes nothing, so it works offline too. */
export function PassAction(props: { onPass: () => void; notice?: ReactNode }) {
  return (
    <DecisionRow
      yes={{ label: t("deck.summary.next"), onClick: props.onPass }}
      notice={props.notice}
    />
  );
}

/** The name of the zone the stack is filtered to: the account's name for it, else "Zone n" (US-ENT-07, P-08). */
function zoneName(filter: ZoneFilter): string {
  return filter.name ?? t("deck.zone.fallback", { zone: filter.zone });
}

/**
 * The zone the stack is filtered to and, if the catalog has few species of it, one plain line that says how many are left and
 * the link to propose a species with the zone prefilled (US-ENT-07, P-09). Not amber: nothing is wrong, and the link is the
 * one action (SG-COLOR-04, SG-COPY-05). A stack without a card has its own empty state instead.
 */
export function ZoneNotice(props: { filter: ZoneFilter }) {
  const { filter } = props;
  const { shortfall } = filter;
  return (
    <Stack dense align="start">
      <TextPair>
        <p className="m-0 font-semibold">{t("deck.zone.title", { name: zoneName(filter) })}</p>
        {shortfall !== null && (
          <p className="m-0 text-sm text-muted-foreground">{shortfall.text}</p>
        )}
      </TextPair>
      {shortfall !== null && (
        <Button asChild variant="tinted" size="touch">
          <Link to={proposeAddress(filter.zone)}>{t("deck.propose")}</Link>
        </Button>
      )}
    </Stack>
  );
}

/** The two reasons of an empty stack of one zone: the title then names the zone and one line says the cause (F-0239). */
const ZONE_REASONS: ReadonlySet<string> = new Set(["zone_catalog_empty", "zone_all_decided"]);

/**
 * The stack has no card: the reason and the next step (US-ENT-07, P-09). One empty state with one filled action, "Art
 * vorschlagen", that opens the form of the proposal at once (F-0240); in a stack for one zone the form starts with the zone,
 * and the plain action "Alle Vorschläge zeigen" drops the zone filter.
 */
export function DeckEmpty(props: {
  empty: NoSuggestions;
  filter: ZoneFilter | null;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { empty, filter } = props;
  const zoneReason = filter !== null && ZONE_REASONS.has(empty.reason);
  return (
    <EmptyState
      title={zoneReason ? t("deck.zone.empty.title", { name: zoneName(filter) }) : empty.text}
      description={zoneReason ? empty.text : empty.nextAction}
      titleRef={props.titleRef}
      action={{ label: t("deck.propose"), to: proposeAddress(filter?.zone) }}
      {...(filter === null
        ? {}
        : { secondary: { label: t("deck.showAll"), to: SUGGESTIONS_ADDRESS } })}
    />
  );
}
