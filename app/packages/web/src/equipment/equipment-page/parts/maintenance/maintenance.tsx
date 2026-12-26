import { RUNNING_TYPES, localToday, type EquipmentType } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { currentTimeZone } from "../../../../shared/data";
import type { EquipmentRow } from "../../../equipment-api";
import { dateText, keepTogether, numberText, summaryDate } from "@/shared/lib/format";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../equipment.de.json";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { MaintenanceForm, type MaintenanceActions } from "./maintenance.form";

export type { MaintenanceActions };

const ui = texts(table);

const UNKNOWN = ui("upkeep.unknown");

function Values({ item }: { item: EquipmentRow }) {
  const today = localToday(new Date(), currentTimeZone());
  const lifetime =
    item.lifetimeValue === null
      ? UNKNOWN
      : ui("upkeep.lifetime", {
          value: item.lifetimeValue,
          source: item.lifetimeSource ?? UNKNOWN,
        });
  return (
    <div className="text-sm tabular-nums">
      <Columns kind="terms" as="dl">
        <dt>{ui("upkeep.since")}</dt>
        <dd className="m-0">{item.inOperationSince ? dateText(item.inOperationSince) : UNKNOWN}</dd>
        <dt>{ui("upkeep.interval")}</dt>
        <dd className="m-0">
          {item.checkIntervalDays === null
            ? ui("upkeep.intervalNone")
            : keepTogether(
                ui("upkeep.intervalEvery", { days: numberText(item.checkIntervalDays) }),
              )}
        </dd>
        <dt>{ui("upkeep.lastChecked")}</dt>
        <dd className="m-0">
          {item.lastCheckedOn ? summaryDate(item.lastCheckedOn, today) : ui("upkeep.never")}
        </dd>
        <dt>{ui("upkeep.lifetimeLabel")}</dt>
        <dd className="m-0 break-words">{lifetime}</dd>
      </Columns>
    </div>
  );
}

/** Whether the record holds an entry of operation or maintenance. */
const holdsUpkeep = (item: EquipmentRow) =>
  [
    item.inOperationSince,
    item.checkIntervalDays,
    item.lastCheckedOn,
    item.lifetimeValue,
    item.lifetimeSource,
  ].some((entry) => entry !== null);

/**
 * Operation and maintenance of a device (US-EQU-04): what the keeper entered and the manufacturer's lifetime with its
 * source; what is missing reads "unbekannt", no wear value is invented (P-08). "Prüfung eintragen" restarts the interval.
 * The part belongs to the kinds that run (Q-104). A record of another kind keeps it while it holds an entry, so nothing
 * disappears and a due check can still be confirmed (P-10). A consumable has none of this.
 */
export function Maintenance(props: { item: EquipmentRow; actions: MaintenanceActions }) {
  const { item, actions } = props;
  if (item.status === null) return null;
  if (!RUNNING_TYPES.includes(item.type as EquipmentType) && !holdsUpkeep(item)) return null;
  return (
    <details className="text-sm">
      <DisclosureSummary>{ui("upkeep.summary")}</DisclosureSummary>
      <Stack>
        <Values item={item} />
        <Button
          type="button"
          size="touch"
          variant="secondary"
          blocked={actions.busy}
          aria-label={ui("upkeep.checkedLabel", { name: item.name })}
          onClick={() => actions.onChecked(item, localToday(new Date(), currentTimeZone()))}
        >
          {ui("upkeep.checked")}
        </Button>
        <MaintenanceForm
          key={`${item.id}:${item.checkIntervalDays}:${item.lifetimeValue}`}
          item={item}
          actions={actions}
        />
      </Stack>
    </details>
  );
}
