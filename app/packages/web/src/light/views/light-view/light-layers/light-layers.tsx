import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { LocationForm } from "../../../zones/locations-view/locations-view";
import { ZoneForm } from "../../../zones/zones-view/zones-view";
import type { LightData } from "../../../shared/light-api/light-api";
import type { LightActions } from "../light-view";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);

/** The layers of the management of locations and light zones (US-QS-19); each opens from the page by its id. */
export const NEW_ZONE = "new-zone";
export const NEW_LOCATION = "new-location";

/** The create form of a zone or a location; a saved entry closes the layer, so the list shows it (US-QS-19). */
export function CreateLayers(props: { data: LightData; actions: LightActions }) {
  const { data, actions } = props;
  const zone = useLayer(NEW_ZONE);
  const location = useLayer(NEW_LOCATION);
  return (
    <>
      <LayerSheet id={NEW_ZONE} title={t("lists.newZoneTitle")}>
        <ZoneForm
          onSave={async (e, clearNote) => {
            const f = await actions.zoneCreate(e, clearNote);
            if (!f) zone.closeLayer();
            return f;
          }}
          onCancel={zone.closeLayer}
        />
      </LayerSheet>
      <LayerSheet id={NEW_LOCATION} title={t("lists.newLocation")}>
        <LocationForm
          zones={data.zones}
          onSave={async (e, clearNote) => {
            const f = await actions.locationCreate(e, clearNote);
            if (!f) location.closeLayer();
            return f;
          }}
          onCancel={location.closeLayer}
        />
      </LayerSheet>
    </>
  );
}
