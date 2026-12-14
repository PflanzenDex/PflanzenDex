import type { ReactNode } from "react";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { ApiError } from "../../../../../shared/data";
import { EquipmentForm } from "../../../../equipment-form/equipment-form";
import type { ChangeInput } from "../../../../equipment-form/row-fields";
import type { EquipmentData } from "../../../../equipment-api";
import { NeedsView } from "../../../../overviews/needs-view/needs-view";
import { RecommendationsView } from "../../../../overviews/needs-view/recommendations-view/recommendations-view";
import { NEW_WISH_LAYER, WishesView } from "../../../../overviews/wishes-view/wishes-view";
import { WishForm } from "../../../../overviews/wishes-view/wish-form/wish-form";
import type { EquipmentFill } from "../../../../equipment-form/equipment-form";
import type { useWishActions } from "../../../../overviews/wishes-view/use-wish-actions";
import { ItemLayer } from "../../item-layer/item-layer";
import { EditLayer } from "../../item-layer/edit-layer/edit-layer";
import {
  CostsPart,
  Items,
  LampsPart,
  SensorsPart,
  type Delete,
  type Fill,
  type Lamps,
} from "../equipment-parts/equipment-parts";
import type { useUpdate } from "../../use-change/use-update";
import {
  COSTS_LAYER,
  ITEMS_LAYER,
  LAMPS_LAYER,
  NEEDS_LAYER,
  NEW_LAYER,
  SENSORS_LAYER,
  WISHES_LAYER,
} from "../../tiles/equipment-tiles/equipment-tiles";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../equipment.de.json";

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
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {props.outcome}
          <WishesView wishes={props.data.wishes} actions={props.actions} />
        </div>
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
        <div className="flex flex-col gap-4">
          <NeedsView needs={data.needs} unknown={data.items.length === 0} fill={fill} />
          <RecommendationsView data={data} />
        </div>
      </LayerSheet>
      <LayerSheet id={LAMPS_LAYER} title={t("layers.lamps")}>
        {/* The two lists carry visible labels, 24 px apart (SG-HEAD-03, SG-SHAPE-07, issue 1939). */}
        <div className="flex flex-col gap-6">
          {props.outcome}
          <LampsPart data={data} lamps={lamps} fill={fill} />
        </div>
      </LayerSheet>
      <LayerSheet id={SENSORS_LAYER} title={t("layers.sensors")}>
        <div className="flex flex-col gap-3">
          {props.outcome}
          <SensorsPart data={data} lamps={lamps} fill={fill} />
        </div>
      </LayerSheet>
    </>
  );
}

/**
 * The layers of the equipment (US-QS-22): the list of what I own (paged), the costs, the needs, the lamps with their zones
 * and light, the sensors, the wishes and the form. Each mounts its content only while it is open. The record layer holds
 * "Bearbeiten" and "Gerät löschen" and the edit layer its form (US-QS-32).
 */
export function EquipmentLayers(props: {
  data: EquipmentData;
  lamps: Lamps;
  wishes: Wishes;
  prefill: EquipmentFill | null;
  /** Opens the form with what a list or a need names: the kind, for a lamp its light zone (US-QS-32). */
  fill: Fill;
  /** The refusal of a write inside a layer; the screen behind it is covered (P-10). */
  outcome: ReactNode;
  running: boolean;
  error: ApiError | null;
  onSend: (input: ChangeInput) => Promise<boolean>;
  update: ReturnType<typeof useUpdate>;
  del: Delete;
}) {
  const { data, lamps, fill } = props;
  return (
    <>
      <LayerSheet id={ITEMS_LAYER} title={t("layers.items")}>
        <div className="flex flex-col gap-3">
          {props.outcome}
          <Items data={data} del={props.del} fill={fill} />
        </div>
      </LayerSheet>
      <ItemLayer data={data} lamps={lamps} outcome={props.outcome} onDelete={props.del.remove} />
      <EditLayer data={data} update={props.update} />
      <PartLayers data={data} lamps={lamps} fill={fill} outcome={props.outcome} />
      <WishLayers data={data} actions={props.wishes.actions} outcome={props.outcome} />
      <LayerSheet id={NEW_LAYER} title={t("layers.new")}>
        <EquipmentForm
          prefill={props.prefill}
          zones={data.zones.zones}
          running={props.running}
          message={null}
          error={props.error}
          onSend={props.onSend}
        />
      </LayerSheet>
    </>
  );
}
