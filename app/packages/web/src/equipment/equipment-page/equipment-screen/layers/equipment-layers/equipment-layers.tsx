import type { ReactNode } from "react";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { EquipmentData } from "../../../../equipment-api";
import { NeedsView } from "../../../../overviews/needs-view/needs-view";
import { RecommendationsView } from "../../../../overviews/needs-view/recommendations-view/recommendations-view";
import { NEW_WISH_LAYER, WishesView } from "../../../../overviews/wishes-view/wishes-view";
import { WishForm } from "../../../../overviews/wishes-view/wish-form/wish-form";
import type { useWishActions } from "../../../../overviews/wishes-view/use-wish-actions";
import { NewForm } from "../new-form/new-form";
import type { useRecord } from "../../use-record/use-record";
import {
  CostsPart,
  LampsPart,
  SensorsPart,
  type Fill,
  type Lamps,
} from "../equipment-parts/equipment-parts";
import {
  COSTS_LAYER,
  LAMPS_LAYER,
  NEEDS_LAYER,
  NEW_LAYER,
  SENSORS_LAYER,
  WISHES_LAYER,
} from "../../tiles/equipment-tiles/equipment-tiles";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../equipment.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

type Wishes = ReturnType<typeof useWishActions>;

/**
 * The form of a new equipment wish as a layer of its own (US-EQU-08, issue 1154): saving closes it, so the keeper is back
 * at the wishes, where the new one is listed.
 */
function NewWishLayer(props: { actions: Wishes["actions"] }) {
  const { closeLayer } = useLayer(NEW_WISH_LAYER);
  const { actions } = props;
  return (
    <LayerSheet id={NEW_WISH_LAYER} title={t("layers.newWish")}>
      <WishForm
        busy={actions.busy}
        onCreate={async (input) => {
          const saved = await actions.onCreate(input);
          if (saved) closeLayer();
          return saved;
        }}
      />
    </LayerSheet>
  );
}

/** The wishes and, above them, the form of a new one (US-EQU-08, issue 1154). */
function WishLayers(props: {
  data: EquipmentData;
  actions: Wishes["actions"];
  outcome: ReactNode;
}) {
  return (
    <>
      <LayerSheet id={WISHES_LAYER} title={t("layers.wishes")}>
        {/* As high as its content, so the layer scrolls and the wishes below the first are reachable (issue 1940). */}
        <Stack>
          {props.outcome}
          <WishesView wishes={props.data.wishes} actions={props.actions} />
        </Stack>
      </LayerSheet>
      <NewWishLayer actions={props.actions} />
    </>
  );
}

/** The layers of the costs, the needs, the lamps and the sensors: each as high as its content, so the layer scrolls (issue 1940). */
function PartLayers(props: { data: EquipmentData; lamps: Lamps; fill: Fill; outcome: ReactNode }) {
  const { data, lamps, fill } = props;
  return (
    <>
      <LayerSheet id={COSTS_LAYER} title={t("layers.costs")}>
        <CostsPart data={data} fill={fill} />
      </LayerSheet>
      <LayerSheet id={NEEDS_LAYER} title={t("layers.needs")}>
        {/* The needs and, below them, the recommendations, each as high as its content: the layer scrolls (issue 1940). */}
        <PageSections>
          <NeedsView needs={data.needs} unknown={data.needsBasis} fill={fill} />
          <RecommendationsView data={data} />
        </PageSections>
      </LayerSheet>
      <LayerSheet id={LAMPS_LAYER} title={t("layers.lamps")} editsStored>
        {/* One list: a section per zone with a visible label, 24 px apart (SG-HEAD-03, SG-SHAPE-07, issue 1939). The sheet edits stored values, so the title takes the focus on a touch screen (SG-SHEET-07). */}
        <Stack>
          {props.outcome}
          <LampsPart data={data} lamps={lamps} fill={fill} />
        </Stack>
      </LayerSheet>
      <LayerSheet id={SENSORS_LAYER} title={t("layers.sensors")}>
        <Stack>
          {props.outcome}
          <SensorsPart data={data} lamps={lamps} fill={fill} />
        </Stack>
      </LayerSheet>
    </>
  );
}

/** The blank form "Neues Gerät" (`?sheet=new`, US-EQU-01), over the equipment and over the page of the list. */
export function NewLayer(props: { data: EquipmentData; record: ReturnType<typeof useRecord> }) {
  return (
    <LayerSheet id={NEW_LAYER} title={t("layers.new")}>
      <NewForm zones={props.data.zones.zones} record={props.record} />
    </LayerSheet>
  );
}

/**
 * The layers of the equipment (US-QS-22): the costs, the needs, the lamps with their zones and light, the sensors, the wishes
 * and the blank form "Neues Gerät". Each mounts its content only while it is open. The list of what I own and a device are
 * pages of their own (`DevicesPage`, `DevicePage`), not layers; the form "Bearbeiten" is the layer of the device's page.
 */
export function EquipmentLayers(props: {
  data: EquipmentData;
  lamps: Lamps;
  wishes: Wishes;
  /** The recording of "Neues Gerät" (US-QS-32). */
  record: ReturnType<typeof useRecord>;
  /** Opens the form with what a list or a need names: the kind, for a lamp its light zone (US-QS-32). */
  fill: Fill;
  /** The refusal of a write inside a layer; the screen behind it is covered (P-10). */
  outcome: ReactNode;
}) {
  const { data, lamps, fill } = props;
  return (
    <>
      <PartLayers data={data} lamps={lamps} fill={fill} outcome={props.outcome} />
      <WishLayers data={data} actions={props.wishes.actions} outcome={props.outcome} />
      <NewLayer data={data} record={props.record} />
    </>
  );
}
