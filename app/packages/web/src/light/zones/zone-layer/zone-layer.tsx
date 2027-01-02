import { useId, useState } from "react";
import { Button } from "@/shared/ui/button.with-write";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError, LightZone, Response, ZoneUser } from "../../shared/light-api/light-api";
import { useDeleteWithFocus } from "../../shared/ui/delete-with-focus/use-delete-with-focus";
import { ZoneForm, type ZoneInput } from "../zones-view/zones-view";
import { Refusal, UsedBy, useZoneUsers } from "./zone-used-by/zone-used-by";
import { InView } from "../../shared/ui/in-view/in-view";
import table from "../../light.de.json";

const t = texts(table);

type Save = (e: ZoneInput) => Promise<ApiError | null>;

/** The id of the layer that changes one zone (`?sheet=zone-<id>`, US-QS-19). */
export const zoneLayerId = (id: string) => `zone-${id}`;

/**
 * The content of the sheet of a zone: the form, and the delete as a red plain button after it (SG-BTN-03), apart from the
 * bar of the form. Deleting asks nothing (Q-122, SG-SHEET-06): an unused zone is gone at once and its row offers the undo.
 * A zone that anything uses has the button off, and the reason stands under it before the tap (SG-BTN-05, issue 1917); a
 * refusal that comes after a tap (the read had failed, or something changed meanwhile) stands there in the same place.
 */
function ZoneSheet(props: {
  zone: LightZone;
  onUpdate: Save;
  onDelete: () => Promise<ApiError | null>;
  deleting: boolean;
  loadUsers: () => Promise<Response<readonly ZoneUser[]>>;
  close: () => void;
}) {
  const { zone, close } = props;
  const users = useZoneUsers(props.loadUsers);
  const [error, setError] = useState<ApiError | null>(null);
  const reason = useId();
  const inUse = users !== null && users.length > 0;
  return (
    <PageSections>
      <ZoneForm
        start={zone}
        onCancel={close}
        onSave={async (e) => {
          const f = await props.onUpdate(e);
          if (!f) close();
          return f;
        }}
      />
      <Button
        type="button"
        variant="destructive-plain"
        disabled={inUse}
        writing={props.deleting}
        needsNetwork
        aria-describedby={inUse ? reason : undefined}
        onClick={() => {
          setError(null);
          void props.onDelete().then((f) => {
            setError(f);
            if (!f) close();
          });
        }}
      >
        {t("zoneLayer.delete")}
      </Button>
      {inUse && <UsedBy id={reason} users={users} zone={zone} variant="info" />}
      {error && (
        <InView>
          <Refusal error={error} zone={zone} />
        </InView>
      )}
    </PageSections>
  );
}

/**
 * The layer that changes one light zone (US-QS-19, US-LIC-05). A deleted zone leaves the focus on the heading of the list
 * view (`useDeleteWithFocus`).
 */
export function ZoneLayer(props: {
  zone: LightZone;
  onUpdate: Save;
  onDelete: () => Promise<ApiError | null>;
  loadUsers: () => Promise<Response<readonly ZoneUser[]>>;
}) {
  const { zone } = props;
  const { closeLayer } = useLayer(zoneLayerId(zone.id));
  const remove = useDeleteWithFocus(props.onDelete);
  return (
    <LayerSheet id={zoneLayerId(zone.id)} title={t("zoneLayer.title")}>
      <ZoneSheet
        zone={zone}
        onUpdate={props.onUpdate}
        onDelete={remove.remove}
        deleting={remove.running}
        loadUsers={props.loadUsers}
        close={closeLayer}
      />
    </LayerSheet>
  );
}
