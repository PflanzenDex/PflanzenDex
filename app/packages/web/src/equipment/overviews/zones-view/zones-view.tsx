import type { ZoneEquipment, ZoneEquipmentView } from "@pflanzendex/core";
import { zoneLabel } from "@pflanzendex/core";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { useChangeUndo } from "@/shared/feedback/change-line/use-change-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { STATUS_LABELS } from "../../labels";
import type { EquipmentStatus } from "../../equipment-api";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import table from "../../equipment.de.json";
import { LampRow, type LampActions, type LampRowActions } from "./lamp-row/lamp-row";

const ui = texts(table);

const plants = (n: number) =>
  n === 1 ? ui("zones.plants.one") : ui("zones.plants.other", { count: n });
const lamps = (n: number) =>
  n === 1 ? ui("zones.lamps.one") : ui("zones.lamps.other", { count: n });

function ZoneGroup(props: {
  zone: ZoneEquipment;
  all: readonly ZoneEquipment[];
  actions: LampRowActions;
}) {
  const { zone, all, actions } = props;
  const warning = zone.note?.kind === "no_active_lamp";
  const counted = zone.specimens === null ? ui("zones.unknownCount") : plants(zone.specimens);
  return (
    <details className="min-w-0 rounded-lg border border-border">
      <DisclosureSummary className="px-3 py-2">
        {/* The text wraps in its own block, so the chevron keeps the first line at 200 % text (SG-ICON-01). */}
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{zoneLabel(zone.name)}</span>
          <span className="text-sm text-muted-foreground">
            {metaParts(`${lamps(zone.lamps.length)} · ${counted}`)}
          </span>
          {warning ? (
            <span className="rounded bg-warning px-1.5 text-sm font-semibold text-warning-foreground">
              {ui("zones.warning")}
            </span>
          ) : null}
        </span>
      </DisclosureSummary>
      {/* The lamp rows start a few pixels under the zone row (issue 1960). */}
      <div className="flex flex-col gap-2 px-3 pb-3 pt-2">
        {zone.note ? (
          <p
            role={warning ? "alert" : "status"}
            className={
              warning
                ? "rounded-lg border border-warning-border bg-warning p-3 text-sm text-warning-foreground"
                : "rounded-lg border border-border p-3 text-sm"
            }
          >
            {zone.note.text} <strong>{zone.note.nextAction}</strong>
          </p>
        ) : null}
        {zone.lamps.length === 0 ? (
          zone.note ? null : (
            <p className="text-sm">{ui("zones.none")}</p>
          )
        ) : (
          <ul
            className="m-0 flex list-none flex-col gap-3 p-0"
            aria-label={ui("zones.lampsIn", { zone: zoneLabel(zone.name) })}
          >
            {zone.lamps.map((l) => (
              <LampRow key={l.id} lamp={l} zoneId={zone.zoneId} zones={all} actions={actions} />
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/**
 * The lamps per light zone (US-EQU-02): state and zone can be changed here; a zone with specimens but no active lamp
 * is warned about (P-10), an active lamp over an empty zone is only a hint. Nothing is guessed for zones the app does
 * not count (P-08). A saved state shows in the row of its lamp as "Zustand: <Name> · Rückgängig" for the undo window
 * (`ChangeLine`, SG-FEED-03, US-QS-32): the live region says it once, and the undo writes the state from before through
 * the same validating operation.
 */
export function ZonesView(props: { view: ZoneEquipmentView; actions: LampActions }) {
  const { view, actions } = props;
  const changes = useChangeUndo<EquipmentStatus>();
  if (view.zones.length === 0 && view.unassigned.length === 0) return null;
  const rowActions: LampRowActions = {
    busy: actions.busy,
    onZone: actions.onZone,
    onStatus: (lamp, status) =>
      void (async () => {
        const before = lamp.status;
        if (!(await actions.onStatus(lamp, status))) return;
        const label = STATUS_LABELS[status];
        changes.hold(lamp.id, before, {
          result: ui("lamp.stateResult", { state: label }),
          said: ui("lamp.stateSaid", { name: lamp.name, state: label }),
        });
      })(),
    resultOf: (lamp) =>
      changes.resultOf(
        lamp.id,
        (before) => actions.onStatus(lamp, before),
        ui("lamp.stateUndone", { name: lamp.name }),
      ),
  };
  return (
    <section aria-labelledby="equipment-zones-title" className="flex min-w-0 flex-col gap-3">
      <h2 id="equipment-zones-title" className="sr-only">
        {ui("zones.heading")}
      </h2>
      {view.unassigned.length > 0 ? (
        <div className="rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground">
          <p className="text-sm">{ui("zones.unassigned")}</p>
          <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0 text-foreground">
            {view.unassigned.map((l) => (
              <LampRow key={l.id} lamp={l} zoneId="" zones={view.zones} actions={rowActions} />
            ))}
          </ul>
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        {view.zones.map((z) => (
          <ZoneGroup key={z.zoneId} zone={z} all={view.zones} actions={rowActions} />
        ))}
      </div>
    </section>
  );
}
