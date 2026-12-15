import { useCallback } from "react";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";
import type { OfferView } from "@pflanzendex/core";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import {
  LayerHost,
  LayerSheet,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { dropPageParts, PAGE_PARAM } from "@/shared/patterns/responsive/entry-list/paging/address";
import { Button } from "@/shared/ui/button";
import { useSay } from "@/shared/platform/announcer/use-say";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { errorText } from "@/shared/lib/error-text";
import { entityKey, useInvalidate, useWriteAction } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadExchange, withdrawOffer, type ExchangeData } from "../../api/offers-api";
import { SwapRequests } from "../../parts/swap-requests/swap-requests";
import { FriendOffers } from "../../parts/friend-offers/friend-offers";
import { SwapHistory } from "../../parts/swap-history/swap-history";
import { OfferForm } from "../../parts/offer-form/offer-form";
import { OfferList } from "../../parts/offer-list/offer-list";
import { ExchangeSkeleton } from "./exchange.skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";

const t = texts(table);

const KEY = ["swap", "offers"] as const;
type Token = () => Promise<string | undefined>;

const OFFER_LAYER = "offer";
// The part "friends" lists the offers of friends: a page part, not the core sharing value of the same word.
const PART_FRIENDS = "friends";
const PART_VALUES = ["mine", PART_FRIENDS, "requests", "history"] as const;
type Part = (typeof PART_VALUES)[number];
const isPart = (v: string | null): v is Part => PART_VALUES.some((p) => p === v);

/** The part of the exchange from the address (`part=`); choosing one starts its list at the first entry (the parts share `from`). */
function usePart(): [Part, (value: Part) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get("part");
  const part: Part = isPart(raw) ? raw : "mine";
  // A changed part starts at its first entry: the parts share the address part `from`; `rfrom` and `sfrom` go with it,
  // as `rpage` and `spage` did.
  const choose = (value: Part) => {
    const next = new URLSearchParams(params);
    dropPageParts(next, PAGE_PARAM, "rfrom", "sfrom");
    if (value === "mine") next.delete("part");
    else next.set("part", value);
    setParams(next, { replace: true });
  };
  return [part, choose];
}

/**
 * The "+" in the bar (SG-HEAD-05, Q-71): named after what it does, "Zum Tausch anbieten". It opens the layer `?sheet=offer` that
 * the loaded page holds, and it is the same step as the one of the empty list.
 */
function OfferAction() {
  const layer = useLayer(OFFER_LAYER);
  return (
    <Button
      type="button"
      size="icon"
      aria-label={t("exchange.offer")}
      aria-haspopup="dialog"
      onClick={(event) => layer.openLayer(event.currentTarget)}
    >
      <Plus aria-hidden="true" className="size-5" />
    </Button>
  );
}

function Body(props: { data: ExchangeData; api: string; token: Token; onWritten: () => void }) {
  const { api } = props;
  const withdraw = useWriteAction(props.token, props.onWritten);
  const layer = useLayer(OFFER_LAYER);
  const say = useSay();
  const [part, choose] = usePart();
  return (
    // The part's list takes the free height of the page, page by page (US-QS-20, issue 1157).
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {withdraw.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {withdraw.message}
        </p>
      )}
      {withdraw.error && (
        <p role="alert" className="rounded-lg border border-destructive p-3 text-destructive">
          {errorText(withdraw.error.code)}
          <RefusalClose error={withdraw.error} />
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          label={t("exchange.parts")}
          options={PART_VALUES.map((value) => ({ value, label: t(`exchange.part.${value}`) }))}
          value={part}
          onChange={choose}
        />
      </div>
      {part === "mine" && (
        <OfferList
          offers={props.data.offers}
          busy={withdraw.running}
          onOffer={(button) => layer.openLayer(button)}
          onWithdraw={(o: OfferView) =>
            void withdraw.run(
              (t, opts) => withdrawOffer(api, t, o.id, opts),
              t("exchange.withdrawn", { name: o.specimenName ?? t("exchange.plant") }),
              entityKey("offer", o.id, "withdraw"),
            )
          }
        />
      )}
      {part === "requests" && <SwapRequests api={api} token={props.token} />}
      {part === PART_FRIENDS && <FriendOffers api={api} token={props.token} />}
      {part === "history" && <SwapHistory api={api} token={props.token} />}
      <LayerSheet id={OFFER_LAYER} title={t("exchange.offer")}>
        <OfferForm
          api={api}
          token={props.token}
          specimens={props.data.specimens}
          onChanged={props.onWritten}
          onCreated={(message) => {
            layer.closeLayer();
            say(message);
          }}
        />
      </LayerSheet>
    </div>
  );
}

/**
 * The exchange (US-SOZ-08, US-QS-20, ADR 0012): my offers on a page of the list, the dialog to offer a specimen for
 * swapping or giving away in the layer `?sheet=offer`, and the other parts (offers of friends, requests, history,
 * US-SOZ-09 to US-SOZ-13) one at a time behind a switch, each paged. Private by default: nothing is offered without the
 * sharing of the specimen (P-05), and there are no rankings (FR-SOZ-11).
 */
export function ExchangePage(props: { api: string; token: Token }) {
  const { api, token } = props;
  const reload = useInvalidate(KEY);
  const load = useCallback((t: string) => loadExchange(api, t), [api]);
  return (
    // One screen (US-QS-15, issue 1157): the frame fills the window and the lists page by the free height.
    <LayerHost className="min-h-0">
      <FullView
        headingId="exchange-title"
        title={t("exchange.title")}
        back={{ label: t("exchange.back"), to: "/friends" }}
        actions={[<OfferAction key="offer" />]}
      >
        <div>
          <Button asChild variant="plain" size="touch" className="w-auto">
            <Link to="/friends/match">{t("exchange.match")}</Link>
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{t("exchange.privacy")}</p>
        <LoadFrame
          queryKey={KEY}
          token={token}
          load={load}
          loadingText={t("exchange.loading")}
          loadingFallback={<ExchangeSkeleton label={t("exchange.loading")} />}
        >
          {(data: ExchangeData) => <Body data={data} api={api} token={token} onWritten={reload} />}
        </LoadFrame>
      </FullView>
    </LayerHost>
  );
}
