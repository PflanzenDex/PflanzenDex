import { useCallback } from "react";
import type { SwapOverview, SwapSide } from "@pflanzendex/core";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { exchangeEntryAddress } from "@/shared/patterns/navigation/navigation/friends-address";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { Badge } from "@/shared/ui/badge";
import { loadSwaps, SWAPS_KEY } from "../../api/swaps-api";
import { ExchangeRow } from "../exchange-row/exchange-row";
import { MODE_TEXT, TYPE_TEXT } from "../offer-form/health-text";
import { isWaiting, STATUS_TEXT, swapTitle, waitsForKeeper } from "./swap-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../swap.de.json";
import { SwapRequestsSkeleton } from "./swap-requests.skeleton";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** "Anfrage von Dr Seed Zwei · Steckling · Tauschen": who asks or is asked, the kind and the mode (SG-LIST-03, #2050). */
export const requestMeta = (s: SwapSide): string => {
  const who = s.otherName ?? t("swap.someone");
  return [
    t(s.role === "giver" ? "requests.from" : "requests.to", { who }),
    TYPE_TEXT[s.type],
    MODE_TEXT[s.mode],
  ].join(" · ");
};

/**
 * The requests that wait (Q-148): the requests for my offers and the ones I sent, those that wait for the keeper first. A
 * finished request (handed over, declined, withdrawn, canceled) belongs to the history.
 */
export function waitingRequests(data: SwapOverview): SwapSide[] {
  const waiting = [...data.received, ...data.sent].filter(isWaiting);
  return [...waiting.filter(waitsForKeeper), ...waiting.filter((s) => !waitsForKeeper(s))];
}

function Rows({ data }: { data: SwapOverview }) {
  const size = useRowPageSize();
  const rows = waitingRequests(data);
  if (rows.length === 0)
    return (
      <EmptySection
        text={t(
          data.received.length + data.sent.length === 0 ? "requests.none" : "requests.noneOpen",
        )}
      />
    );
  return (
    <ScrollEntries
      items={rows}
      pageSize={size}
      label={t("requests.title")}
      getKey={(s) => s.swapId}
      listClassName={OBJECT_GROUP}
      renderItem={(s) => (
        <ExchangeRow
          to={exchangeEntryAddress("requests", s.swapId)}
          title={swapTitle(s)}
          meta={requestMeta(s)}
          trailing={
            <Badge variant={waitsForKeeper(s) ? "default" : "outline"}>
              {STATUS_TEXT[s.status]}
            </Badge>
          }
        />
      )}
    />
  );
}

/**
 * The requests of the exchange (US-SOZ-10, US-QS-32): the requests for my offers and the ones I sent that still wait, one flat
 * row each with the state as its trailing element; the row opens the page of the request with its actions. Both sides see the
 * same state; finished requests stay in the history with the reason or the cause (P-10). Without a request the section says
 * so (P-09).
 */
export function SwapRequests(props: { api: string; token: Token }) {
  const { api, token } = props;
  const load = useCallback((tk: string) => loadSwaps(api, tk), [api]);
  return (
    <section aria-labelledby="swap-requests-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Stack fill>
        <h2 id="swap-requests-title" className="sr-only">
          {t("requests.title")}
        </h2>
        <LoadFrame
          queryKey={SWAPS_KEY}
          token={token}
          load={load}
          loadingText={t("requests.loading")}
          loadingFallback={<SwapRequestsSkeleton label={t("requests.loading")} />}
        >
          {(data: SwapOverview) => <Rows data={data} />}
        </LoadFrame>
      </Stack>
    </section>
  );
}
