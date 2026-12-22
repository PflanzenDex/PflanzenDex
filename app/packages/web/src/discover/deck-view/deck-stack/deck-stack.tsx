import type { SuggestionDeck } from "@pflanzendex/core";
import type { ReactNode, RefObject } from "react";
import { OverCard } from "@/shared/patterns/elements/swipe-card/over-card/over-card";
import { SwipeCard } from "@/shared/patterns/elements/swipe-card/swipe-card";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../discover.de.json";
import { SuggestionCard } from "../../suggestion-card/suggestion-card";

const t = texts(table);

/** The stamps show the texts of the buttons. */
const STAMPS: Record<SwipeDirection, string> = {
  left: t("deck.no"),
  right: t("deck.yes"),
  up: t("deck.later"),
  down: t("deck.later"),
};

/**
 * The card stack (US-ENT-10): "Karte n von m" in text, the top card and up to two below it; the next card waits
 * underneath with its content (aria-hidden, inert). A card taken back comes in from the side it left.
 */
export function Stack(props: {
  deck: SuggestionDeck;
  position: number;
  exit: SwipeDirection | null;
  returned: SwipeDirection | null;
  frontTitle: RefObject<HTMLHeadingElement | null>;
  onSwipe: (d: SwipeDirection) => void;
  onExited: (d: SwipeDirection) => void;
  /** "Mehr" of the card in front is pressed (US-QS-32). */
  onMore: (() => void) | undefined;
  /** Large text: the card takes its own height and the deck scrolls as a whole (US-QS-32). */
  large: boolean;
  /** The result of the last decision, which lies over the top of the stack and takes no room (US-ENT-04). */
  line: ReactNode;
}) {
  const { suggestions } = props.deck;
  const current = suggestions[props.position];
  const next = suggestions[props.position + 1];
  if (current === undefined) return null;
  return (
    <>
      <p aria-live="polite" className="m-0 text-center text-sm text-muted-foreground">
        {t("deck.position", { position: props.position + 1, total: suggestions.length })}
      </p>
      <OverCard className="mx-auto max-w-md flex-none" line={props.line}>
        <SwipeCard
          key={current.species}
          exit={props.exit}
          stamps={STAMPS}
          depth={suggestions.length - props.position - 1}
          enterFrom={props.returned}
          under={next && <SuggestionCard suggestion={next} fill={!props.large} preview />}
          onSwipe={props.onSwipe}
          onExited={props.onExited}
          className="flex-none"
        >
          <SuggestionCard
            suggestion={current}
            titleRef={props.frontTitle}
            fill={!props.large}
            {...(props.onMore ? { onMore: props.onMore } : {})}
          />
        </SwipeCard>
      </OverCard>
    </>
  );
}
