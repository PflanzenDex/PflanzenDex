import { useCallback, useMemo } from "react";
import type { Suggestion, SuggestionDeck } from "@pflanzendex/core";
import { CardPage } from "@/shared/patterns/display/card/card-page/card-page";
import { useCardPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useRequest } from "@/shared/request/use-request";
import { useQueryClient, type QueryClient } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { loadSuggestions } from "../../discover-page/discover-api";
import table from "../../discover.de.json";
import { SuggestionDetails } from "../suggestion-details/suggestion-details";

const t = texts(table);

/** The key of the first deck without a zone filter, the one the page loads when no deck is in the data layer (`DiscoverPage`). */
const FIRST_DECK_KEY = ["discover", 1, null] as const;

/**
 * The suggestion of `species` in any deck the data layer holds (`["discover", deck, zone]`): the deck the keeper opened the
 * card from, whatever its number or zone filter. A copy of an earlier visit counts, as on the list.
 */
function suggestionInCache(client: QueryClient, species: string): Suggestion | undefined {
  for (const [, deck] of client.getQueriesData<SuggestionDeck>({ queryKey: ["discover"] }))
    for (const s of deck?.suggestions ?? []) if (s.species === species) return s;
  return undefined;
}

/**
 * The page of the details of one suggestion card, `/discover/card/<species>` (US-ENT-01, US-QS-32, HIG object details): a page
 * in the stack of "Entdecken", not a sheet. The card comes from the deck in the data layer when it is there; a page opened
 * by its address loads the first deck and looks there. A species that is in no deck says so, with the way back (SG-NAV-09,
 * P-10). `embedded` is the page beside the deck from 1024 px.
 */
export function SuggestionCardPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  embedded: boolean;
}) {
  const { api, token } = props;
  const species = useCardPageId();
  const client = useQueryClient();
  const cached = useMemo(() => suggestionInCache(client, species ?? ""), [client, species]);
  const load = useCallback((tk: string) => loadSuggestions(api, tk, { deck: 1 }), [api]);
  const first = useRequest({
    queryKey: FIRST_DECK_KEY,
    token,
    load,
    enabled: cached === undefined,
  });
  const found = cached ?? first.value?.suggestions.find((s) => s.species === species);
  return (
    <CardPage
      tab="discover"
      embedded={props.embedded}
      title={found?.species ?? (species || t("cardPage.gone.title"))}
      status={cached === undefined ? first.status : "ready"}
      errorText={first.error?.text}
      offline={first.offline}
      onRetry={first.retry}
      loadingText={t("page.loading")}
      gone={{ title: t("cardPage.gone.title"), description: t("cardPage.gone.description") }}
    >
      {found ? <SuggestionDetails s={found} /> : null}
    </CardPage>
  );
}
