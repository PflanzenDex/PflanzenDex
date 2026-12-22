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
  return {
    busy: actions.busy,
    onZone: actions.onZone,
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
