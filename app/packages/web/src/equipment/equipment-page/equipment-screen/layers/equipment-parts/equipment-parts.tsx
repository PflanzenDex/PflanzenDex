import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { kindFill } from "../../../../equipment-form/kind-fill";
import type { EquipmentFill } from "../../../../equipment-form/equipment-form";
import type { EquipmentData } from "../../../../equipment-api";
import { CostsView } from "../../../../overviews/costs-view/costs-view";
import { SensorsView } from "../../../../overviews/sensors-view/sensors-view";
import { ZonesView } from "../../../../overviews/zones-view/zones-view";
import type { useLampActions } from "../../../lamp-actions/lamp-actions";
import { DeviceList } from "../device-list/device-list";
import { ITEMS_LAYER } from "../../tiles/equipment-tiles/equipment-tiles";
import type { useDelete } from "../../use-change/use-delete";
import table from "../../../../equipment.de.json";

const t = texts(table);

export type Lamps = ReturnType<typeof useLampActions>;
export type Delete = ReturnType<typeof useDelete>;
export type Fill = (prefill: EquipmentFill, from: HTMLElement) => void;

/**
 * A part with nothing recorded says so in one line and offers the step it asks for as one tinted action (US-QS-32,
 * SG-STATE-01, P-09): the action opens "Neues Gerät" with the kind, and for a lamp the zone, already set.
 */
function Nothing(props: { text: string; action: string; fill: Fill; type: EquipmentFill["type"] }) {
  return (
    <EmptySection
      text={props.text}
      action={{
        label: props.action,
        onClick: (event) => props.fill(kindFill(props.type), event.currentTarget),
      }}
    />
  );
}

export function Items(props: { data: EquipmentData; del: Delete; fill: Fill }) {
  const { data, del } = props;
  const rows = placeHeld(data.items, del.held, (item) => item.id);
  if (rows.length === 0)
    return (
      <Nothing
        text={t("items.none.line")}
        action={t("items.none.action")}
        fill={props.fill}
        type=""
      />
    );
  return <DeviceList rows={rows} zones={data.zones.zones} del={del} label={t("items.label")} />;
}

/**
 * The records without a price (US-EQU-09, P-09), as rows like the list of what I own. A row keeps the list in the history,
 * so Back from the page of a device lands here again and the next price follows. Once the last one has its price the list
 * says so in one line and offers to leave it (SG-STATE-01).
 */
export function UnpricedPart(props: { data: EquipmentData; del: Delete }) {
  const { data, del } = props;
  const { closeLayer } = useLayer(ITEMS_LAYER);
  const rows = placeHeld(data.items, del.held, (item) => item.id).filter(
    (item) => item.priceEur === null,
  );
  if (rows.length === 0)
    return (
      <EmptySection
        text={t("unpriced.none")}
        action={{ label: t("unpriced.done"), onClick: closeLayer }}
      />
    );
  return (
    <DeviceList
      rows={rows}
      zones={data.zones.zones}
      del={del}
      label={t("unpriced.label")}
      replace={false}
    />
  );
}

export function CostsPart({ data, fill }: { data: EquipmentData; fill: Fill }) {
  if (data.items.length > 0) return <CostsView items={data.items} />;
  return (
    <Nothing
      text={t("costs.none.description")}
      action={t("items.none.action")}
      fill={fill}
      type=""
    />
  );
}

export function LampsPart({
  data,
  lamps,
  fill,
}: {
  data: EquipmentData;
  lamps: Lamps;
  fill: Fill;
}) {
  const none =
    data.zones.zones.length === 0 &&
    data.zones.unassigned.length === 0 &&
    data.light.lamps.length === 0;
  return (
    <>
      <ZonesView
        view={data.zones}
        light={data.light}
        actions={lamps.actions}
        lightActions={lamps.light}
        fill={fill}
      />
      {none ? (
        <Nothing
          text={t("lamps.none.line")}
          action={t("lamps.none.action")}
          fill={fill}
          type="Lamp"
        />
      ) : null}
    </>
  );
}

export function SensorsPart({
  data,
  lamps,
  fill,
}: {
  data: EquipmentData;
  lamps: Lamps;
  fill: Fill;
}) {
  if (data.sensors.sensors.length > 0)
    return <SensorsView view={data.sensors} actions={lamps.sensors} />;
  return (
    <Nothing
      text={t("sensors.none.line")}
      action={t("sensors.none.action")}
      fill={fill}
      type="Sensor"
    />
  );
}
