import { useCallback } from "react";
import { CardPage } from "@/shared/patterns/display/card/card-page/card-page";
import { useCardPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useRequest } from "@/shared/request/use-request";
import { texts } from "@/shared/lib/text-rules/texts";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { CollectorDetails } from "../collector-card/collector-details/collector-details";
import { COLLECTOR_CARDS_KEY, loadCards } from "../collector-cards/collector-cards-api";
import table from "./collector-card-page.de.json";

const t = texts(table);

/**
 * The page of the details of one collector card, `/collection/card/<species>` (US-POK-01, US-QS-32, HIG object details): a page in
 * the stack of the Sammlung, not a sheet. The card comes from the copy of the shelf in the data layer when it is there, else it
 * loads; the species of the address picks it. A species without a card says so, with the way back (SG-NAV-09, P-10). `embedded`
 * is the page beside the list from 1024 px.
 */
export function CollectorCardPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  embedded: boolean;
}) {
  const { api, token } = props;
  const species = useCardPageId();
  const load = useCallback((tk: string) => loadCards(api, tk), [api]);
  const cards = useRequest({ queryKey: COLLECTOR_CARDS_KEY, token, load });
  const card = cards.value?.find((c) => c.species === species);
  const name = card?.species ?? species;
  return (
    <CardPage
      tab="collection"
      embedded={props.embedded}
      title={name ? speciesLines(name, card?.germanName ?? null).title : t("gone.title")}
      status={cards.status}
      errorText={cards.error?.text}
      onRetry={cards.retry}
      loadingText={t("loading")}
      gone={{ title: t("gone.title"), description: t("gone.description") }}
    >
      {card ? <CollectorDetails card={card} /> : null}
    </CardPage>
  );
}
