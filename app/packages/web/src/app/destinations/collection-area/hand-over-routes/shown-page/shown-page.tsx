import type { ReactElement } from "react";
import { useParams } from "react-router";
import type { Species } from "@pflanzendex/core";
import { SpeciesPage } from "@/catalog";
import { SuggestionCardPage } from "@/discover";
import { CollectorCardPage } from "@/pokedex";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { PAGE_ID, type PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { careProfile } from "../care-profile/care-profile";
import { catalogPicture } from "../catalog-picture/catalog-picture";
import { speciesParts } from "../species-parts/species-parts";

export type Token = () => Promise<string | undefined>;

/** The pages a tab shows beside or instead of its list: the species page and the page of a card. */
export type ShownPage = "species" | "card";

/**
 * The species page of the address, as a page of its own or, from 1024 px, in the pane beside the list of its tab (`embedded`).
 * It is the same element for every id, so a walk to a neighbour keeps its control and its words (US-QS-34); the catalog
 * builds anew what belongs to one species.
 */
function SpeciesProfile(props: {
  api: string;
  token: Token;
  tab: PageTab;
  onChoose: (s: Species) => void;
  embedded: boolean;
}) {
  const id = useParams()[PAGE_ID];
  const { tab, embedded, ...page } = props;
  return (
    <SpeciesPage
      {...page}
      openId={id ?? null}
      tab={tab}
      embedded={embedded}
      profileSection={careProfile(props.api, props.token)}
      profilePicture={catalogPicture(props.api, props.token)}
      parts={speciesParts(props.api, props.token)}
    />
  );
}

/** The details of a card ("Mehr") of each tab: the collector card of the Sammlung, the suggestion card of Entdecken (US-QS-32). */
const CARD_PAGE: Record<
  PageTab,
  (props: { api: string; token: Token; embedded: boolean }) => ReactElement
> = {
  collection: CollectorCardPage,
  discover: SuggestionCardPage,
};

/** The page of the address, as a page of its own or, from 1024 px, in the pane beside the list of its tab (`embedded`). */
export function PageContent(props: {
  api: string;
  token: Token;
  tab: PageTab;
  kind: ShownPage;
  onChoose: (s: Species) => void;
  embedded: boolean;
}) {
  const { kind, ...page } = props;
  if (kind === "card") {
    const Card = CARD_PAGE[page.tab];
    return <Card api={page.api} token={page.token} embedded={page.embedded} />;
  }
  return <SpeciesProfile {...page} />;
}

/**
 * The page below 1024 px (the species page, the details of a card), pushed in the stack of the tab it was opened from
 * (US-QS-32, SG-NAV-08): a page of its own, the one thing in its frame. The id comes from the address (US-POK-09); the tab
 * names the chevron.
 */
export function FullPage(props: {
  api: string;
  token: Token;
  tab: PageTab;
  kind: ShownPage;
  onChoose: (s: Species) => void;
}) {
  // The profile has layers of its own (the catalog's "Art vorschlagen"), so it has a frame too (US-QS-15). It is one
  // screen like "Entdecken" (US-QS-21): the frame takes the viewport and the facts scroll inside themselves at most.
  return (
    <LayerHost className="min-h-0">
      <PageContent {...props} embedded={false} />
    </LayerHost>
  );
}
