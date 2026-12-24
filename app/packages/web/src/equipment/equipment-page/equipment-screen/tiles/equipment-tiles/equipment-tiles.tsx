import { equipmentCosts } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import type { EquipmentData } from "../../../../equipment-api";
import table from "../../../../equipment.de.json";

const ui = texts(table);

export const ITEMS_LAYER = "items";
export const COSTS_LAYER = "costs";
export const NEEDS_LAYER = "needs";
export const LAMPS_LAYER = "lamps";
export const SENSORS_LAYER = "sensors";
export const WISHES_LAYER = "wishes";
export const NEW_LAYER = "new";
/** The form of "Bearbeiten" above the page of a device (US-EQU-01, US-QS-32): its own layer, never the blank "Neues Gerät". */
export const EDIT_LAYER = "edit";

const count = (n: number, kind: "device" | "lamp" | "sensor") =>
  ui(`tiles.${kind}.${n === 1 ? "one" : "other"}`, { count: n });

/**
 * One part of the equipment as one row of the flat grouped list (US-QS-22, US-QS-32, FX-35 step 5, issue 2302): its name, its
 * count or value, and a chevron. Choosing it opens its layer. A view, not an object, so it has no thumbnail. The value is the
 * `value` of the row: one element that sits at the trailing edge on the line of the name when the row is wide enough and under
 * the name when it is narrow (200 % text), so no copy of it is hidden and the accessible name holds it once.
 */
function Part(props: { id: string; name: string; info: string; note?: string | undefined }) {
  const { openLayer, open } = useLayer(props.id);
  return (
    <GroupedRow
      id={layerOpenerId(props.id)}
      onClick={(event) => openLayer(event.currentTarget)}
      haspopup="dialog"
      expanded={open}
      title={props.name}
      value={props.info}
      meta={props.note}
    />
  );
}

/**
 * The need of an account without a device is unknown, not "nichts fehlt": what is missing cannot be derived from nothing
 * (P-08, US-QS-32, issue 1911).
 */
function needsInfo(data: EquipmentData): string {
  if (data.needs.length > 0) return ui("tiles.open", { count: data.needs.length });
  return data.items.length === 0 ? ui("tiles.unknown") : ui("tiles.nothingMissing");
}

/**
 * The parts of the equipment as one grouped list with their counts (US-QS-22, US-QS-32): what I own, the costs, what is
 * missing, the lamps with their zones and light, the sensors and the equipment wishes. Each row opens its layer. The costs
 * read "unbekannt" where no price is known, never 0 (P-08), and a sum says how many records it does not hold (US-EQU-09).
 */
export function EquipmentTiles({ data }: { data: EquipmentData }) {
  const { sumEur: sum, missing } = equipmentCosts(data.items).total;
  const lamps = data.light.lamps.length + data.zones.unassigned.length;
  return (
    <GroupedList>
      <Part id={ITEMS_LAYER} name={ui("tiles.devices")} info={count(data.items.length, "device")} />
      <Part
        id={COSTS_LAYER}
        name={ui("tiles.costs")}
        info={sum === null ? ui("tiles.unknown") : `${sum.toFixed(2).replace(".", ",")} €`}
        note={sum !== null && missing > 0 ? ui("tiles.unpriced", { count: missing }) : undefined}
      />
      <Part id={NEEDS_LAYER} name={ui("tiles.needs")} info={needsInfo(data)} />
      <Part id={LAMPS_LAYER} name={ui("tiles.lamps")} info={count(lamps, "lamp")} />
      <Part
        id={SENSORS_LAYER}
        name={ui("tiles.sensors")}
        info={count(data.sensors.sensors.length, "sensor")}
      />
      <Part
        id={WISHES_LAYER}
        name={ui("tiles.wishes")}
        info={ui("tiles.open", { count: data.wishes.open.length })}
      />
    </GroupedList>
  );
}
