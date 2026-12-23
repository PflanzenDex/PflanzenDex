import { useId } from "react";
import type { Lamp, ZoneEquipment } from "@pflanzendex/core";
import { EQUIPMENT_STATUSES, zoneLabel } from "@pflanzendex/core";
import { Select } from "@/shared/ui/select";
import { ChangeLine } from "@/shared/feedback/change-line/change-line";
import { texts } from "@/shared/lib/text-rules/texts";
import { BUSY_LOOK } from "@/shared/lib/utils";
import { STATUS_LABELS } from "../../../../labels";
import type { EquipmentStatus } from "../../../../equipment-api";
import table from "../../../../equipment.de.json";
import type { LampRowActions } from "../lamp-row.actions";
import { useMovedFocus } from "../use-row-actions";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const ui = texts(table);

/**
 * The two controls of a lamp, its state and its zone (US-EQU-02). One column in a narrow box, so the state and the zone never
 * share a row too narrow for their text (issue 1960). After a saved state "Rückgängig" shows at the end of the row of
 * "Zustand", in its column, for the undo window (`ChangeLine`, SG-FEED-03, US-QS-32); nothing is reserved under the controls
 * (SG-SHAPE-09). The label is tied to the select by its `id`, so the button is not inside it. While a write runs both
 * selects are `aria-disabled` and ignore a choice, so they keep the focus (F-0094, US-QS-15).
 */
export function LampControls(props: {
  lamp: Lamp;
  zoneId: string;
  zones: readonly ZoneEquipment[];
  actions: LampRowActions;
}) {
  const { lamp, zoneId, zones, actions } = props;
  const stateId = useId();
  const zoneSelect = useMovedFocus(actions.takeMoved, lamp.id, zoneId);
  return (
    <Columns kind="fields">
      <ChangeLine
        className="min-w-0 text-xs text-muted-foreground"
        result={actions.resultOf(lamp)}
        subject={ui("lamp.stateUndoSubject", { name: lamp.name })}
        busy={actions.busy}
        label={<label htmlFor={stateId}>{ui("lamp.state")}</label>}
      >
        <Select
          id={stateId}
          value={lamp.status}
          aria-disabled={actions.busy || undefined}
          className={BUSY_LOOK}
          onChange={(e) => {
            if (!actions.busy) actions.onStatus(lamp, e.target.value as EquipmentStatus);
          }}
        >
          {EQUIPMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
      </ChangeLine>
      {/* 4 px, as `ChangeLine` sets between "Zustand" and its select: the two selects stay level side by side. */}
      <label className="min-w-0 text-xs text-muted-foreground">
        <TextPair as="span">
          {ui("lamp.zone")}
          <Select
            ref={zoneSelect}
            value={zoneId}
            aria-disabled={actions.busy || undefined}
            className={BUSY_LOOK}
            onChange={(e) => {
              if (!actions.busy && e.target.value) actions.onZone(lamp, e.target.value);
            }}
          >
            {zoneId === "" ? <option value="">{ui("zone.missing")}</option> : null}
            {zones.map((z) => (
              <option key={z.zoneId} value={z.zoneId}>
                {zoneLabel(z.name)}
              </option>
            ))}
          </Select>
        </TextPair>
      </label>
    </Columns>
  );
}
