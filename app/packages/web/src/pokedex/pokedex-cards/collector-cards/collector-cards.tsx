import type { CollectorCard as Card } from "@pflanzendex/core";
import { useCallback } from "react";
import { useNavigate } from "react-router";
import { SPECIES_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { useCardPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page.ids";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useSpeciesModeBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./collector-cards.de.json";
import { COLLECTOR_CARDS_KEY, loadCards } from "./collector-cards-api";
import { CollectorCardsSkeleton } from "./collector-cards.skeleton";
import { CollectorGrid } from "./collector-grid/collector-grid";

const ui = texts(table);

/**
 * The page `/collection/cards` (US-POK-01, US-QS-22, US-QS-32, SG-NAV-04, issue 1855), pushed from the row "Sammlerkarten" on
 * "Arten": the collector cards of the taxonomy tree as a grid in catalog order, caught ones with their photo, the others in
 * their uncaught look. Caught is derived live by the server from the specimens, never stored (P-01). It was the sheet
 * "Sammlerkarten" before.
 */
export function CollectorCards(props: { api: string; token: () => Promise<string | undefined> }) {
  const { api, token } = props;
  const oneBack = useSpeciesModeBack();
  const navigate = useNavigate();
  // From 1024 px a card stands beside the grid on an entry above it: one step back would only close the card, so the
  // chevron goes to the list it names (SG-NAV-05).
  const open = useCardPageId();
  const back =
    open === null
      ? oneBack
      : { ...oneBack, onBack: () => void navigate(SPECIES_MODE_ADDRESS, { replace: true }) };
  const load = useCallback((t: string) => loadCards(api, t), [api]);
  return (
    <FullView title={ui("title")} back={back}>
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
        {(cards: Card[]) => <CollectorGrid cards={cards} />}
      </LoadFrame>
    </FullView>
  );
}
