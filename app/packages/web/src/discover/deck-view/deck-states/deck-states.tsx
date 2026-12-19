import type { SuggestionDeck } from "@pflanzendex/core";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import type { RefObject } from "react";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Banner } from "@/shared/patterns/states/banner/banner";
import {
  SUGGESTIONS_ADDRESS,
  proposeAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import type { Decision } from "../use-decisions";
import table from "../../discover.de.json";

const t = texts(table);

/** "Kein Interesse · Später · Wünschen" as buttons; they are the way without a swipe gesture (NFR-13). */
export function Actions(props: { onDecide: (d: Decision) => void }) {
  return (
    <div
      className={cn(
        // A toolbar pinned above the tab bar while the card scrolls under it, in a tall window at every text size (owner
        // decision 2026-12-04, 17-discover, SG-LIST-02): it sticks on the bar's real height, and its own bottom padding carries
        // the focus ring room, so no card shows in the gap between the row and the bar (issue 2777).
        "shrink-0 z-10 border-t border-border bg-background py-2 tall-window:sticky tall-window:bottom-[var(--bar-height,0px)]",
      )}
    >
      <div className="mx-auto flex w-full max-w-md flex-wrap gap-2">
        <NetworkSlot visible={false}>
          <Button
            variant="plain"
            size="touch"
            className="min-w-24 flex-1"
            needsNetwork
            onClick={() => props.onDecide("no")}
          >
            {t("deck.no")}
          </Button>
          <Button
            variant="secondary"
            size="touch"
            className="min-w-24 flex-1"
            onClick={() => props.onDecide("later")}
          >
            {t("deck.later")}
          </Button>
          <Button
            size="touch"
            className="min-w-24 flex-1"
            needsNetwork
            onClick={() => props.onDecide("yes")}
          >
            {t("deck.yes")}
          </Button>
        </NetworkSlot>
      </div>
    </div>
  );
}

/**
 * The end of the deck: the count of new wishes of the visit and the next deck (US-ENT-01). The take-back of the last Yes or No
 * is the result line under it, not a button of the end card (F-0231, US-ENT-04).
 */
export function DeckEnd(props: {
  saved: number;
  error: string | null;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onNewDeck: () => void;
}) {
  return (
    <>
      <EmptyState
        title={t("deck.end.title")}
        description={t("deck.end.description", { saved: props.saved })}
        titleRef={props.titleRef}
        action={{ label: t("deck.newDeck"), onClick: props.onNewDeck }}
      />
      {props.error !== null && <Banner variant="error">{props.error}</Banner>}
    </>
  );
}

/** The name of the zone a deck is filtered to: the account's name for it, else "Zone n" (US-ENT-07, P-08). */
export function zoneName(filter: NonNullable<SuggestionDeck["zoneFilter"]>): string {
  return filter.name ?? t("deck.zone.fallback", { zone: filter.zone });
}

/** The two reasons of an empty deck of one zone: the title then names the zone and one line says the cause (F-0239). */
const ZONE_REASONS: ReadonlySet<string> = new Set(["zone_catalog_empty", "zone_all_decided"]);

/**
 * The deck has no card: the reason and the next step (US-ENT-07, P-09). One empty state with one filled action, "Art
 * vorschlagen", that opens the form of the proposal at once (F-0240); in a deck for one zone the form starts with the zone,
 * and the plain action "Alle Vorschläge zeigen" drops the zone filter.
 */
export function DeckEmpty(props: {
  empty: NonNullable<SuggestionDeck["empty"]>;
  filter: SuggestionDeck["zoneFilter"];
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
