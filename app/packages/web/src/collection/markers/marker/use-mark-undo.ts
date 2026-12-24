import { useCallback, useRef, useState } from "react";
import type { ApiError, Response } from "../../../shared/data";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Say } from "@/shared/platform/announcer/use-say";
import table from "./marker-form/marker-form.de.json";

const t = texts(table);

/** What the plant page needs to offer "Rückgängig" after a marker save (US-BES-03, SG-FEED-03). */
export type MarkUndo = {
  offered: (id: string) => boolean;
  /** The refusal of the latest undo of this plant, shown on its page (P-10). */
  refusal: (id: string) => ApiError | null;
  busy: boolean;
  takeBack: (id: string) => void;
};

/** A marker save that can be taken back: the name after it and the marker it replaced (`null`: none). */
export type MarkSave = { id: string; name: string; marker: string | null };

/** The write of the marker operation, `null` without a marker. */
export type MarkWrite = (
  id: string,
  marker: string | null,
) => Promise<Response<{ name: string; marker: string | null }>>;

/**
 * The undo of a marker save: offered for the undo window, it writes the previous marker through the same operation (P-03).
 * A refused undo keeps its offer for one more window and says why on the page.
 */
export function useMarkUndo(write: MarkWrite, after: () => void, say: Say) {
  const { held, hold, release } = useUndo<MarkSave>();
  const [refused, setRefused] = useState<{ id: string; error: ApiError } | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const offer = useCallback(
    (save: MarkSave, said: string) => {
      setRefused(null);
      hold([{ key: save.id, group: save.id, item: save, index: 0, undoable: true }], said);
    },
    [hold],
  );

  const run = async (id: string) => {
    const entry = held.find((h) => h.key === id);
    if (!entry || running.current) return;
    running.current = true;
    setBusy(true);
    const r = await write(id, entry.item.marker);
    running.current = false;
    setBusy(false);
    setRefused(r.ok ? null : { id, error: r.error });
    if (!r.ok) return hold([{ ...entry }], entry.result, "");
    release(id);
    say(t("renamed", { name: entry.item.name, marker: r.value.name }));
    after();
  };

  const undo: MarkUndo = {
    offered: (id) => held.some((h) => h.key === id),
    refusal: (id) => (refused?.id === id ? refused.error : null),
    busy,
    takeBack: (id) => void run(id),
  };
  return { offer, undo };
}
