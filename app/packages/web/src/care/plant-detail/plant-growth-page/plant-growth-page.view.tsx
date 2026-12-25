import type { MeasurementView } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ROW_GROUP } from "@/shared/lists/grouped-list/row-classes";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { GrowthChart } from "../../measure/measurement-header/growth-chart";
import { GrowthLines } from "../plant-growth/growth-frame/growth-frame";
import { HeldReading, ReadingRow } from "./plant-growth-page.row";
import { ReadingSheet } from "./reading-edit/reading-sheet/reading-sheet";
import type { useReadingRemoval } from "./reading-edit/use-reading-removal";
import type { useReadingSheet } from "./reading-edit/use-reading-sheet";
import type { ReadingWrites } from "./reading-edit/use-reading-writes";
import table from "./plant-growth-page.de.json";

const t = texts(table);

/** Readings asked for in one step of the list (starting value, assumption): the page holds them all and scrolls as one. */
const PAGE_SIZE = 20;

/**
 * The loaded page "Verlauf": growth line, curve, the readings and the one sheet of a reading (US-WAC-08). A deleted reading keeps
 * its place for the undo window, so the list keeps its shape until the window ends.
 */
export function PlantGrowthView(props: {
  view: MeasurementView;
  access: PhotoAccess;
  specimenId: string;
  writes: ReadingWrites;
  removal: ReturnType<typeof useReadingRemoval>;
  sheet: ReturnType<typeof useReadingSheet>;
}) {
  const { view, removal, sheet } = props;
  const shown = sheet.shown;
  const held = new Set(removal.undo.held.map((h) => h.key));
  const rows = placeHeld(view.measurements, removal.undo.held, (m) => m.id);
  // Photos in the list: every row keeps the room of a thumbnail, and the hairline starts after it (SG-LIST-03).
  const withPhotos = rows.some((m) => m.photo !== null);
  return (
    <Stack>
      <GrowthLines growth={view.growth} />
      <GrowthChart measurements={view.measurements} onPick={sheet.open} />
      <GroupedList label={t("readings")} free>
        <ScrollEntries
          items={rows}
          pageSize={PAGE_SIZE}
          label={t("readings.list")}
          listClassName={withPhotos ? OBJECT_GROUP : ROW_GROUP}
          getKey={(m) => m.id}
          renderItem={(m) =>
            held.has(m.id) ? (
              <HeldReading row={m} removal={removal} adopt={sheet.adopt} />
            ) : (
              <ReadingRow
                row={m}
                access={props.access}
                specimenId={props.specimenId}
                withPhotos={withPhotos}
                onOpen={sheet.open}
              />
            )
          }
        />
      </GroupedList>
      {shown && (
        <ReadingSheet
          row={shown.row}
          open={shown.open}
          returnTo={sheet.returnTo}
          writes={props.writes}
          onDelete={() =>
            removal.remove(
              shown.row,
              view.measurements.findIndex((m) => m.id === shown.row.id),
            )
          }
          onClose={sheet.close}
          onExited={sheet.exited}
        />
      )}
    </Stack>
  );
}
