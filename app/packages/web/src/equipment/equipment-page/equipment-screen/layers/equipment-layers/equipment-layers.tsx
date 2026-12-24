import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useExitValue } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import type { EquipmentData } from "../../../../equipment-api";
import { NeedsView } from "../../../../overviews/needs-view/needs-view";
import { RecommendationsView } from "../../../../overviews/needs-view/recommendations-view/recommendations-view";
import { NEW_WISH_LAYER, WishesView } from "../../../../overviews/wishes-view/wishes-view";
import { WishForm } from "../../../../overviews/wishes-view/wish-form/wish-form";
import type { useWishActions } from "../../../../overviews/wishes-view/use-wish-actions";
import { UNPRICED_FILTER } from "../../../../overviews/costs-view/costs-view";
import { NewForm } from "../new-form/new-form";
import type { useRecord } from "../../use-record/use-record";
import {
  CostsPart,
  Items,
  LampsPart,
  SensorsPart,
  UnpricedPart,
  type Delete,
  type Fill,
  type Lamps,
} from "../equipment-parts/equipment-parts";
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

/**
 * The list of what I own, with the refusal of a deletion on the page of one of its records (P-10). Opened from the costs it
 * shows the records without a price only, under their own title (`UNPRICED_FILTER`, US-EQU-09).
 */
function ItemsLayer(props: { data: EquipmentData; del: Delete; fill: Fill; outcome: ReactNode }) {
  const [params] = useSearchParams();
  const { open } = useLayer(ITEMS_LAYER);
  // Kept while the layer leaves, so its title and rows do not change under the keeper's eyes (US-QS-15).
  const filter = useExitValue(open ? (params.get("tab") ?? "") : null);
  const unpriced = filter === UNPRICED_FILTER.tab;
  return (
    <LayerSheet id={ITEMS_LAYER} title={t(unpriced ? "layers.unpriced" : "layers.items")}>
      <Stack>
        {props.outcome}
        {unpriced ? (
          <UnpricedPart data={props.data} del={props.del} />
        ) : (
          <Items data={props.data} del={props.del} fill={props.fill} />
        )}
      </Stack>
    </LayerSheet>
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
          <NeedsView needs={data.needs} unknown={data.items.length === 0} fill={fill} />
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

/**
 * The layers of the equipment (US-QS-22): the list of what I own (paged), the costs, the needs, the lamps with their zones
 * and light, the sensors, the wishes and the blank form "Neues Gerät" (`?sheet=new`, US-EQU-01). Each mounts its content only
 * while it is open. A device opens as a page of its own (`DevicePage`), not as a layer; its form "Bearbeiten" is the layer of
 * that page.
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
  del: Delete;
}) {
  const { data, lamps, fill } = props;
  return (
    <>
      <ItemsLayer data={data} del={props.del} fill={fill} outcome={props.outcome} />
      <PartLayers data={data} lamps={lamps} fill={fill} outcome={props.outcome} />
      <WishLayers data={data} actions={props.wishes.actions} outcome={props.outcome} />
      <LayerSheet id={NEW_LAYER} title={t("layers.new")}>
        <NewForm zones={data.zones.zones} record={props.record} />
      </LayerSheet>
    </>
  );
}
