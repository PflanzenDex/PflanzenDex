import { useCallback, useMemo } from "react";
import { measurementPhotoPath, type MeasurementRow } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { Thumbnail } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { loadMeasurementView } from "../../shared/api/measurements-api";
import { QUALITY_NAME, dateText, valueText } from "../../shared/text";
import { GrowthChart } from "../../measure/measurement-header/growth-chart";
import { GrowthLines } from "../plant-growth/growth-frame/growth-frame";
import { PlantGrowthPageSkeleton } from "./plant-growth-page.skeleton";
import table from "./plant-growth-page.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** Readings asked for in one step of the list (starting value, assumption): the page holds them all and scrolls as one. */
const PAGE_SIZE = 20;

/**
 * One reading: value and date as the title, the condition (and the note) as the meta line, and the 56 px thumbnail of its
 * photo where it has one (SG-LIST-03, SG-LIST-04). The row opens nothing yet, so it is plain content: no chevron (SG-TOUCH-02)
 * and no photo form per row; the photo is added from the reading itself (F-0205, a later step).
 */
function ReadingRow(props: { row: MeasurementRow; access: PhotoAccess; specimenId: string }) {
  const { row, access, specimenId } = props;
  const path = row.photo
    ? measurementPhotoPath({ specimenId, measurementId: row.id, photo: row.photo })
    : undefined;
  const [ref, src] = useObjectPhoto(row.photo ? access : undefined, path);
  return (
    <div ref={ref}>
      <GroupedRow
        bare
        variant="object"
        {...(row.photo
          ? {
              leading: (
                <span data-thumbnail="">
                  <Thumbnail src={src} alt="" />
                </span>
              ),
            }
          : {})}
        title={`${valueText(row.value)} · ${dateText(row.date)}`}
        meta={[QUALITY_NAME[row.quality], row.note].filter(Boolean).join(" · ")}
      />
    </div>
  );
}

/**
 * The page "Verlauf" of one plant (US-QS-32, F-0204, Q-130): the growth line ("Wachstum: …", unknown before 90 days between two
 * readings, Q-34), the curve with its axes and the readings, newest first. It is the one history view of the plant: "Überblick"
 * and "Verlauf" open it, the page holds no second "Verlauf". Without a reading it says so and offers the first one (P-09).
 */
export function PlantGrowthPage(props: {
  api: string;
  token: Token;
  specimenId: string;
  /** Opens the measuring, from the empty page. */
  onMeasure?: () => void;
}) {
  const { api, token, specimenId } = props;
  const key = useMemo(() => ["care", "measurements", specimenId], [specimenId]);
  const load = useCallback(
    (accessToken: string) => loadMeasurementView(api, accessToken, specimenId),
    [api, specimenId],
  );
  const access = useMemo<PhotoAccess>(() => ({ api, token }), [api, token]);
  const loading = t("loading");
  return (
    <LoadFrame
      queryKey={key}
      token={token}
      load={load}
      loadingText={loading}
      loadingFallback={<PlantGrowthPageSkeleton label={loading} />}
      empty={{
        isEmpty: (view) => view.measurements.length === 0,
        title: t("empty.line"),
        section: true,
        ...(props.onMeasure
          ? { action: { label: t("empty.action"), onClick: props.onMeasure } }
          : {}),
      }}
    >
      {(view) => (
        <div className="grid min-w-0 gap-4">
          <GrowthLines growth={view.growth} />
          <GrowthChart measurements={view.measurements} />
          <GroupedList label={t("readings")} free>
            <ScrollEntries
              items={view.measurements}
              pageSize={PAGE_SIZE}
              label={t("readings.list")}
              listClassName={OBJECT_GROUP}
              getKey={(m) => m.id}
              renderItem={(m) => <ReadingRow row={m} access={access} specimenId={specimenId} />}
            />
          </GroupedList>
        </div>
      )}
    </LoadFrame>
  );
}
