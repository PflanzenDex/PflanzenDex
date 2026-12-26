import { useState } from "react";
import type { LeafRow as Leaf } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { useAnnounce } from "@/shared/platform/announcer/context";
import type { LeafInput } from "../leaves-api";
import table from "../plant-leaves.de.json";
import type { useLeafWrites } from "./use-leaf-writes";

const t = texts(table);

/** The input that records a removed leaf again: its date, and the sizes and the note it had (P-08: nothing it did not have). */
function inputOf(leaf: Leaf): LeafInput {
  return {
    date: leaf.date,
    ...(leaf.lengthMm !== null ? { lengthMm: leaf.lengthMm } : {}),
    ...(leaf.widthMm !== null ? { widthMm: leaf.widthMm } : {}),
    ...(leaf.note !== null ? { note: leaf.note } : {}),
  };
}

/**
 * The removal of a leaf and its undo (US-WAC-07, issue 2436). The removal runs at once; the row stays for `UNDO_MS` as
 * "Blatt vom <Datum> entfernt · Rückgängig" (SG-FEED-03). The undo records the leaf again through the same validating
 * operation as "Blatt festhalten" (P-03), as a new leaf with the same date, sizes and note; a refused undo keeps the row with the
 * text of its code and a new window (P-10). Count and comparison come from the reload after each step.
 */
export function useRemoval(
  writes: ReturnType<typeof useLeafWrites>,
  setRefusal: (e: ApiError | null) => void,
) {
  const undo = useUndo<Leaf>();
  const announce = useAnnounce();
  const [failure, setFailure] = useState<{ id: string; error: ApiError } | null>(null);
  const clearFailure = () => setFailure(null);
  const remove = async (row: Leaf, index: number) => {
    const entry = { key: row.id, group: row.id, item: row, index, undoable: true };
    const hold = () => undo.hold([entry], t("removed", { date: dateText(row.date) }));
    setRefusal(await writes.remove(row.id, () => setRefusal(null), hold));
  };
  const takeBack = async (row: Leaf) => {
    const date = dateText(row.date);
    const index = undo.held.find((h) => h.key === row.id)?.index ?? 0;
    const entry = { key: row.id, group: row.id, item: row, index, undoable: true };
    const done = () => {
      undo.release(row.id);
      announce?.announce(t("restored", { date }));
    };
    const error = await writes.send(inputOf(row), clearFailure, done);
    if (error) {
      setFailure({ id: row.id, error });
      // A new window, so the keeper reads the refusal and can try again; the live region says the refusal.
      undo.hold([entry], t("removed", { date }), refusalText(error));
    } else clearFailure();
  };
  return { undo, onUndo: takeBack, busy: writes.busy, failure, remove };
}

/** What the list needs of the removal: the held rows, the undo itself and the refusal of the last undo. */
export type Removal = ReturnType<typeof useRemoval>;
