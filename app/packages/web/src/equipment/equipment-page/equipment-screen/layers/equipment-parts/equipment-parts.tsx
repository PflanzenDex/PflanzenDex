import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { texts } from "@/shared/lib/text-rules/texts";
import { kindFill } from "../../../../equipment-form/kind-fill";
import type { EquipmentFill } from "../../../../equipment-form/equipment-form";
import type { EquipmentData } from "../../../../equipment-api";
import { CostsView } from "../../../../overviews/costs-view/costs-view";
import { SensorsView } from "../../../../overviews/sensors-view/sensors-view";
import { ZonesView } from "../../../../overviews/zones-view/zones-view";
import type { useLampActions } from "../../../lamp-actions/lamp-actions";
import table from "../../../../equipment.de.json";

const t = texts(table);

export type Lamps = ReturnType<typeof useLampActions>;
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

export function CostsPart({ data, fill }: { data: EquipmentData; fill: Fill }) {
  const { items, substrate } = data;
  if (items.length + substrate.stock.length > 0)
    return <CostsView items={items} stock={substrate.stock} />;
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
