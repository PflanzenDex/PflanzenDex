import type { ReactNode, RefObject } from "react";
import { OverCard } from "@/shared/patterns/elements/swipe-card/over-card/over-card";
import {
  RefusalCard,
  type useRefusal,
} from "@/shared/patterns/elements/swipe-card/refusal-card/refusal-card";
import { SwipeCard } from "@/shared/patterns/elements/swipe-card/swipe-card";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../discover.de.json";
import { SuggestionCard } from "../../suggestion-card/suggestion-card";
import { SummaryCard } from "../summary-card/summary-card";
import type { Front } from "./front";

const t = texts(table);

/** The stamps show the texts of the buttons. */
const STAMPS: Record<SwipeDirection, string> = {
  left: t("deck.no"),
  right: t("deck.yes"),
  up: t("deck.later"),
  down: t("deck.later"),
};

/**
 * The card stack (US-ENT-10, US-ENT-12): the top card and up to two below it; the next card waits underneath with its content
 * (aria-hidden, inert). The summary card stands in the same place and carries no stamp. A card that comes back comes in from
 * the side it left by.
 */
export function Stack(props: {
  front: Front;
  /** The decisions since the last summary card, for that card. */
  seen: number;
  saved: number;
  enterFrom: SwipeDirection | null;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onSwipe: (d: SwipeDirection) => void;
  onExited: (d: SwipeDirection) => void;
  /** Large text: the card takes its own height and the stack scrolls as a whole (US-QS-32). */
  large: boolean;
  /** The result of the last decision, which lies over the top of the stack and takes no room (US-ENT-04). */
  line: ReactNode;
  /** A refused write lies on the top card, the summary card too, as its own card (P-10, US-ENT-12). */
  refusal: ReturnType<typeof useRefusal>;
}) {
  const { front, large } = props;
  const next = front.rest[0];
  return (
    <OverCard className="mx-auto max-w-md flex-none" line={props.line}>
      <RefusalCard state={props.refusal}>
        <SwipeCard
          key={front.key}
          exit={front.flying?.side ?? null}
          stamps={front.card === undefined ? null : STAMPS}
          depth={front.rest.length}
          enterFrom={props.enterFrom}
          under={next && <SuggestionCard suggestion={next} fill={!large} preview />}
          onSwipe={props.onSwipe}
          onExited={props.onExited}
          className="flex-none"
        >
          {front.card === undefined ? (
            <SummaryCard
              seen={props.seen}
              saved={props.saved}
              next={next}
              fill={!large}
              titleRef={props.titleRef}
            />
          ) : (
            <SuggestionCard suggestion={front.card} titleRef={props.titleRef} fill={!large} />
          )}
        </SwipeCard>
      </RefusalCard>
    </OverCard>
  );
}
