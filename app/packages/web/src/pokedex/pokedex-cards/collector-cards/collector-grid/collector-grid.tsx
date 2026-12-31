import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigationType } from "react-router";
import type { CaughtCultivar, CollectorCard as Card } from "@pflanzendex/core";
import { useCardPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page.ids";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { GALLERY_LIST } from "@/shared/patterns/layout/columns/gallery-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import { CARD_PART, lastCard, partsFor, rememberShown, shownAt } from "../card-place";
import { CollectorTile, CultivarTile } from "../collector-tile/collector-tile";
import table from "./collector-grid.de.json";

const t = texts(table);

const tilesFor = (cards: readonly Card[], species: string | null) =>
  partsFor(cards.findIndex((c) => c.species === species));

/** One tile of the grid: the card of a species, or the extra card of a caught cultivar of it (US-VAR-02). */
type Tile = { card: Card; cultivar?: CaughtCultivar };

/** The tiles of the cards in their order, each cultivar right after its species. The parts of the grid count cards only. */
const withCultivars = (cards: readonly Card[]): Tile[] =>
  cards.flatMap((card) => [
    { card },
    ...(card.cultivars ?? []).map((cultivar) => ({ card, cultivar })),
  ]);

/**
 * How many tiles the grid draws: one part, one more each time its end comes near. It holds at least the part with the card
 * open beside it, and after a Back what this visit had, with the part of the card open last (US-QS-32).
 */
function useShown(cards: readonly Card[], open: string | null) {
  const { key } = useLocation();
  const back = useNavigationType() === "POP";
  const [shown, setShown] = useState(() =>
    back ? Math.max(shownAt(key) ?? CARD_PART, tilesFor(cards, lastCard())) : CARD_PART,
  );
  const needed = tilesFor(cards, open);
  // State of this render, not of an effect: the tiles of the card open beside stay when it closes.
  if (needed > shown) setShown(needed);
  const count = Math.max(shown, needed);
  useEffect(() => {
    // While a card is open beside the grid, the entry is the card's: the grid keeps the count of its own.
    if (open === null) rememberShown(key, count);
  }, [key, count, open]);
  const more = useCallback(() => setShown((was) => was + CARD_PART), []);
  return { count, more };
}

/**
 * The collector cards as a grid in catalog order (US-POK-01, US-QS-32, issue 1855): small cards that lead to the page of
 * each card. The page is the one scroll view and the grid draws the tiles in parts, as far as the keeper has come (the list
 * of `ScrollEntries`, SG-LIST-01); the pictures load when they come near (`loading="lazy"`). Never pages.
 */
export function CollectorGrid({ cards }: { cards: readonly Card[] }) {
  const open = useCardPageId();
  const { count, more } = useShown(cards, open);
  return (
    <ScrollEntries
      items={withCultivars(cards.slice(0, count))}
      pageSize={CARD_PART}
      label={t("label")}
      getKey={({ card, cultivar }) => cultivar?.speciesId ?? card.species}
      listClassName={GALLERY_LIST}
      // The end marker names the species cards: a cultivar card counts as no species (US-VAR-02).
      end={cards.length}
      paging={{
        total: withCultivars(cards).length,
        loading: false,
        onMore: more,
        onRetry: more,
        loadingText: t("loading"),
        retryText: t("retry"),
      }}
      renderItem={({ card, cultivar }) =>
        cultivar ? (
          <CultivarTile card={card} cultivar={cultivar} />
        ) : (
          <CollectorTile card={card} current={card.species === open} />
        )
      }
    />
  );
}
