import type { CollectorCard as Card } from "@pflanzendex/core";
import { useCallback } from "react";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { CollectorCard } from "../collector-card/collector-card";
import { CardRow } from "@/shared/patterns/display/card-row/card-row";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./collector-cards.de.json";
import { COLLECTOR_CARDS_KEY, loadCards } from "./collector-cards-api";
import { CollectorCardsSkeleton } from "./collector-cards.skeleton";

const ui = texts(table);

/**
 * The collector cards of the taxonomy tree (US-POK-01) as a card row, shown in their layer (US-QS-22, US-QS-15, issue 2421): a
 * sideways shelf with the next card peeking in, never pages. Caught species are colored, the others show as "missing" cards.
 * Caught is derived live by the server from the specimens, never stored (P-01). "Mehr" on a card pushes the page of its details
 * (`/collection/card/<species>`, US-QS-32); the layer stays below it in the history, so Back reopens the cards with the focus on
 * the "Mehr" button of that card (`RouteFocus`).
 */
export function CollectorCards(props: { api: string; token: () => Promise<string | undefined> }) {
  const { api, token } = props;
  const load = useCallback((t: string) => loadCards(api, t), [api]);
  return (
    <section aria-labelledby="collector-cards-title" className="flex min-h-0 flex-1 flex-col">
      <h2 id="collector-cards-title" className="sr-only">
        {ui("title")}
      </h2>
      <LoadFrame
        queryKey={COLLECTOR_CARDS_KEY}
        token={token}
        load={load}
        loadingText={ui("loading")}
        skeletonAtOnce
        loadingFallback={<CollectorCardsSkeleton label={ui("loading")} />}
        empty={{
          isEmpty: (cards: Card[]) => cards.length === 0,
          title: ui("empty.title"),
          description: ui("empty.description"),
          action: { label: ui("empty.action"), href: "/species" },
        }}
      >
        {(cards: Card[]) => (
          <CardRow label={ui("row")}>
            {cards.map((c) => (
              <CollectorCard key={c.species} card={c} />
            ))}
          </CardRow>
        )}
      </LoadFrame>
    </section>
  );
}
