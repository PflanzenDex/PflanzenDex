import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { ApiError, LightZone } from "../../shared/light-api/light-api";
import { ErrorMessage } from "../../shared/ui/message/message";
import { useDeleteWithFocus } from "../../shared/ui/delete-with-focus/use-delete-with-focus";
import { ZoneForm, type ZoneInput } from "../zones-view/zones-view";
import { zoneLabel } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../light.de.json";

const t = texts(table);

type Save = (e: ZoneInput) => Promise<ApiError | null>;

/** The id of the layer that changes one zone (`?sheet=zone-<id>`, US-QS-19). */
export const zoneLayerId = (id: string) => `zone-${id}`;

/**
 * The layer that changes one light zone (US-QS-19, US-LIC-05): the form, and deleting, which lives only here and asks
 * first. A refused deletion (zone in use) stays in the layer with its reason (P-10). A deleted zone leaves the focus on
 * the heading of the list view (`useDeleteWithFocus`).
 */
export function ZoneLayer(props: {
  zone: LightZone;
  onUpdate: Save;
  onDelete: () => Promise<ApiError | null>;
}) {
  const { zone } = props;
  const { closeLayer } = useLayer(zoneLayerId(zone.id));
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const remove = useDeleteWithFocus(props.onDelete);
  return (
    <LayerSheet id={zoneLayerId(zone.id)} title={t("zoneLayer.title")}>
      <div className="flex flex-col gap-4">
        <ZoneForm
          start={zone}
          onCancel={closeLayer}
          onSave={async (e) => {
            const f = await props.onUpdate(e);
            if (!f) closeLayer();
            return f;
          }}
        />
        {error && <ErrorMessage error={error} />}
        {asking ? (
          <div className="flex flex-col gap-3">
            <p>{t("zoneLayer.ask", { name: zoneLabel(zone.name) })}</p>
            <Button
              type="button"
              variant="destructive"
              onClick={() =>
                void remove().then((f) => {
                  setError(f);
                  if (!f) closeLayer();
                  else setAsking(false);
                })
              }
            >
              {t("zoneLayer.confirm", { name: zoneLabel(zone.name) })}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setAsking(false)}>
              {t("zoneLayer.cancel")}
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="destructive-plain"
            onClick={() => {
              setError(null);
              setAsking(true);
            }}
          >
            {t("zoneLayer.delete")}
          </Button>
        )}
      </div>
    </LayerSheet>
  );
}
