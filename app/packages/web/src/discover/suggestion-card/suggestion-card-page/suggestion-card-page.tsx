import { useCallback, useMemo } from "react";
import type { Suggestion } from "@pflanzendex/core";
import { CardPage } from "@/shared/patterns/display/card/card-page/card-page";
import { useCardPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useRequest } from "@/shared/request/use-request";
import { todayLocal, useAccountId, useQueryClient, type QueryClient } from "@/shared/data";
import { readDeckCards } from "@/shared/platform/browser/deck-position";
import { texts } from "@/shared/lib/text-rules/texts";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { loadStack } from "../../discover-page/discover-api";
import table from "../../discover.de.json";
import { cardInStacks } from "../../stack/stack-cache";
import { SuggestionDetails } from "../suggestion-details/suggestion-details";

const t = texts(table);

/** How many cards a page opened by its address reads to find its species: the most one read gives (US-ENT-12). */
const READ_LIMIT = 10;

/** The card of `species` that this device already holds: in a stack of the account, or in the cards kept for it (US-ENT-12). */
function cardInHand(
  client: QueryClient,
  account: string | undefined,
  species: string,
): Suggestion | undefined {
  const held = cardInStacks(client, species);
  if (held !== undefined) return held;
  if (account === undefined) return undefined;
  return readDeckCards(account, todayLocal())?.find((s) => s.species === species);
}

/**
 * The page of the details of one suggestion card, `/discover/card/<species>` (US-ENT-01, US-QS-32, HIG object details): a page
 * in the stack of "Entdecken", not a sheet. The card comes from the stack of the account when it holds it; a page opened by
 * its address reads the suggestions and looks there. A species that is in neither says so, with the way back (SG-NAV-09,
 * P-10). `embedded` is the page beside the stack from 1024 px.
 */
export function SuggestionCardPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  embedded: boolean;
}) {
  const { api, token } = props;
  const species = useCardPageId();
  const client = useQueryClient();
  const account = useAccountId();
  // Looked up once per species: a card decided while the page stands beside the stack keeps its details.
  const inHand = useMemo(
    () => cardInHand(client, account, species ?? ""),
    [client, account, species],
  );
  const load = useCallback(
    (tk: string) => loadStack(api, tk, { hold: [], limit: READ_LIMIT }),
    [api],
  );
  const read = useRequest({
    queryKey: ["discover", "card"],
    token,
    load,
    enabled: inHand === undefined,
  });
  const found = inHand ?? read.value?.suggestions.find((s) => s.species === species);
  const name = found?.species ?? species;
  return (
    <CardPage
      tab="discover"
      embedded={props.embedded}
      title={name ? speciesLines(name, found?.germanName ?? null).title : t("cardPage.gone.title")}
      status={inHand === undefined ? read.status : "ready"}
      errorText={read.error?.text}
      onRetry={read.retry}
      loadingText={t("page.loading")}
      gone={{ title: t("cardPage.gone.title"), description: t("cardPage.gone.description") }}
    >
      {found ? <SuggestionDetails s={found} /> : null}
    </CardPage>
  );
}
