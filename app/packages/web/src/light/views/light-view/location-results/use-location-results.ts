import { useRef, useState } from "react";
import { useUndo, type Held } from "@/shared/feedback/undo-row/use-undo";
import { returnFocus } from "@/shared/platform/routing/route-focus/view-start";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError, LightData, LightLocation } from "../../../shared/light-api/light-api";
import { zoneName } from "../../../shared/texts";
import type { LocationInput } from "../../../zones/locations-view/locations-view";
import type { LightActions } from "../light-view";
import table from "../../../light.de.json";

const ui = texts(table);

/** What the list shows in place of the changes of a location: the deleted rows with their undo, the plants that moved. */
export interface LocationResults {
  /** Deleted locations, each kept in its place for the undo window (SG-FEED-03). */
  readonly deleted: readonly Held<LightLocation>[];
  /** Locations whose save moved plants to another zone; the line says how many (Q-139). */
  readonly moved: readonly Held<LightLocation>[];
  /** The location whose undo runs (a second tap does nothing), and the refusal of an undo, shown at its row (P-10). */
  readonly undoing: string | null;
  readonly refused: { readonly id: string; readonly error: ApiError } | null;
  remove(location: LightLocation): Promise<ApiError | null>;
  update(
    location: LightLocation,
    e: LocationInput,
    plants: number | null,
  ): Promise<ApiError | null>;
  undo(location: LightLocation): void;
}

/** What a zone change did to the plants of a location, in a sentence: "6 Pflanzen stehen jetzt in „Zone 2“." */
function movedText(plants: number, zone: string | null): string {
  const one = plants === 1 ? "one" : "other";
  return zone === null
    ? ui(`location.movedNone.${one}`, { count: plants })
    : ui(`location.moved.${one}`, { count: plants, zone });
}

/** The line for a save that moves plants to another zone, or null when no plant moves (Q-139). */
function zoneChangeLine(
  data: LightData,
  s: LightLocation,
  e: LocationInput,
  plants: number | null,
): string | null {
  const target = e.lightZoneId === null ? null : zoneName(data.zones, e.lightZoneId);
  const moves = e.lightZoneId !== s.lightZoneId && (e.lightZoneId === null || target !== null);
  return plants && moves ? movedText(plants, target) : null;
}

/**
 * The results of the writes on a location that stay in the list (US-LIC-05, SG-FEED-01, SG-FEED-03): a delete keeps the
 * row in its place as "Gelöscht · Rückgängig" for `UNDO_MS`, and a save that moves plants to another zone says so under its
 * row (Q-139). Both are said once to the live region by the hold. The undo sets the location up again through the create
 * operation (P-03), then gives it to the archived plants that lost the old one (a delete does not wait for them, owner
 * decision 2026-12-13); a refusal of either step shows at the row, not as a toast (SG-FEED-01).
 */
export function useLocationResults(data: LightData, actions: LightActions): LocationResults {
  const deleted = useUndo<LightLocation>();
  const moved = useUndo<LightLocation>();
  const [undoing, setUndoing] = useState<string | null>(null);
  const [refused, setRefused] = useState<LocationResults["refused"]>(null);
  // Per deleted location: the archived plants that lost it, and the new location once an undo set it up (US-LIC-05).
  const lost = useRef(new Map<string, readonly string[]>());
  const made = useRef(new Map<string, string>());

  const entry = (s: LightLocation, undoable: boolean) => [
    {
      key: s.id,
      group: s.id,
      item: s,
      index: data.locations.findIndex((l) => l.id === s.id),
      undoable,
    },
  ];

  return {
    deleted: deleted.held,
    moved: moved.held,
    undoing,
    refused,
    remove: (s) =>
      actions.locationDelete(s.id, (archived) => {
        lost.current.set(s.id, archived);
        made.current.delete(s.id);
        deleted.hold(
          entry(s, true),
          ui("locationDelete.result"),
          ui("locationDelete.said", { name: s.name }),
        );
      }),
    update: (s, e, plants) => {
      const line = zoneChangeLine(data, s, e, plants);
      if (line === null) return actions.locationUpdate(s.id, e);
      return actions.locationUpdate(s.id, e, () =>
        moved.hold(entry(s, false), line, `${ui("location.saved")} ${line}`),
      );
    },
    undo: (s) => {
      if (undoing !== null) return;
      setUndoing(s.id);
      setRefused(null);
      const input: LocationInput = { name: s.name, lightZoneId: s.lightZoneId, kind: s.kind };
      void actions
        .locationRestore(s.id, input, {
          plants: lost.current.get(s.id) ?? [],
          made: made.current.get(s.id) ?? null,
          setUp: (id) => made.current.set(s.id, id),
          released: () => deleted.release(s.id),
        })
        .then((f) => {
          setUndoing(null);
          if (f) setRefused({ id: s.id, error: f });
          // The undo row is gone: the focus goes to the start of the view, as after the delete itself.
          else returnFocus(null);
        });
    },
  };
}
