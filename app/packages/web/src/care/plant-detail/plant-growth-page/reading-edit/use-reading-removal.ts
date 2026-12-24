import { useState } from "react";
import type { MeasurementRow } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { dateText } from "../../../shared/text";
import table from "./reading-edit.de.json";
import type { ReadingWrites } from "./use-reading-writes";

const t = texts(table);

/**
 * The deletion of a reading and its undo (US-WAC-08, SG-FEED-03). The deletion runs at once, with no question (SG-SHEET-06); the
 * row stays in its place for `UNDO_MS` as "Gelöscht · Rückgängig" and the live region says it once. The undo sends the snapshot
 * the server answered with to the restore (P-03): the reading comes back with its id, values and photo. A refused undo keeps the
 * row with the text of its code and a new window (P-10). Curve, growth and the list follow from the reload after each step.
 */
export function useReadingRemoval(writes: ReadingWrites) {
  const undo = useUndo<MeasurementRow>();
  const announce = useAnnounce();
  const [failure, setFailure] = useState<{ id: string; error: ApiError } | null>(null);

  /** Deletes `row`, which stood at `index` of the list; returns the refusal, or `null`. */
  const remove = (row: MeasurementRow, index: number): Promise<ApiError | null> =>
    writes.remove(row, (snapshot) =>
      undo.hold(
        [{ key: row.id, group: row.id, item: snapshot, index, undoable: true }],
        t("removed"),
        t("removedSaid", { date: dateText(row.date) }),
      ),
    );

  const takeBack = async (snapshot: MeasurementRow) => {
    const date = dateText(snapshot.date);
    const index = undo.held.find((h) => h.key === snapshot.id)?.index ?? 0;
    const done = () => {
      undo.release(snapshot.id);
      announce?.announce(t("restored", { date }));
    };
    const error = await writes.restore(snapshot, done);
    if (!error) return setFailure(null);
    setFailure({ id: snapshot.id, error });
    // A new window, so the keeper reads the refusal and can try again; the live region says the refusal.
    undo.hold(
      [{ key: snapshot.id, group: snapshot.id, item: snapshot, index, undoable: true }],
      t("removed"),
      refusalText(error),
    );
  };
  return { undo, remove, onUndo: takeBack, busy: writes.busy, failure };
}

/** What the list needs of the deletion: the held rows, the undo itself and the refusal of the last undo. */
export type ReadingRemoval = ReturnType<typeof useReadingRemoval>;
