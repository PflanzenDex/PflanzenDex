import { useCallback, useMemo } from "react";
import type { MeasurementRow } from "@pflanzendex/core";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { ROW_GROUP } from "@/shared/lists/grouped-list/row-classes";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadMeasurementView } from "../../shared/api/measurements-api";
import { MeasurementPhoto } from "../../measure/measurement-header/measurement-photo";
import { QUALITY_NAME, dateText, valueText } from "../../shared/text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./plant-history.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** Entries per page (starting value, assumption): the layer shows a few whole entries, a photo is the tall part. */
const PAGE_SIZE = 3;

function Entry(props: {
  row: MeasurementRow;
  access: { api: string; token: Token; specimenId: string };
}) {
  const { row } = props;
  return (
    // A row of the group of the list, not a card of its own (SG-SHAPE-03).
    <div className="min-w-0 px-4 py-3 [overflow-wrap:anywhere]">
      <TextPair>
        {/* The value titles the entry; its date and its quality stand under it, with no " · " (issue 2200). */}
        <p className="font-semibold">{valueText(row.value)}</p>
        <p className="text-muted-foreground">{dateText(row.date)}</p>
        <p className="text-muted-foreground">{QUALITY_NAME[row.quality]}</p>
        {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
        {row.photo ? (
          <MeasurementPhoto
            {...props.access}
            measurementId={row.id}
            photo={row.photo}
            date={row.date}
            compact
          />
        ) : null}
      </TextPair>
    </div>
  );
}

/**
 * "Verlauf" of the plant layer (US-QS-23): the measurements with their photos, newest first (the server sorts), as
 * one scrolling list. Without a measurement the tab says what to do next (P-09).
 */
export function PlantHistory(props: {
  api: string;
  token: Token;
  specimenId: string;
  /** Leaves the layer and opens the measuring. */
  onMeasure?: () => void;
  /** Entries per page; smaller when a switch sits above the list (US-WAC-07). */
  pageSize?: number;
}) {
  const { api, token, specimenId } = props;
  const key = useMemo(() => ["care", "measurements", specimenId], [specimenId]);
  const load = useCallback(
    (t: string) => loadMeasurementView(api, t, specimenId),
    [api, specimenId],
  );
  const loading = t("loading");
  return (
    <LoadFrame
      queryKey={key}
      token={token}
      load={load}
      loadingText={loading}
      // The entry rows of the chunk fallback before it (`PlantSlotSkeleton`), so nothing jumps between the two (issue 1697).
      loadingFallback={
        <SkeletonGroup label={loading}>
          <GroupedRowSkeleton rows={2} lines={3} />
        </SkeletonGroup>
      }
      skeletonAtOnce
      empty={{
        isEmpty: (view) => view.measurements.length === 0,
        title: t("empty.line"),
        // An empty part of the history, not a page: one line and one tinted action (US-QS-32, SG-STATE-01).
        section: true,
        ...(props.onMeasure
          ? { action: { label: t("empty.action"), onClick: props.onMeasure } }
          : {}),
      }}
    >
      {(view) => (
        <ScrollEntries
          items={view.measurements}
          pageSize={props.pageSize ?? PAGE_SIZE}
          label={t("pager")}
          getKey={(m) => m.id}
          listClassName={ROW_GROUP}
          renderItem={(m) => <Entry row={m} access={{ api, token, specimenId }} />}
        />
      )}
    </LoadFrame>
  );
}
