import { Plus } from "lucide-react";
import { zoneLabel, type ZoneEquipment } from "@pflanzendex/core";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import type { LampLightActions } from "../../../lamp-light/lamp-light";
import type { EquipmentFill } from "../../../equipment-form/equipment-form";
import { kindFill } from "../../../equipment-form/kind-fill";
import table from "../../../equipment.de.json";
import type { ZoneSectionData } from "../lamp-sections";
import { LampRow } from "../lamp-row/lamp-row";
import type { LampRowActions } from "../lamp-row/lamp-row.actions";

const ui = texts(table);

const plants = (n: number) =>
  n === 1 ? ui("zones.plants.one") : ui("zones.plants.other", { count: n });
const lamps = (n: number) =>
  n === 1 ? ui("zones.lamps.one") : ui("zones.lamps.other", { count: n });

export type Fill = (prefill: EquipmentFill, from: HTMLElement) => void;

/** The header of the section: the zone's name, and under it the count of lamps and plants in parts that break between them (SG-LIST-08). */
function ZoneHeading(props: { zone: ZoneEquipment }) {
  const { zone } = props;
  const counted = zone.specimens === null ? ui("zones.unknownCount") : plants(zone.specimens);
  return (
    <>
      {zoneLabel(zone.name)}
      <span className="sr-only">, </span>
      <span className="block text-sm font-normal text-muted-foreground">
        {metaParts(`${lamps(zone.lamps.length)} · ${counted}`)}
      </span>
    </>
  );
}

/**
 * The amber note of a zone with specimens whose lamps are all out of order (P-10), said once as an alert. A zone without
 * a lamp has none: "Noch keine Lampe in dieser Zone." and the add row say it (Q-103).
 */
function ZoneNote(props: { zone: ZoneEquipment }) {
  const { note } = props.zone;
  if (note === null || props.zone.lamps.length === 0) return null;
  const warning = note.kind === "no_active_lamp";
  return (
    <p
      role={warning ? "alert" : "status"}
      className={
        warning
          ? "rounded-card border border-warning-border bg-warning p-3 text-sm text-warning-foreground"
          : "rounded-card border border-border p-3 text-sm"
      }
    >
      {note.text} <strong>{note.nextAction}</strong>
    </p>
  );
}

/**
 * One light zone as a section of the sheet (US-QS-32, SG-HEAD-03, SG-HEAD-05, issue 1939, F-0151): a visible label with the
 * count, the lamps that light it most as rows, and as the last row the plain "Lampe erfassen" of this zone, which opens the
 * form with the kind and the zone set. A zone without a lamp is a neutral missing entry, not a warning (Q-103).
 */
export function ZoneSection(props: {
  data: ZoneSectionData;
  zones: readonly ZoneEquipment[];
  actions: LampRowActions;
  lightActions: LampLightActions;
  fill: Fill;
}) {
  const { zone, lamps: placed } = props.data;
  return (
    <GroupedList free level={2} label={<ZoneHeading zone={zone} />}>
      <ZoneNote zone={zone} />
      <ul className={GROUP}>
        {placed.length === 0 ? (
          <li className={cn(HAIRLINE, "px-4 py-3 text-sm text-muted-foreground")}>
            {ui("zones.none")}
          </li>
        ) : (
          placed.map((p) => (
            <LampRow
              key={p.lamp.id}
              placed={p}
              zoneId={zone.zoneId}
              zones={props.zones}
              actions={props.actions}
              lightActions={props.lightActions}
            />
          ))
        )}
        <GroupedRow
          title={ui("zones.add")}
          leading={<Plus aria-hidden className="size-5 text-muted-foreground" />}
          onClick={(event) => props.fill(kindFill("Lamp", zone.zoneId), event.currentTarget)}
        />
      </ul>
    </GroupedList>
  );
}
