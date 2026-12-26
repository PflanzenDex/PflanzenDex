import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import table from "../../swap.de.json";

const t = texts(table);

/** Placeholder of the list part of the page: the switch of the parts (52 px) and the rows of "my offers" (DS-52, DS-53). */
export function ExchangeSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <Skeleton className="h-13 w-full rounded-pill" />
        <ObjectRowsSkeleton rows={3} />
      </Stack>
    </SkeletonGroup>
  );
}

/**
 * A button of the page: its box keeps the height of the loaded button from the first frame (DS-52), and the block shows
 * only after the delay (DS-57).
 */
function ActionBlock({ className }: { className: string }) {
  return (
    <div className={className}>
      <DelayedSkeleton>
        <Skeleton className="h-full w-full rounded-pill" />
      </DelayedSkeleton>
    </div>
  );
}

/**
 * The route's fallback of "Freunde Tausch" until its chunk is there (issue 1727): the page's header (the title as the one h1
 * in the top bar below lg, with its way back and the offer action, US-QS-32), so the title does not move when the page
 * arrives. The link to the matching offers and the privacy line are the page's own, at every width and in the page's text
 * size, so the list does not move (US-QS-15); the list waits for the delay (DS-57) and shows the shape of the first part.
 */
export function ExchangeRouteSkeleton() {
  return (
    <LayerHost placeholder className="min-h-0">
      <FullView
        fallback
        title={t("exchange.title")}
        back={{ label: t("exchange.back"), to: "/friends" }}
        // The room of the loaded "+" (44 px box, its fill 36 px in the bar, SG-BTN-07), so the title keeps its width.
        action={<ActionBlock className="size-11 shrink-0 page-bar:py-1" />}
      >
        <ActionBlock className="h-12 w-52" />
        <p className="text-sm text-muted-foreground">{t("exchange.privacy")}</p>
        <DelayedSkeleton>
          <ExchangeSkeleton label={t("exchange.loading")} />
        </DelayedSkeleton>
      </FullView>
    </LayerHost>
  );
}
