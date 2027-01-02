import { useCallback } from "react";
import type { OfferView } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button.with-write";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { entityKey, useInvalidate, useWriteAction } from "../../../shared/data";
import { loadExchange, OFFERS_KEY, withdrawOffer } from "../../api/offers-api";
import { MODE_TEXT, OFFER_STATUS_TEXT, TYPE_TEXT } from "../../parts/offer-form/health-text";
import { OfferFacts } from "../../parts/offer-facts/offer-facts";
import { WriteNotice } from "../../parts/write-notice/write-notice";
import { EntryPage, listAddress } from "../entry-page/entry-page";
import table from "../../swap.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

function OfferBody(props: { offer: OfferView; api: string; token: Token; onWritten: () => void }) {
  const { offer: o } = props;
  const write = useWriteAction(props.token, props.onWritten);
  const active = o.status === "open" || o.status === "reserved";
  return (
    <div className="min-w-0 break-words">
      <Stack dense>
        <WriteNotice message={write.message} error={write.error} />
        <span className="flex">
          <Badge variant={active ? "default" : "outline"}>{OFFER_STATUS_TEXT[o.status]}</Badge>
        </span>
        <span className="text-sm">{metaParts(`${TYPE_TEXT[o.type]} · ${MODE_TEXT[o.mode]}`)}</span>
        <OfferFacts offer={o} />
        {active && (
          <span className="flex">
            <Button
              type="button"
              variant="plain"
              size="touch"
              writing={write.running}
              onClick={() =>
                void write.run(
                  (tk, opts) => withdrawOffer(props.api, tk, o.id, opts),
                  t("exchange.withdrawn", { name: o.specimenName ?? t("exchange.plant") }),
                  entityKey("offer", o.id, "withdraw"),
                )
              }
            >
              {t("offers.withdrawButton")}
            </Button>
          </span>
        )}
      </Stack>
    </div>
  );
}

/**
 * One of my offers as a pushed page below the exchange (`/friends/exchange/offers/<id>`, US-SOZ-08, US-QS-32, issue 2050): its state,
 * kind and mode, the wish, the note, the health details and, while it is open or reserved, the one step "Angebot zurückziehen".
 * Withdrawn and handed-over offers stay readable (P-10).
 */
export function OfferPage(props: { api: string; token: Token; offerId: string }) {
  const { api, token, offerId } = props;
  const reload = useInvalidate(OFFERS_KEY);
  const load = useCallback((tk: string) => loadExchange(api, tk), [api]);
  return (
    <EntryPage
      queryKey={OFFERS_KEY}
      token={token}
      load={load}
      find={(data) => data.offers.find((o) => o.id === offerId)}
      kind={t("entry.offer")}
      title={(o) => o.specimenName ?? t("offers.plantUnknown")}
      back={() => listAddress(null)}
    >
      {(o) => <OfferBody offer={o} api={api} token={token} onWritten={reload} />}
    </EntryPage>
  );
}
