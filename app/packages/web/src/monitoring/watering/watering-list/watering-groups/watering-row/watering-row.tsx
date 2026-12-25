import { forwardRef, useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { plantNameText } from "@/shared/species-name/species-name";
import type { WateringPlanRow } from "../../../../api/reminders-api";
import { plantName } from "../../use-due-write";
import table from "../../watering-list.de.json";

const ui = texts(table);
const plural = plurals(table);

/**
 * The one meta line of a plant (US-MON-05 WL-3): the species leads when the plant has an own name (the title is that name, so
 * the species is not lost), then the last watering and the interval. The parts are separated by " · " so a long line breaks
 * between them, never inside one (SG-TYPE-05). A plant never watered says so; the catch date is no watering (P-08).
 */
export function metaOf(row: WateringPlanRow): ReactNode {
  const since =
    row.lastWateredOn === null
      ? ui("since.never")
      : row.daysSince <= 0
        ? ui("since.today")
        : plural.counted("since.days", row.daysSince);
  const interval = plural.counted("interval", row.intervalDays);
  const tail = `${since} · ${interval}`;
  if (row.marker === null || row.speciesName === null) return tail;
  return (
    <>
      {plantNameText(row.speciesName, row.speciesLatinName)}
      {` · ${tail}`}
    </>
  );
}

/** The result line of a write of several plants: it stands where the first of them stood (WL-6). */
function ResultLine(props: { result: string; subject: string; busy: boolean; onUndo: () => void }) {
  return (
    <div className="flex min-h-11 items-center px-4 py-2">
      <UndoRow
        result={props.result}
        subject={props.subject}
        busy={props.busy}
        onUndo={props.onUndo}
      />
    </div>
  );
}

/** The one button of a row: it writes the watering at once and names the plant; a press while a write runs does nothing. */
const WaterButton = forwardRef<
  HTMLButtonElement,
  { name: string; busy: boolean; onWater: () => void }
>(function WaterButton(props, ref) {
  return (
    <Button
      ref={ref}
      type="button"
      variant="tinted"
      size="sm"
      aria-label={ui("waterOne", { name: props.name })}
      aria-disabled={props.busy || undefined}
      onClick={() => {
        if (!props.busy) props.onWater();
      }}
    >
      {ui("water")}
    </Button>
  );
});

/**
 * One plant of the page "Gießen" (US-MON-05 WL-3, WL-4): thumbnail, name and one meta line, and one button that writes the
 * watering at once. No checkbox and no swipe. A held plant keeps its row for the undo window: the button is the result with
 * "Rückgängig" (SG-FEED-03), so the row keeps its height; for a write of several plants the first held plant is one result line.
 * After an undo the first plant that is due again takes the focus (`focused`).
 */
export function WateringRow(props: {
  row: WateringPlanRow;
  access: PhotoAccess;
  busy: boolean;
  held: Held<WateringPlanRow> | undefined;
  /** How many plants the held write has: the name of a result line of several plants. */
  heldCount: number;
  focused: boolean;
  onWater: () => void;
  onUndo: () => void;
  onFocused: () => void;
}) {
  const { row, held, focused, onFocused } = props;
  const [ref, src] = useObjectPhoto(props.access, row.photo?.url);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focused || held) return;
    button.current?.focus();
    onFocused();
  }, [focused, held, onFocused]);
  if (held && props.heldCount > 1)
    return (
      <ResultLine
        result={held.result}
        subject={ui("bulkSubject", { count: props.heldCount })}
        busy={props.busy}
        onUndo={props.onUndo}
      />
    );
  const name = plantName(row);
  return (
    <ObjectRow
      rootRef={ref}
      src={src}
      title={plantNameText(name, row.speciesLatinName)}
      meta={metaOf(row)}
      action={
        held ? (
          <UndoRow
            result={held.result}
            subject={ui("undoSubject", { name })}
            busy={props.busy}
            onUndo={props.onUndo}
          />
        ) : (
          <WaterButton ref={button} name={name} busy={props.busy} onWater={props.onWater} />
        )
      }
    />
  );
}
