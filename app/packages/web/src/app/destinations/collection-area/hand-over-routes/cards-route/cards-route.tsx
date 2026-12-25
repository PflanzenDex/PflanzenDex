import type { Species } from "@pflanzendex/core";
import { CollectorCardsPage } from "@/pokedex";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { FullPage, PageContent, type ShownPage, type Token } from "../shown-page/shown-page";

type Props = {
  api: string;
  token: Token;
  /** The address names one card. */
  page: ShownPage | null;
  h: { choose: (s: Species) => void };
};

/**
 * The grid of the collector cards, `/collection/cards`, and the page of one card, `/collection/card/<species>` (US-POK-01,
 * US-QS-32, issue 1855): from 1024 px the card stands in the pane beside the grid (split view, DS-59), below that it is a page
 * of its own. Both addresses render this one element, so the grid keeps what it has shown.
 */
export function CardsRoute({ api, token, page, h }: Props) {
  const split = useIsLg();
  const card = { api, token, tab: "collection", kind: "card", onChoose: h.choose } as const;
  if (page && !split) return <FullPage {...card} />;
  const pane = page ? { page: <PageContent {...card} embedded /> } : {};
  return (
    <LayerHost className="min-h-0" {...pane}>
      <CollectorCardsPage api={api} token={token} />
    </LayerHost>
  );
}
