import { equipmentCosts } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import {
  COLLECTION_DEVICES_PATH,
  READ_PAGE_PATHS,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { EquipmentData } from "../../../../equipment-api";
import table from "../../../../equipment.de.json";

const ui = texts(table);

export const COSTS_LAYER = "costs";
export const NEEDS_LAYER = "needs";
export const LAMPS_LAYER = "lamps";
export const SENSORS_LAYER = "sensors";
export const WISHES_LAYER = "wishes";
export const NEW_LAYER = "new";
export const SUBSTRATE_ROW = "substrate";
/** The form of "Bearbeiten" above the page of a device (US-EQU-01, US-QS-32): its own layer, never the blank "Neues Gerät". */
export const EDIT_LAYER = "edit";

/** The row "Geräte", so the focus finds it again on Back. */
const DEVICES_ROW_ID = "row-devices";

const count = (n: number, kind: "device" | "component" | "lamp" | "sensor") =>
  ui(`tiles.${kind}.${n === 1 ? "one" : "other"}`, { count: n });

/**
 * One topic of the equipment as one row of the flat grouped list (US-QS-22, US-QS-32, FX-35 step 5, issue 2302): its name, its
 * count or value, and a chevron. It opens the page of the topic, which is only read (SG-NAV-04). A view, not an object, so it
 * has no thumbnail. The value is the `value` of the row: one element that sits at the trailing edge on the line of the name
 * when the row is wide enough and under the name when it is narrow (200 % text), so no copy of it is hidden and the
 * accessible name holds it once.
 */
function Part(props: {
  id: string;
  to: string;
  name: string;
  info: string;
  note?: string | undefined;
}) {
  return (
    <GroupedRow
      id={layerOpenerId(props.id)}
      to={props.to}
      linkState={pushedState()}
      title={props.name}
      value={props.info}
      meta={props.note}
    />
  );
}

/** The page "Substrat" with the components of the keeper's stock (US-SUB-01). */
function Substrate({ data }: { data: EquipmentData }) {
  return (
    <Part
      id={SUBSTRATE_ROW}
      to={READ_PAGE_PATHS.substrate}
      name={ui("tiles.substrate")}
      info={count(data.substrate.stock.length, "component")}
    />
  );
}

/** The one row that stands while nothing else is recorded: the way to the substrate is there from the start (P-09). */
export function SubstrateOnly({ data }: { data: EquipmentData }) {
  return (
    <GroupedList>
      <Substrate data={data} />
    </GroupedList>
  );
}

/**
 * An empty need is unknown, not "nichts fehlt", while the derivation lacks something to start from (P-08, US-QS-32,
 * issue 1911).
 */
function needsInfo(data: EquipmentData): string {
  if (data.needs.length > 0) return ui("tiles.open", { count: data.needs.length });
  return data.needsBasis ? ui("tiles.unknown") : ui("tiles.nothingMissing");
}

/**
 * The parts of the equipment as one grouped list with their counts (US-QS-22, US-QS-32): what I own, my substrate, the costs,
 * what is missing, the lamps with their zones and light, the sensors and the equipment wishes. Each is a page that is pushed
 * from its row (SG-NAV-04). The costs
 * read "unbekannt" where no price is known, never 0 (P-08), and a sum says how many records it does not hold (US-EQU-09).
 */
export function EquipmentTiles({ data }: { data: EquipmentData }) {
  const { sumEur: sum, missing } = equipmentCosts(data.items, data.substrate.stock).total;
  const lamps = data.light.lamps.length + data.zones.unassigned.length;
  return (
    <GroupedList>
      <GroupedRow
        id={DEVICES_ROW_ID}
        to={COLLECTION_DEVICES_PATH}
        linkState={pushedState()}
        title={ui("tiles.devices")}
        value={count(data.items.length, "device")}
      />
      <Substrate data={data} />
      <Part
        id={COSTS_LAYER}
        to={READ_PAGE_PATHS.costs}
        name={ui("tiles.costs")}
        info={sum === null ? ui("tiles.unknown") : `${sum.toFixed(2).replace(".", ",")} €`}
        note={sum !== null && missing > 0 ? ui("tiles.unpriced", { count: missing }) : undefined}
      />
      <Part
        id={NEEDS_LAYER}
        to={READ_PAGE_PATHS.needs}
        name={ui("tiles.needs")}
        info={needsInfo(data)}
      />
      <Part
        id={LAMPS_LAYER}
        to={READ_PAGE_PATHS.lamps}
        name={ui("tiles.lamps")}
        info={count(lamps, "lamp")}
      />
      <Part
        id={SENSORS_LAYER}
        to={READ_PAGE_PATHS.sensors}
        name={ui("tiles.sensors")}
        info={count(data.sensors.sensors.length, "sensor")}
      />
      <Part
        id={WISHES_LAYER}
        to={READ_PAGE_PATHS.equipmentWishes}
        name={ui("tiles.wishes")}
        info={ui("tiles.open", { count: data.wishes.open.length })}
      />
    </GroupedList>
  );
}
