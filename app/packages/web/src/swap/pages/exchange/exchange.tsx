import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { SectionSwipe } from "@/shared/patterns/elements/side-swipe/section-swipe/section-swipe";
import {
  LayerHost,
  LayerSheet,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { dropPageParts, PAGE_PARAM } from "@/shared/patterns/responsive/entry-list/paging/address";
import { Button } from "@/shared/ui/button";
import { useSay } from "@/shared/platform/announcer/use-say";
import {
  AddAction,
  ReportCount,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useInvalidate } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadExchange, OFFERS_KEY, type ExchangeData } from "../../api/offers-api";
import { SwapRequests } from "../../parts/swap-requests/swap-requests";
import { FriendOffers } from "../../parts/friend-offers/friend-offers";
import { SwapHistory } from "../../parts/swap-history/swap-history";
import { OfferForm } from "../../parts/offer-form/offer-form";
import { OfferList } from "../../parts/offer-list/offer-list";
import { ExchangeSkeleton } from "./exchange.skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../swap.de.json";

const t = texts(table);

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
 * The "+" in the bar (SG-HEAD-05): named after what it creates, "Angebot anlegen" (the offer; owner decision 2026-12-17 replaces Q-71). It opens the layer `?sheet=offer` that
 * the loaded page holds, and it is the same step as the one of the empty list. It waits inactive until the offers are there.
 */
function OfferAction({ ready }: { ready: boolean }) {
  const layer = useLayer(OFFER_LAYER);
  return (
    <AddAction
      label={t("exchange.offer")}
      opensDialog
      onAdd={ready ? (from) => layer.openLayer(from) : undefined}
    />
  );
}

/**
 * The actions of the bar. My empty list carries the one action in its empty state, so the bar has no "+" then (SG-LIST-02);
 * the other parts of the switch have no such step and keep it.
 */
function useOfferActions(count: number | null): PageActions | undefined {
  const [part] = usePart();
  if (part === "mine" && count === 0) return undefined;
  return [<OfferAction key="offer" ready={count !== null} />];
}

function Body(props: {
  data: ExchangeData;
  api: string;
  token: Token;
  onWritten: () => void;
  onCount: (count: number | null) => void;
}) {
  const { api } = props;
  const layer = useLayer(OFFER_LAYER);
  const say = useSay();
  const [part, choose] = usePart();
  return (
    // The part's list takes the free height of the page, page by page (US-QS-20, issue 1157).
    <Stack dense fill>
      <ReportCount count={props.data.offers.length} onChange={props.onCount} />
      <ControlRow>
        <SegmentedControl
          label={t("exchange.parts")}
          options={PART_VALUES.map((value) => ({ value, label: t(`exchange.part.${value}`) }))}
          value={part}
          onChange={choose}
        />
      </ControlRow>
      <SectionSwipe>
        {part === "mine" && (
          <OfferList
            offers={props.data.offers}
            access={{ api, token: props.token }}
            onOffer={(button) => layer.openLayer(button)}
          />
        )}
        {part === "requests" && <SwapRequests api={api} token={props.token} />}
        {part === PART_FRIENDS && <FriendOffers api={api} token={props.token} />}
        {part === "history" && <SwapHistory api={api} token={props.token} />}
      </SectionSwipe>
      <LayerSheet id={OFFER_LAYER} title={t("exchange.offerSheet")}>
        <OfferForm
          api={api}
          token={props.token}
          specimens={props.data.specimens}
          onChanged={props.onWritten}
          onCreated={(message, stays) => {
            if (stays) layer.closeLayer();
            say(message);
          }}
        />
      </LayerSheet>
    </Stack>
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
  const reload = useInvalidate(OFFERS_KEY);
  const load = useCallback((t: string) => loadExchange(api, t), [api]);
  // How many offers of mine there are; unknown while they load or after a failed load.
  const [count, setCount] = useState<number | null>(null);
  const actions = useOfferActions(count);
  return (
    // One screen (US-QS-15, issue 1157): the frame fills the window and the lists page by the free height.
    <LayerHost className="min-h-0">
      <FullView
        headingId="exchange-title"
        title={t("exchange.title")}
        back={{ label: t("exchange.back"), to: "/friends" }}
        {...(actions ? { actions } : {})}
      >
        <div>
          <Button asChild variant="plain" size="touch" className="w-auto">
            <Link to="/friends/match">{t("exchange.match")}</Link>
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{t("exchange.privacy")}</p>
        <LoadFrame
          queryKey={OFFERS_KEY}
          token={token}
          load={load}
          loadingText={t("exchange.loading")}
          loadingFallback={<ExchangeSkeleton label={t("exchange.loading")} />}
        >
          {(data: ExchangeData) => (
            <Body data={data} api={api} token={token} onWritten={reload} onCount={setCount} />
          )}
        </LoadFrame>
      </FullView>
    </LayerHost>
  );
}
