import { useCallback, useLayoutEffect, useRef } from "react";
import { useChangeUndo } from "@/shared/feedback/change-line/use-change-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { STATUS_LABELS } from "../../../labels";
import type { EquipmentStatus } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import type { LampActions, LampRowActions } from "./lamp-row.actions";

const ui = texts(table);

/**
 * What the lamp rows use: a saved state is held for the undo window, "Rückgängig" shows at the end of the row of "Zustand"
 * of its lamp (`ChangeLine`, SG-FEED-03, US-QS-32). The select shows the new state, the live region says it once; the undo
 * writes the state from before through the same validating operation. A refused write holds nothing: the refusal shows in the layer (P-10).
 */
export function useRowActions(actions: LampActions): LampRowActions {
  const changes = useChangeUndo<EquipmentStatus>();
  const moved = useRef<{ lampId: string; zoneId: string } | null>(null);
  const takeMoved = useCallback((lampId: string, zoneId: string) => {
    if (moved.current?.lampId !== lampId || moved.current.zoneId !== zoneId) return false;
    moved.current = null;
    return true;
  }, []);
  return {
    busy: actions.busy,
    takeMoved,
    onZone: (lamp, lightZoneId) => {
      const move = { lampId: lamp.id, zoneId: lightZoneId };
      moved.current = move;
      void actions.onZone(lamp, lightZoneId).then((saved) => {
        // A refused move leaves the lamp where it is: no later reload may open its row and take the focus (US-QS-15).
        if (!saved && moved.current === move) moved.current = null;
      });
    },
    onStatus: (lamp, status) =>
      void (async () => {
        const before = lamp.status;
        if (!(await actions.onStatus(lamp, status))) return;
        const said = ui("lamp.stateSaid", { name: lamp.name, state: STATUS_LABELS[status] });
        changes.hold(lamp.id, before, said);
      })(),
    resultOf: (lamp) =>
      changes.resultOf(
        lamp.id,
        (before) => actions.onStatus(lamp, before),
        ui("lamp.stateUndone", { name: lamp.name }),
      ),
  };
}

/**
 * A lamp that moved to another zone stands in another section after the reload, so its row is a new one (issue 3130): the
 * zone select that had the focus is gone with the old row. The new row opens and gives its zone select the focus, unless the
 * keeper put the focus elsewhere meanwhile (US-QS-15, WCAG 2.4.3).
 */
export function useMovedFocus(
  takeMoved: LampRowActions["takeMoved"],
  lampId: string,
  zoneId: string,
) {
  const select = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => {
    const node = select.current;
    if (!node || !takeMoved(lampId, zoneId)) return;
    // The body and the sheet hold the zone select's place; any other element was chosen by the keeper.
    if (document.activeElement && !document.activeElement.contains(node)) return;
    const row = node.closest("details");
    if (row) row.open = true;
    node.focus();
  }, [takeMoved, lampId, zoneId]);
  return select;
}
