import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { EquipmentData } from "../../../../equipment-api";
import { NEW_WISH_LAYER } from "../../../../overviews/wishes-view/wishes-view";
import { WishForm } from "../../../../overviews/wishes-view/wish-form/wish-form";
import type { useWishActions } from "../../../../overviews/wishes-view/use-wish-actions";
import { NewForm } from "../new-form/new-form";
import type { useRecord } from "../../use-record/use-record";
import { NEW_LAYER } from "../../tiles/equipment-tiles/equipment-tiles";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../equipment.de.json";

const t = texts(table);

/**
 * The form of a new equipment wish as a layer of its own (US-EQU-08, issue 1154): saving closes it, so the keeper is back
 * at the wishes, where the new one is listed.
 */
export function NewWishLayer(props: { actions: ReturnType<typeof useWishActions>["actions"] }) {
  const { closeLayer } = useLayer(NEW_WISH_LAYER);
  const { actions } = props;
  return (
    <LayerSheet id={NEW_WISH_LAYER} title={t("layers.newWish")}>
      <WishForm
        busy={actions.busy}
        onCreate={async (input, tap) => {
          const saved = await actions.onCreate(input, tap.onBuffered);
          if (saved && tap.stays()) closeLayer();
          return saved;
        }}
      />
    </LayerSheet>
  );
}

/** The blank form "Neues Gerät" (`?sheet=new`, US-EQU-01), over the equipment, over the page of the list and its topics. */
export function NewLayer(props: { data: EquipmentData; record: ReturnType<typeof useRecord> }) {
  return (
    <LayerSheet id={NEW_LAYER} title={t("layers.new")}>
      <NewForm zones={props.data.zones.zones} record={props.record} />
    </LayerSheet>
  );
}
