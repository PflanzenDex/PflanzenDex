import { useCallback, useMemo } from "react";
import { measurementPhotoPath, type MeasurementRow } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { OBJECT_GROUP, ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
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

/** The room of a thumbnail (56 px), kept empty in a row without a photo when other rows of the list have one. */
const THUMBNAIL_BOX = "size-[56px]";

/**
 * The thumbnail of a reading with a photo: the picture is asked once the row is near the viewport, the box is there at once
 * (SG-PHOTO-01, NFR-12). Only a reading with a photo renders it, so only such a row watches its box and asks for a picture.
 */
function ReadingThumbnail(props: {
  measurementId: string;
  photo: string;
  access: PhotoAccess;
  specimenId: string;
}) {
  const { measurementId, photo, access, specimenId } = props;
  const path = measurementPhotoPath({ specimenId, measurementId, photo });
  const [ref, src] = useObjectPhoto(access, path);
  return (
    <div ref={ref} data-thumbnail="">
      <Thumbnail src={src} alt="" />
    </div>
  );
}

/**
 * One reading: value and date as the title, the condition (and the note) as the meta line, and the 56 px thumbnail of its
 * photo where it has one (SG-LIST-03, SG-LIST-04). The row opens nothing yet, so it is plain content: no chevron (SG-TOUCH-02)
 * and no photo form per row; the photo is added from the reading itself (F-0205, a later step). With photos in the list, a row
 * without one keeps the room of the thumbnail empty, so every title starts at the same edge; without any photo the rows are
 * plain rows of a list and keep no room.
 */
function ReadingRow(props: {
  row: MeasurementRow;
  access: PhotoAccess;
  specimenId: string;
  withPhotos: boolean;
}) {
  const { row, withPhotos } = props;
  const leading = !withPhotos ? undefined : row.photo ? (
    <ReadingThumbnail
      measurementId={row.id}
      photo={row.photo}
      access={props.access}
      specimenId={props.specimenId}
    />
  ) : (
    <span data-thumbnail-space="" aria-hidden="true" className={THUMBNAIL_BOX} />
  );
  return (
    <GroupedRow
      bare
      variant={withPhotos ? "object" : "list"}
      leading={leading}
      title={`${valueText(row.value)} · ${dateText(row.date)}`}
      meta={[QUALITY_NAME[row.quality], row.note].filter(Boolean).join(" · ")}
    />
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
      {(view) => {
        // Photos in the list: every row keeps the room of a thumbnail, and the hairline starts after it (SG-LIST-03).
        const withPhotos = view.measurements.some((m) => m.photo !== null);
        return (
          <div className="grid min-w-0 gap-4">
            <GrowthLines growth={view.growth} />
            <GrowthChart measurements={view.measurements} />
            <GroupedList label={t("readings")} free>
              <ScrollEntries
                items={view.measurements}
                pageSize={PAGE_SIZE}
                label={t("readings.list")}
                listClassName={withPhotos ? OBJECT_GROUP : ROW_GROUP}
                getKey={(m) => m.id}
                renderItem={(m) => (
                  <ReadingRow
                    row={m}
                    access={access}
                    specimenId={specimenId}
                    withPhotos={withPhotos}
                  />
                )}
              />
            </GroupedList>
          </div>
        );
      }}
    </LoadFrame>
  );
}
