import type { OfferView } from "@pflanzendex/core";
import { Users } from "lucide-react";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { exchangeEntryAddress } from "@/shared/patterns/navigation/navigation/friends-address";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { useRequest } from "../../../shared/data";
import { loadOfferPhotos } from "../../api/own-photos-api";
import { ExchangeRow } from "../exchange-row/exchange-row";
import { MODE_TEXT, OFFER_STATUS_TEXT, TYPE_TEXT } from "../offer-form/health-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../swap.de.json";

const t = texts(table);

const PHOTOS_KEY = ["swap", "offer-photos"] as const;

/** The state of an offer as the meta line says it (US-SOZ-08): "Steckling · Tauschen · Offen" (#2050). */
export const ownOfferMeta = (o: Pick<OfferView, "type" | "mode" | "status">): string =>
  `${TYPE_TEXT[o.type]} · ${MODE_TEXT[o.mode]} · ${OFFER_STATUS_TEXT[o.status]}`;

/**
 * My offers (US-SOZ-08, US-QS-32): one flat row for each, the newest own photo of the plant, the plant's name, one meta line
 * with kind, mode and state, and the chevron. The row opens the page of the offer, where it can be withdrawn; withdrawn and
 * handed-over offers stay in the list (P-10). Without offers the section says what to do next (P-09).
 */
export function OfferList(props: {
  offers: readonly OfferView[];
  access: PhotoAccess;
  /** Opens the layer to offer a plant; the empty list carries it as its one step (P-09, #2012). */
  onOffer: (opener: HTMLElement) => void;
}) {
  const size = useRowPageSize();
  const { access } = props;
  const photos = useRequest({
    queryKey: PHOTOS_KEY,
    token: access.token,
    load: (token) => loadOfferPhotos(access.api, token),
    enabled: props.offers.length > 0,
  });
  return (
    <section aria-labelledby="offer-list-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Stack fill>
        <h2 id="offer-list-title" className="sr-only">
          {t("offers.title")}
        </h2>
        {props.offers.length === 0 ? (
          // The empty state of a page (SG-STATE-01, #2012) with its filled step: the bar has no "+" while the list is empty
          // (SG-LIST-02). The mark is the motif of friends and swapping (SG-ILLU-01).
          <EmptyState
            icon={Users}
            level={3}
            title={t("offers.none")}
            description={t("offers.noneDescription")}
            action={{
              label: t("exchange.offerAction"),
              onClick: (e) => props.onOffer(e.currentTarget),
            }}
          />
        ) : (
          <ScrollEntries
            items={props.offers}
            pageSize={size}
            label={t("offers.title")}
            getKey={(o) => o.id}
            listClassName={OBJECT_GROUP}
            renderItem={(o) => (
              <ExchangeRow
                to={exchangeEntryAddress("offers", o.id)}
                title={o.specimenName ?? t("offers.plantUnknown")}
                meta={ownOfferMeta(o)}
                photo={{ access, path: photos.value?.[o.specimenId] }}
              />
            )}
          />
        )}
      </Stack>
    </section>
  );
}
