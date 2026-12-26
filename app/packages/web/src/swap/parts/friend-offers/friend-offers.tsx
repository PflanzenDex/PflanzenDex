import { useCallback, useState } from "react";
import type { ExchangeOffer } from "@pflanzendex/core";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { Badge } from "@/shared/ui/badge";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { exchangeEntryAddress } from "@/shared/patterns/navigation/navigation/friends-address";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import {
  friendOffersKey,
  loadFriendOffers,
  NO_FILTERS,
  type ExchangeFilters,
  type FriendOffersData,
} from "../../api/exchange-api";
import { ExchangeRow } from "../exchange-row/exchange-row";
import { MODE_TEXT, TYPE_TEXT } from "../offer-form/health-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { speciesLinesOr } from "@/shared/species-name/species-name.lines";
import table from "../../swap.de.json";
import { FriendOffersSkeleton } from "./friend-offers.skeleton";
import { Filters } from "./filters/filters";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** The species of an offer as a sentence names it: German name, else the scientific name, else "unbekannt" (P-08). */
export const offerTitle = (o: ExchangeOffer): string =>
  o.speciesGerman ?? o.speciesLatin ?? t("card.unknownSpecies");

/** The title and the meta line of an offer's species, as its row and its page show them (SG-TYPE-08, issue 2175). */
export const offerLines = (o: ExchangeOffer, ...extras: string[]) =>
  speciesLinesOr(t("card.unknownSpecies"), o.speciesLatin, o.speciesGerman, ...extras);

/**
 * The one reason the offer concerns the keeper (issue 2050): "Auf deiner Wunschliste" implies "Fehlt dir", so it stands alone; the
 * plain "Fehlt dir" stays for a species the keeper lacks without wishing for it. `null` when the offer concerns neither.
 */
export const offerReason = (o: Pick<ExchangeOffer, "onWishlist" | "lack">): string | null =>
  o.onWishlist ? t("card.reasonWishlist") : o.lack === true ? t("friends.reasonLack") : null;

/** "Dr Seed Zwei · Pflanze · Tauschen · Auf deiner Wunschliste": the giver, the kind, the mode and the reason (SG-LIST-03). */
export const friendOfferMeta = (o: ExchangeOffer): string =>
  [o.ownerName ?? t("friends.someone"), TYPE_TEXT[o.type], MODE_TEXT[o.mode], offerReason(o)]
    .filter((part) => part !== null)
    .join(" · ");

function Offers(props: { data: FriendOffersData }) {
  const size = useRowPageSize();
  const { data } = props;
  if (data.offers.length === 0)
    return (
      <EmptySection
        text={t("friends.none")}
        action={{ label: t("friends.addFriend"), href: `${PATHS.friends}?sheet=add` }}
      />
    );
  return (
    <ScrollEntries
      items={data.offers}
      pageSize={size}
      label={t("friends.title")}
      getKey={(o) => o.offerId}
      listClassName={OBJECT_GROUP}
      renderItem={(o) => (
        <ExchangeRow
          to={exchangeEntryAddress("friend-offers", o.offerId)}
          {...offerLines(o, friendOfferMeta(o))}
          trailing={
            o.requested ? <Badge variant="outline">{t("friends.requested")}</Badge> : undefined
          }
        />
      )}
    />
  );
}

/**
 * The open offers of friends (US-SOZ-09, US-QS-32): one flat row for each with the species, the giver, the kind, the mode and
 * the one reason it concerns the keeper; a requested offer says so as the row's one trailing element. Filters by kind
 * ("Angebotsform") and "you lack it". The row opens the page of the offer, where "Pflanze anfragen" starts the request. Without
 * offers the section says what to do next (P-09).
 */
export function FriendOffers(props: { api: string; token: Token }) {
  const { api, token } = props;
  const [filters, setFilters] = useState<ExchangeFilters>(NO_FILTERS);
  const key = friendOffersKey(filters);
  const load = useCallback((tk: string) => loadFriendOffers(api, tk, filters), [api, filters]);
  return (
    <section aria-labelledby="friend-offers-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Stack fill>
        <h2 id="friend-offers-title" className="sr-only">
          {t("friends.title")}
        </h2>
        <Filters value={filters} onChange={setFilters} />
        <LoadFrame
          queryKey={key}
          token={token}
          load={load}
          loadingText={t("friends.loading")}
          loadingFallback={<FriendOffersSkeleton label={t("friends.loading")} />}
        >
          {(data: FriendOffersData) => <Offers data={data} />}
        </LoadFrame>
      </Stack>
    </section>
  );
}
