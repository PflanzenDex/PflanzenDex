import { useCallback } from "react";
import type { HistoryEntry } from "@pflanzendex/core";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { currentTimeZone } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadHistory } from "../../api/swaps-api";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { exchangeEntryAddress } from "@/shared/patterns/navigation/navigation/friends-address";
import { ExchangeRow } from "../exchange-row/exchange-row";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { speciesLinesOr } from "@/shared/species-name/species-name.lines";
import table from "../../swap.de.json";
import { SwapHistorySkeleton } from "./swap-history.skeleton";

const t = texts(table);

const KEY = ["swap", "history"] as const;
type Token = () => Promise<string | undefined>;

/** The date as the keeper's local calendar date (NFR-08), not the UTC date of the instant. */
const dayText = (iso: string): string =>
  new Intl.DateTimeFormat("de-DE", { timeZone: currentTimeZone(), dateStyle: "medium" }).format(
    new Date(iso),
  );

/**
 * The line of an entry worded from its outcome (US-SOZ-13, SG-COPY-03): only a handover says a plant changed hands; a
 * declined, withdrawn or broken-off swap says what happened to the request. It replaces the status badge.
 */
export function outcomeLine(e: Pick<HistoryEntry, "status" | "direction">, who: string): string {
  switch (e.status) {
    case "handed_over":
      return t(
        e.direction === "given" ? "history.handedOver.given" : "history.handedOver.received",
        { who },
      );
    case "declined":
      return t(e.direction === "given" ? "history.declined.given" : "history.declined.received", {
        who,
      });
    case "withdrawn":
      return t(e.direction === "given" ? "history.withdrawn.given" : "history.withdrawn.received", {
        who,
      });
    case "canceled":
      return t("history.canceled", { who });
    default:
      return t("history.open", { who });
  }
}

/** "Übergeben an Dr Seed Zwei · 12.11.2026": the outcome with the friend and the day (SG-LIST-03, #2050). */
const historyMeta = (e: HistoryEntry): string =>
  `${outcomeLine(e, e.friend ?? t("history.someone"))} · ${dayText(e.date)}`;

/**
 * The swap history (US-SOZ-13): completed and ended swaps with date, species and the outcome with the friend. The
 * friend is the name stored at the request, so the history stays after the friendship ended. Nothing disappears (P-10);
 * without entries the section says what it is for (P-09).
 */
export function SwapHistory(props: { api: string; token: Token }) {
  const { api, token } = props;
  const size = useRowPageSize();
  const load = useCallback((t: string) => loadHistory(api, t), [api]);
  return (
    <section aria-labelledby="swap-history-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Stack fill>
        <h2 id="swap-history-title" className="sr-only">
          {t("history.title")}
        </h2>
        <LoadFrame
          queryKey={KEY}
          token={token}
          load={load}
          loadingText={t("history.loading")}
          loadingFallback={<SwapHistorySkeleton label={t("history.loading")} />}
        >
          {(data: { entries: readonly HistoryEntry[] }) =>
            data.entries.length === 0 ? (
              <EmptySection text={t("history.none")} />
            ) : (
              <ScrollEntries
                items={data.entries}
                pageSize={size}
                label={t("history.title")}
                getKey={(e) => e.swapId}
                listClassName={OBJECT_GROUP}
                renderItem={(e) => (
                  <ExchangeRow
                    to={exchangeEntryAddress("requests", e.swapId)}
                    {...speciesLinesOr(
                      t("history.speciesUnknown"),
                      e.speciesLatin,
                      e.speciesGerman,
                      historyMeta(e),
                    )}
                  />
                )}
              />
            )
          }
        </LoadFrame>
      </Stack>
    </section>
  );
}
