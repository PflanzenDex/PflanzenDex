import { useState } from "react";
import { useUndo, type Held } from "@/shared/feedback/undo-row/use-undo";
import { returnFocus } from "@/shared/platform/routing/route-focus/view-start";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError, LightData, LightZone } from "../../../shared/light-api/light-api";
import type { LightActions } from "../light-view";
import table from "../../../light.de.json";

const ui = texts(table);

/** What the list shows in place of the deleted zones: the rows with their undo (SG-FEED-03). */
export interface ZoneResults {
  /** Deleted zones, each kept in its place for the undo window. */
  readonly deleted: readonly Held<LightZone>[];
  /** The zone whose undo runs (a second tap does nothing), and the refusal of an undo, shown at its row (P-10). */
  readonly undoing: string | null;
  readonly refused: { readonly id: string; readonly error: ApiError } | null;
  remove(zone: LightZone): Promise<ApiError | null>;
  undo(zone: LightZone): void;
}

/**
 * The results of the writes on a zone that stay in the list (US-LIC-05, SG-FEED-01, SG-FEED-03): a delete keeps the row in
 * its place as "Gelöscht · Rückgängig" for `UNDO_MS` and says the result once to the live region. Deleting asks nothing
 * (Q-122): a zone that anything uses is refused at the first tap, and the refusal stays in the sheet (P-10). The undo sets
 * the zone up again through the create operation (P-03), with its limits and its place; a refusal of it shows at the row,
 * not as a toast (SG-FEED-01).
 */
export function useZoneResults(data: LightData, actions: LightActions): ZoneResults {
  const deleted = useUndo<LightZone>();
  const [undoing, setUndoing] = useState<string | null>(null);
  const [refused, setRefused] = useState<ZoneResults["refused"]>(null);
  return {
    deleted: deleted.held,
    undoing,
    refused,
    remove: (z) =>
      actions.zoneDelete(z.id, () =>
        deleted.hold(
          [
            {
              key: z.id,
              group: z.id,
              item: z,
              index: data.zones.findIndex((o) => o.id === z.id),
              undoable: true,
            },
          ],
          ui("zoneDelete.result"),
          ui("zoneDelete.said", { name: z.name }),
        ),
      ),
    undo: (z) => {
      if (undoing !== null) return;
      setUndoing(z.id);
      setRefused(null);
      const input = {
        name: z.name,
        luxCeiling: z.luxCeiling,
        ppfd: z.ppfd,
        sortOrder: z.sortOrder,
        daylight: z.daylight,
      };
      void actions
        .zoneRestore(z.id, input, () => deleted.release(z.id))
        .then((f) => {
          setUndoing(null);
          if (f) setRefused({ id: z.id, error: f });
          // The undo row is gone: the focus goes to the start of the view, as after the delete itself.
          else returnFocus(null);
        });
    },
  };
}
