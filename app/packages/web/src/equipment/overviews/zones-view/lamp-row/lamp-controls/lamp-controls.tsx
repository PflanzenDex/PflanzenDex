import type { Lamp, ZoneEquipment } from "@pflanzendex/core";
import { EQUIPMENT_STATUSES, zoneLabel } from "@pflanzendex/core";
import { Select } from "@/shared/ui/select";
import { ChangeLine } from "@/shared/feedback/change-line/change-line";
import { texts } from "@/shared/lib/text-rules/texts";
import { STATUS_LABELS } from "../../../../labels";
import type { EquipmentStatus } from "../../../../equipment-api";
import table from "../../../../equipment.de.json";
import type { LampRowActions } from "../lamp-row.actions";

const ui = texts(table);

/**
 * The two controls of a lamp, its state and its zone, and the line of the result of the state under them (US-EQU-02,
 * US-QS-32, SG-FEED-03). One column below 480 px, so the state and the zone never share a row too narrow for their text
 * (issue 1960).
 */
export function LampControls(props: {
  lamp: Lamp;
  zoneId: string;
  zones: readonly ZoneEquipment[];
  actions: LampRowActions;
}) {
  const { lamp, zoneId, zones, actions } = props;
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          {ui("lamp.state")}
          <Select
            value={lamp.status}
            disabled={actions.busy}
            onChange={(e) => actions.onStatus(lamp, e.target.value as EquipmentStatus)}
          >
            {EQUIPMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          {ui("lamp.zone")}
          <Select
            value={zoneId}
            disabled={actions.busy}
            onChange={(e) => e.target.value && actions.onZone(lamp, e.target.value)}
          >
            {zoneId === "" ? <option value="">{ui("zone.missing")}</option> : null}
            {zones.map((z) => (
              <option key={z.zoneId} value={z.zoneId}>
                {zoneLabel(z.name)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <ChangeLine
        result={actions.resultOf(lamp)}
        subject={ui("lamp.stateUndoSubject", { name: lamp.name })}
        busy={actions.busy}
      />
    </div>
  );
}
