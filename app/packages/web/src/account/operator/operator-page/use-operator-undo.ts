import type { InvitationRecord, OperatorCostFigure } from "@pflanzendex/core";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { texts } from "@/shared/lib/text-rules/texts";
import { useInvalidate, useReload } from "../../../shared/data";
import {
  clearOperatorCost,
  restoreInvitation,
  setOperatorCost,
  withdrawInvitation,
} from "../../api/access-api";
import { OPERATOR_KEY, type Actions } from "./operator-actions";
import table from "./operator-page.de.json";

const ui = texts(table);

/** The key of the one held amount: a page has one monthly figure. */
const COST = "cost";

type Run = Actions["run"];

/** The monthly amount: removed, it stays on screen as the undo row; the undo puts it back with the call that entered it. */
function useCostUndo(api: string, run: Run) {
  const cost = useUndo<OperatorCostFigure>();
  const announce = useAnnounce();
  return {
    cost,
    /** Takes the monthly amount away; the removed figure stays on screen as the undo row. */
    removeCost: () =>
      run(
        "cost",
        "clear",
        (t, opts) => clearOperatorCost(api, t, opts),
        (figure) => {
          cost.hold(
            [{ key: COST, group: COST, item: figure, index: 0, undoable: true }],
            ui("cost.removed"),
          );
          return null;
        },
      ),
    /** Puts the removed amount back with the same call that entered it. */
    restoreCost: async (figure: OperatorCostFigure) => {
      const done = await run(
        "cost",
        "restore",
        (t, opts) => setOperatorCost(api, t, figure, opts),
        () => {
          announce?.announce(ui("cost.restored"));
          return null;
        },
      );
      if (done) cost.release(COST);
    },
  };
}

/** The invitation code: withdrawn, it stays in its place with its undo; a refused undo ends the hold and the list reloads. */
function useCodeUndo(api: string, run: Run) {
  const codes = useUndo<InvitationRecord>();
  const announce = useAnnounce();
  const reload = useInvalidate(OPERATOR_KEY);
  const settle = useReload(OPERATOR_KEY);
  return {
    codes,
    /** Withdraws an open code; it stays in its place with its undo (`index` is its place in the list). */
    withdraw: (record: InvitationRecord, index: number) =>
      run(
        "codes",
        `withdraw:${record.id}`,
        (t, opts) => withdrawInvitation(api, t, record.id, opts),
        () => {
          codes.hold(
            [{ key: record.id, group: record.id, item: record, index, undoable: true }],
            ui("codes.withdrawn"),
          );
          return null;
        },
      ),
    /** Takes a withdrawal back within the undo time. */
    restore: async (record: InvitationRecord) => {
      const done = await run(
        "codes",
        `restore:${record.id}`,
        (t, opts) => restoreInvitation(api, t, record.id, opts),
        () => {
          announce?.announce(ui("codes.restored"));
          return null;
        },
      );
      // The hold ends once the list has the restored code: until then the row would show the withdrawn state and no button,
      // and the focus of the undo would have no control to return to (issue 1629).
      if (done) await settle();
      codes.release(record.id);
      if (!done) reload();
    },
  };
}

/**
 * The two operator changes that stay in place for their undo (US-ACC-05, SG-FEED-03, issues 2066 and 2080): the removed
 * monthly amount and the withdrawn invitation code. Each shows "<result> · Rückgängig" for 8 seconds (`UNDO_MS`, equal to
 * the server's `INVITATION_UNDO_SECONDS`); the write of the undo is the inverse call. A refused undo (the time ran out
 * on the server) shows its German text through the layer notice and ends the hold, so the list shows the real state (P-10).
 */
export function useOperatorUndo(api: string, actions: Actions) {
  return { ...useCostUndo(api, actions.run), ...useCodeUndo(api, actions.run) };
}
export type OperatorUndo = ReturnType<typeof useOperatorUndo>;
