import type { Lamp, ZoneEquipment } from "@pflanzendex/core";
import { EQUIPMENT_STATUSES, zoneLabel } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Select } from "@/shared/ui/select";
import { ChangeLine } from "@/shared/feedback/change-line/change-line";
import type { ChangeResult } from "@/shared/feedback/change-line/use-change-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { DEFECTIVE_STATUS, STATUS_LABELS } from "../../../labels";
import type { EquipmentStatus } from "../../../equipment-api";
import table from "../../../equipment.de.json";

const ui = texts(table);

export interface LampActions {
  onZone: (lamp: Lamp, lightZoneId: string) => void;
  /** Saves the state of a lamp; resolves with whether the server saved it (a refusal shows at the layer, P-10). */
  onStatus: (lamp: Lamp, status: EquipmentStatus) => Promise<boolean>;
  busy: boolean;
}

/** What the rows of the lamps use: the state is changed with its held result shown at the row (US-QS-32). */
export interface LampRowActions {
  busy: boolean;
  onZone: (lamp: Lamp, lightZoneId: string) => void;
  onStatus: (lamp: Lamp, status: EquipmentStatus) => void;
  resultOf: (lamp: Lamp) => ChangeResult | null;
}

export function LampRow(props: {
  lamp: Lamp;
  zoneId: string;
  zones: readonly ZoneEquipment[];
  actions: LampRowActions;
}) {
  const { lamp, zoneId, zones, actions } = props;
  return (
    <li className="flex min-w-0 flex-col gap-1">
      {/* A defective lamp shows the amber badge next to its name, the state "Aktiv" no badge (SG-COLOR-04, US-QS-32). */}
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="break-words text-sm font-semibold">{lamp.name}</span>
        {lamp.status === DEFECTIVE_STATUS ? (
          <Badge variant="warning">{STATUS_LABELS.defective}</Badge>
        ) : null}
      </span>
      {/* One column below 480 px, so the state and the zone never share a row too narrow for their text (issue 1960). */}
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
    </li>
  );
}
