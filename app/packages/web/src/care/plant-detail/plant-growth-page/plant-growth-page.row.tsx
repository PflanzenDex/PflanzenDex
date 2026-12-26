import { useLayoutEffect, useRef } from "react";
import { measurementPhotoPath, type MeasurementRow } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { cn } from "@/shared/lib/utils";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ROW } from "@/shared/lists/grouped-list/row-classes";
import { Thumbnail } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { RefusalAlert } from "../../shared/notices/notices";
import { QUALITY_NAME, dateText, valueText } from "../../shared/text";
import table from "./reading-edit/reading-edit.de.json";
import type { ReadingRemoval } from "./reading-edit/use-reading-removal";

const t = texts(table);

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
 * photo where it has one (SG-LIST-03, SG-LIST-04). The row opens the sheet of the reading with "Bearbeiten" and "Löschen"
 * (US-WAC-08, SG-TOUCH-02: the chevron says it); there is no photo form per row, the photo is added from the reading itself
 * (F-0205, a later step). With photos in the list, a row without one keeps the room of the thumbnail empty, so every title
 * starts at the same edge; without any photo the rows are plain rows of a list and keep no room.
 */
export function ReadingRow(props: {
  row: MeasurementRow;
  access: PhotoAccess;
  specimenId: string;
  withPhotos: boolean;
  /** Opens the sheet of the reading; `opener` is the row's button, where the focus returns on close. */
  onOpen: (row: MeasurementRow, opener: HTMLElement) => void;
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
      title={t("name", { value: valueText(row.value), date: dateText(row.date) })}
      meta={[QUALITY_NAME[row.quality], row.note].filter(Boolean).join(" · ")}
      haspopup="dialog"
      onClick={(event) => props.onOpen(row, event.currentTarget)}
    />
  );
}

/**
 * A deleted reading in its place for the undo window (SG-FEED-03, US-WAC-08): "Gelöscht · Rückgängig". A refused undo shows the
 * German text of its code in the row (P-10). When the sheet of this reading is open, the undo takes over its focus return
 * (`adopt`): the row it came from is gone by then.
 */
export function HeldReading(props: {
  row: MeasurementRow;
  removal: ReadingRemoval;
  adopt: (id: string, undo: HTMLElement) => void;
}) {
  const { row, removal, adopt } = props;
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const undo = wrap.current?.querySelector("button");
    if (undo) adopt(row.id, undo);
  }, [adopt, row.id]);
  const date = dateText(row.date);
  const failure = removal.failure?.id === row.id ? removal.failure.error : null;
  return (
    <div ref={wrap} className={cn(ROW, "flex-col items-stretch text-sm")}>
      <Stack dense align="start">
        <UndoRow
          result={t("removed")}
          subject={t("undoSubject", { date })}
          busy={removal.busy}
          needsNetwork
          onUndo={() => void removal.onUndo(row)}
        />
        {failure ? <RefusalAlert error={failure} /> : null}
      </Stack>
    </div>
  );
}
