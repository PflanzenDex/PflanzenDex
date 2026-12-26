import { useCallback } from "react";
import type { MatchCard } from "@pflanzendex/core";
import { CardPage } from "@/shared/patterns/display/card/card-page/card-page";
import { MATCH_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { useRequest } from "@/shared/request/use-request";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { loadMatchDeck, MATCH_DECK_KEY, type DeckData } from "../../../api/match-api";
import { cardTitle } from "../match-deck/deck-state";
import { MatchDetails } from "../match-card/match-details/match-details";
import table from "../../../swap.de.json";

const t = texts(table);

/**
 * The card of `offerId` in the deck: a card to decide now, or the card of a stored answer that is open again ("Wieder ansehen",
 * US-TAU-06). An offer in neither is not there any more: answered with Anfragen, ended or never offered to this keeper.
 */
function cardOf(deck: DeckData | undefined, offerId: string): MatchCard | undefined {
  if (deck === undefined) return undefined;
  const open = deck.cards.find((c) => c.offerId === offerId);
  if (open) return open;
  return deck.entries.find((e) => e.offerId === offerId && e.card !== null)?.card ?? undefined;
}

/** The title of the page: the German name upright, else the scientific one in italics (SG-TYPE-08), else the card's words. */
const titleOf = (c: MatchCard) =>
  c.speciesLatin ? speciesLines(c.speciesLatin, c.speciesGerman).title : cardTitle(c);

/**
 * The page of the details of one match card, `/friends/match/card/<offerId>` (US-TAU-01, US-QS-32, HIG object details, issue 2931): the
 * place of "Mehr" on the card of the match deck, a page in the stack of the deck, not a sheet (the collector card has been one
 * since issue 2926). The header carries the way back, named after the deck, and the name of the card as its one h1; the sections
 * are the ones of the sheet it replaces (`MatchDetails`).
 *
 * The card comes from the deck in the data layer: the page reads the same key as the deck (`MATCH_DECK_KEY`), so it asks nothing
 * while the deck is there (`staleTime`: a copy that is there is never stale for this page, or the page would load the deck again
 * under the deck the keeper decides on). A page opened by its address, or after a reload, loads the deck and looks there; it adds
 * no request and no field to what the deck already holds, so the privacy whitelist of the card stays the only source (QG-D2,
 * P-05). An offer that is in no deck says so with the way back, never a silent fallback to the deck (SG-NAV-09, P-10).
 */
export function MatchCardPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  offerId: string;
}) {
  const { api, token, offerId } = props;
  const load = useCallback((tk: string) => loadMatchDeck(api, tk), [api]);
  // `fresh` as on the deck: nothing is kept after both close. The two share one query, the deck under it is never loaded again.
  const r = useRequest({
    queryKey: MATCH_DECK_KEY,
    token,
    load,
    fresh: true,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const back = usePlaceBack(t("entry.back", { title: t("match.title") }), MATCH_PATH);
  const found = cardOf(r.value, offerId);
  return (
    <CardPage
      embedded={false}
      back={{ ...back, parent: MATCH_PATH }}
      title={found ? titleOf(found) : t("entry.offer")}
      status={r.status}
      errorText={r.error?.text}
      onRetry={r.retry}
      loadingText={t("match.loading")}
      gone={{ title: t("entry.gone") }}
    >
      {found ? <MatchDetails card={found} /> : null}
    </CardPage>
  );
}
