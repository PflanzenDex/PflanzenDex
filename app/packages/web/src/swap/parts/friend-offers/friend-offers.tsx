import { useCallback, useEffect, useMemo, useState } from "react";
import { CARE_PHASE_DORMANCY, type ExchangeOffer } from "@pflanzendex/core";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { errorText } from "@/shared/lib/error-text";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { appendKey, useInvalidate, useWriteAction } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import {
  loadFriendOffers,
  requestOffer,
  type ExchangeFilters,
  type FriendOffersData,
  type RequestInput,
} from "../../api/exchange-api";
import { useCardPageSize } from "@/shared/patterns/responsive/entry-list/card-page-size";
import { healthText, MODE_TEXT, TYPE_TEXT } from "../offer-form/health-text";
import { RequestForm } from "./request-form/request-form";
import { useRequestFocus } from "./request-form/use-request-focus";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";
import { FriendOffersSkeleton } from "./friend-offers.skeleton";
import { Filters } from "./filters/filters";

const t = texts(table);

type Token = () => Promise<string | undefined>;

const title = (o: ExchangeOffer): string => o.speciesGerman ?? o.speciesLatin ?? "Art unbekannt";

function Card(props: {
  o: ExchangeOffer;
  open: boolean;
  data: FriendOffersData;
  busy: boolean;
  onOpen: () => void;
  onCancel: () => void;
  onSend: (input: RequestInput) => void;
}) {
  const { o } = props;
  const { opener, badge, onSend, onCancel } = useRequestFocus(props, o.requested);
  return (
    <div className="grid min-w-0 gap-1 break-words rounded-lg border border-border p-3">
      <span className="font-semibold">{title(o)}</span>
      {o.speciesLatin && o.speciesGerman && (
        <span className="text-sm italic">{o.speciesLatin}</span>
      )}
      <span className="text-sm">
        {metaParts(
          `${o.ownerName ?? t("friends.someone")} · ${TYPE_TEXT[o.type]} · ${MODE_TEXT[o.mode]}`,
        )}
      </span>
      {o.wish && <span className="text-sm">{t("card.wish", { wish: o.wish })}</span>}
      {o.note && <span className="text-sm">{t("card.note", { note: o.note })}</span>}
      <span className="text-sm text-muted-foreground">{healthText(o.health)}</span>
      {o.phase === CARE_PHASE_DORMANCY && (
        <span className="text-sm text-muted-foreground">{t("card.dormancy")}</span>
      )}
      <span className="mt-1 flex flex-wrap items-center gap-2">
        {o.lack === true && <Badge variant="default">{t("friends.lack")}</Badge>}
        {o.onWishlist && <Badge variant="outline">{t("friends.onWishlist")}</Badge>}
        {o.requested && <Badge {...badge}>{t("friends.requested")}</Badge>}
      </span>
      {!o.requested && !props.open && (
        <div className="mt-1">
          <Button
            ref={opener}
            type="button"
            size="touch"
            variant="tinted"
            aria-label={t("friends.request", { title: title(o) })}
            onClick={props.onOpen}
          >
            {t("friends.requestButton")}
          </Button>
        </div>
      )}
      {!o.requested && props.open && (
        <RequestForm
          offer={o}
          title={title(o)}
          choices={props.data.counterChoices}
          busy={props.busy}
          onSend={onSend}
          onCancel={onCancel}
        />
      )}
    </div>
  );
}

function Offers(props: {
  data: FriendOffersData;
  api: string;
  token: Token;
  onRequested: () => void;
}) {
  const { data, api } = props;
  const size = useCardPageSize();
  const [openId, setOpenId] = useState<string | null>(null);
  const write = useWriteAction(props.token, props.onRequested);
  useEffect(() => {
    if (write.message) setOpenId(null);
  }, [write.message]);
  if (data.offers.length === 0)
    return (
      <EmptySection
        text={t("friends.none")}
        action={{ label: t("friends.addFriend"), href: `${PATHS.friends}?sheet=add` }}
      />
    );
  return (
    <>
      {write.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {write.message}
        </p>
      )}
      {write.error && (
        <p role="alert" className="rounded-lg border border-destructive p-3 text-destructive">
          {errorText(write.error.code)}
          <RefusalClose error={write.error} />
        </p>
      )}
      <ScrollEntries
        items={data.offers}
        pageSize={size}
        label={t("friends.title")}
        getKey={(o) => o.offerId}
        renderItem={(o) => (
          <Card
            o={o}
            data={data}
            open={openId === o.offerId}
            busy={write.running}
            onOpen={() => setOpenId(o.offerId)}
            onCancel={() => setOpenId(null)}
            onSend={(input) =>
              void write.run(
                (t, opts) => requestOffer({ api, token: t }, o.offerId, input, opts),
                t("friends.sent", { title: title(o) }),
                // A create (a request is added to the offer): the operation only, the counter-offer is the body (US-QS-03).
                appendKey("offer", o.offerId, "request"),
              )
            }
          />
        )}
      />
    </>
  );
}

/**
 * The open offers of friends (US-SOZ-09): species, giver, type, mode, health details, the chip "you lack it" and a hint
 * when the species is on my wishlist (the list itself is never transmitted, FR-WUN-07). Filters by type and "you lack
 * it". "Anfragen" opens the request: for a swap with an own shared specimen as counter-offer or free text, or left
 * open. Without offers the section says what to do next (P-09).
 */
export function FriendOffers(props: { api: string; token: Token }) {
  const { api, token } = props;
  const [filters, setFilters] = useState<ExchangeFilters>({ type: "", lack: false });
  const key = useMemo(() => ["swap", "friend-offers", filters.type, filters.lack], [filters]);
  const reload = useInvalidate(key);
  const load = useCallback((t: string) => loadFriendOffers(api, t, filters), [api, filters]);
  return (
    <section
      aria-labelledby="friend-offers-title"
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3"
    >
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
        {(data: FriendOffersData) => (
          <Offers data={data} api={api} token={token} onRequested={reload} />
        )}
      </LoadFrame>
    </section>
  );
}
