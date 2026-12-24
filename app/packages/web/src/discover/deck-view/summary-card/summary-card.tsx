import type { Suggestion } from "@pflanzendex/core";
import { useId, type Ref } from "react";
import { Link } from "react-router";
import { Button } from "@/shared/ui/button";
import { WISHLIST_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../discover.de.json";
import { SuggestionCard } from "../../suggestion-card/suggestion-card";

const t = texts(table);

/**
 * The card that stands in the stack after some decisions (US-ENT-12): how many were seen and how many are on the wish list
 * since the last one, and the way to the wish list. It decides nothing and writes nothing; "Weiter", a swipe or an arrow key
 * passes it. It is as high as a card of a species, so nothing moves when it comes and goes (US-QS-15): the hidden card
 * `next` under its surface gives the height.
 */
export function SummaryCard(props: {
  seen: number;
  saved: number;
  /** The card that waits below. */
  next: Suggestion | undefined;
  /** As on `SuggestionCard`. */
  fill: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  const titleId = useId();
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-md">
      <div className="invisible col-start-1 row-start-1" aria-hidden="true" inert>
        {props.next ? (
          <SuggestionCard suggestion={props.next} fill={props.fill} preview />
        ) : (
          <div className="min-h-[15.5rem]" />
        )}
      </div>
      <article
        aria-labelledby={titleId}
        className="col-start-1 row-start-1 flex touch-pan-y flex-col justify-center break-words rounded-card border border-border bg-card p-3 text-center text-card-foreground"
      >
        <Stack dense align="center">
          <h2
            id={titleId}
            ref={props.titleRef}
            tabIndex={-1}
            className="m-0 scroll-mb-24 text-base font-semibold"
          >
            {t("deck.summary.counts", { seen: props.seen, saved: props.saved })}
          </h2>
          <Button asChild variant="tinted" size="touch">
            <Link to={WISHLIST_MODE_ADDRESS}>{t("deck.summary.wishlist")}</Link>
          </Button>
        </Stack>
      </article>
    </div>
  );
}
