import type { TreatmentListRow } from "@pflanzendex/core";
import { useRef, useState } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { isOnline } from "@/shared/platform/browser/network";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { entityKey, useWriteAction, type WriteOptions } from "../../../shared/data";
import { completeTreatment, reopenTreatment } from "../../shared/api/treatments-api";
import table from "./open-treatments.de.json";

// `t` names the token in the callbacks of this file, so the texts are `ui`.
const ui = texts(table);
type Token = () => Promise<string | undefined>;

/** Ticks a row off and keeps whether this call changed it; the text names it while it waits (US-QS-30). */
async function sendTick(
  to: { api: string; tok: string; row: TreatmentListRow },
  changed: { current: boolean },
  options: WriteOptions,
) {
  const { api, tok, row } = to;
  const label = ui("doneSaid", { name: row.specimenName, reason: row.reason });
  const r = await completeTreatment(api, tok, row.id, { ...options, label });
  changed.current = r.ok && r.value.changed;
  return r;
}

/**
 * Ticking off and its undo (US-BEH-03, US-QS-32). A ticked-off row stays in its place for the undo window with "Erledigt ·
 * Rückgängig" (SG-FEED-03), and its result is announced; "Rückgängig" opens the treatment again through the same kind of
 * validating write. A refusal stays visible below the list (P-10). Offline the row leaves at once, because its write waits
 * in the buffer and the row must not be buffered twice (US-QS-10); then there is no undo.
 */
export function useCompletion(api: string, token: Token, onChanged: () => void) {
  const announce = useAnnounce();
  const undo = useUndo<TreatmentListRow>();
  const [hidden, setHidden] = useState<readonly string[]>([]);
  // The tick-off in flight: its row and place (set only when the write starts), and whether this call changed the treatment.
  const tapped = useRef<{ row: TreatmentListRow; index: number } | null>(null);
  const changed = useRef(false);
  const restoring = useRef<string | null>(null);
  // The rows ticked off here: the undo names its plant, also when it has to wait for the network (US-QS-30).
  const ticked = useRef(new Map<string, TreatmentListRow>());
  const complete = useWriteAction(token, onChanged, (message, kind) => {
    const done = tapped.current;
    tapped.current = null;
    if (kind === "error" || !done) return;
    // Already done on another device: nothing to undo, the list shows the server state (US-QS-32).
    if (!changed.current) {
      const { specimenName: name, reason } = done.row;
      announce?.announce(ui("alreadyDone", { name, reason }));
      return;
    }
    undo.hold(
      [{ key: done.row.id, group: done.row.id, item: done.row, index: done.index, undoable: true }],
      ui("doneResult"),
      ui("doneSaid", { name: done.row.specimenName, reason: done.row.reason }),
    );
  });
  const restore = useWriteAction(token, onChanged, (message, kind) => {
    if (kind === "error") return;
    if (restoring.current !== null) undo.release(restoring.current);
    restoring.current = null;
    announce?.announce(message);
  });
  const tick = (row: TreatmentListRow, index: number) => {
    // A tap while a tick-off runs is ignored: the hold and the undo stay with the row that was tapped first (US-QS-32).
    if (tapped.current !== null) return;
    if (isOnline()) tapped.current = { row, index };
    else setHidden((ids) => [...ids, row.id]);
    ticked.current.set(row.id, row);
    void complete.run(
      (tok, opts) => sendTick({ api, tok, row }, changed, opts),
      ui("doneResult"),
      entityKey("treatment", row.id, "complete"),
    );
  };
  const reopen = (id: string) => {
    restoring.current = id;
    const key = entityKey("treatment", id, "reopen");
    const row = ticked.current.get(id);
    const label = row && ui("reopenSaid", { name: row.specimenName, reason: row.reason });
    void restore.run(
      (t, opts) => reopenTreatment(api, t, id, { ...opts, label }),
      ui("restored"),
      key,
    );
  };
  return {
    tick,
    reopen,
    undo,
    hidden,
    running: complete.running || restore.running,
    failure: complete.error ?? restore.error,
  };
}
