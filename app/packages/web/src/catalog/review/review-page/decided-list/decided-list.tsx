import type { DecidedList as Decided, ReviewList } from "@pflanzendex/core";
import { useCallback } from "react";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { DECIDED_KEY } from "../../review-case/case-decided/case-decided";
import { loadDecided } from "../../review-api";
import { batchMeta, decidedMeta, isBatch } from "../../review-text";
import { CaseRows, type CaseRowItem } from "../../review-row/review-row";
import table from "../review-page.de.json";

const t = texts(table);

/** The rows of "Entschieden", newest first: the decided cases of the server and the approved operator batches (US-BES-10, Q-160). */
export function decidedRows(decided: Decided, list: ReviewList): CaseRowItem[] {
  const known = new Set(decided.entries.map((e) => e.id));
  const rows = [
    ...decided.entries.map((e) => ({
      at: Date.parse(e.decidedAt),
      item: { id: e.id, name: e.latinName, meta: decidedMeta(e) },
    })),
    // A batch is approved when it is created: the day the row names is the day of its creation, not a decision of today.
    ...list.entries
      .filter((e) => isBatch(e) && !known.has(e.reviewCase.id))
      .map((e) => ({
        at: Date.parse(e.reviewCase.createdAt),
        item: { id: e.reviewCase.id, name: e.species?.latinName, meta: batchMeta(e) },
      })),
  ];
  return rows.sort((a, b) => b.at - a.at).map((row) => row.item);
}

/**
 * "Entschieden" of the Prüfliste: every decided case, whoever decided it. It reads the decided cases of the server beside the
 * list that is loaded already. A list cut at the server's limit says so (P-10); an empty one names what it would hold (P-09).
 */
export function DecidedList(props: {
  api: string;
  token: () => Promise<string | undefined>;
  list: ReviewList;
  onOpen: () => void;
}) {
  const { api, list } = props;
  const load = useCallback((token: string) => loadDecided(api, token), [api]);
  return (
    <LoadFrame
      queryKey={DECIDED_KEY}
      token={props.token}
      load={load}
      loadingText={t("decided.loading")}
      loadingFallback={
        <SkeletonGroup label={t("decided.loading")}>
          <ObjectRowsSkeleton rows={4} />
        </SkeletonGroup>
      }
    >
      {(decided: Decided) => {
        const items = decidedRows(decided, list);
        if (items.length === 0)
          return (
            <EmptyState
              level={2}
              title={t("empty.decided.title")}
              description={t("empty.decided.text")}
              action={{ label: t("empty.decided.action"), onClick: props.onOpen }}
            />
          );
        return (
          <>
            <CaseRows items={items} label={t("list.decided")} resetKey="decided" />
            {decided.more && (
              <p className="m-0 text-sm text-muted-foreground">
                {t("decided.more", { count: decided.entries.length })}
              </p>
            )}
          </>
        );
      }}
    </LoadFrame>
  );
}
