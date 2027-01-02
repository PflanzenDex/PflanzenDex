import { useCallback } from "react";
import { CardPage } from "@/shared/patterns/display/card/card-page/card-page";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { useCardPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useRequest } from "@/shared/request/use-request";
import { texts } from "@/shared/lib/text-rules/texts";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { CollectorCard } from "../collector-card/collector-card";
import { CollectorDetails } from "../collector-card/collector-details/collector-details";
import { COLLECTOR_CARDS_KEY, loadCards } from "../collector-cards/collector-cards-api";
import { WalkStep } from "@/shared/patterns/navigation/walk/walk-step/walk-step";
import { useCardWalk } from "./card-walk";
import { useSideSwipe, useZoomed } from "@/shared/patterns/elements/side-swipe/side-swipe";
import { cn } from "@/shared/lib/utils";
import table from "./collector-card-page.de.json";

const t = texts(table);

type Props = { api: string; token: () => Promise<string | undefined>; embedded: boolean };

/**
 * The page of one collector card, `/collection/card/<species>` (US-POK-01, US-QS-32, HIG object details, issue 1855): the whole
 * card and its details, a page in the stack of the Sammlung, not a sheet. The cards come from the copy of the grid in the data
 * layer when it is there, else they load; the species of the address picks one. Previous and next in the bar, and a sideways
 * swipe as their shortcut, walk the cards in catalog order. A species without a card says so, with the way back (SG-NAV-09,
 * P-10). `embedded` is the page beside the grid from 1024 px.
 */
export function CollectorCardPage({ api, token, embedded }: Props) {
  const species = useCardPageId();
  const load = useCallback((tk: string) => loadCards(api, tk), [api]);
  const cards = useRequest({ queryKey: COLLECTOR_CARDS_KEY, token, load });
  const { card, previous, next, step, box } = useCardWalk(cards.value ?? [], species, embedded);
  const swipe = useSideSwipe((side) => {
    const to = side === "next" ? next : previous;
    if (to) step(to);
  });
  const zoomed = useZoomed();
  const steps = card && {
    actions: [
      <WalkStep key="previous" way="previous" label={t("previous")} to={previous} onStep={step} />,
      <WalkStep key="next" way="next" label={t("next")} to={next} onStep={step} />,
    ] as const,
  };
  return (
    <CardPage
      tab="collection"
      picture
      embedded={embedded}
      title={card ? speciesLines(card.species, card.germanName).title : t("title")}
      status={cards.status}
      errorText={cards.error?.text}
      onRetry={cards.retry}
      loadingText={t("loading")}
      gone={{ title: t("gone.title"), description: t("gone.description") }}
      {...steps}
    >
      {card ? (
        <div
          ref={box}
          {...swipe}
          className={cn("min-w-0", zoomed || "touch-pan-y touch-pinch-zoom")}
        >
          <PageSections>
            <CollectorCard card={card} />
            <CollectorDetails card={card} />
          </PageSections>
        </div>
      ) : null}
    </CardPage>
  );
}
