import { equipmentCosts } from "@pflanzendex/core";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import type { EquipmentData } from "../../../../equipment-api";

export const ITEMS_LAYER = "items";
export const COSTS_LAYER = "costs";
export const NEEDS_LAYER = "needs";
export const LAMPS_LAYER = "lamps";
export const SENSORS_LAYER = "sensors";
export const WISHES_LAYER = "wishes";
export const NEW_LAYER = "new";
/** The form of "Bearbeiten" above the page of a device (US-EQU-01, US-QS-32): its own layer, never the blank "Neues Gerät". */
export const EDIT_LAYER = "edit";

const count = (n: number, one: string, many: string) => `${n}\u00a0${n === 1 ? one : many}`;

/**
 * One part of the equipment as one row of the flat grouped list (US-QS-22, US-QS-32, FX-35 step 5, issue 2302): its name, its
 * count or value, and a chevron. Choosing it opens its layer. A view, not an object, so it has no thumbnail. The value is the
 * `value` of the row: one element that sits at the trailing edge on the line of the name when the row is wide enough and under
 * the name when it is narrow (200 % text), so no copy of it is hidden and the accessible name holds it once.
 */
function Part(props: { id: string; name: string; info: string }) {
  const { openLayer, open } = useLayer(props.id);
  return (
    <GroupedRow
      id={layerOpenerId(props.id)}
      onClick={(event) => openLayer(event.currentTarget)}
      haspopup="dialog"
      expanded={open}
      title={props.name}
      value={props.info}
    />
  );
}

/**
 * The need of an account without a device is unknown, not "nichts fehlt": what is missing cannot be derived from nothing
 * (P-08, US-QS-32, issue 1911).
 */
function needsInfo(data: EquipmentData): string {
  if (data.needs.length > 0) return `${data.needs.length} offen`;
  return data.items.length === 0 ? "unbekannt" : "nichts fehlt";
}

/**
 * The parts of the equipment as one grouped list with their counts (US-QS-22, US-QS-32): what I own, the costs, what is
 * missing, the lamps with their zones and light, the sensors and the equipment wishes. Each row opens its layer. The costs
 * read "unbekannt" where no price is known, never 0 (P-08).
 */
export function EquipmentTiles({ data }: { data: EquipmentData }) {
  const sum = equipmentCosts(data.items).total.sumEur;
  const lamps = data.light.lamps.length + data.zones.unassigned.length;
  return (
    <GroupedList>
      <Part id={ITEMS_LAYER} name="Geräte" info={count(data.items.length, "Gerät", "Geräte")} />
      <Part
        id={COSTS_LAYER}
        name="Kosten"
        info={sum === null ? "unbekannt" : `${sum.toFixed(2).replace(".", ",")} €`}
      />
      <Part id={NEEDS_LAYER} name="Bedarf" info={needsInfo(data)} />
      <Part id={LAMPS_LAYER} name="Lampen und Zonen" info={count(lamps, "Lampe", "Lampen")} />
      <Part
        id={SENSORS_LAYER}
        name="Sensoren"
        info={count(data.sensors.sensors.length, "Sensor", "Sensoren")}
      />
      <Part id={WISHES_LAYER} name="Geräte-Wünsche" info={`${data.wishes.open.length} offen`} />
    </GroupedList>
  );
}
