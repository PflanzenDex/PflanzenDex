import { useState } from "react";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useSay } from "@/shared/platform/announcer/use-say";
import { createKey, useWriteAction } from "../../../../shared/data";
import { recordEquipment, type EquipmentInput, type EquipmentRow } from "../../../equipment-api";
import type { EquipmentFill } from "../../../equipment-form/equipment-form";
import { NEW_LAYER } from "../tiles/equipment-tiles/equipment-tiles";

/**
 * Recording equipment from the layer "Neues Equipment" (US-QS-22): the saved record is announced, shows in the list and the
 * counts behind, and closes the layer (SG-FEED-01); a refusal keeps it open at its field (P-10). `prefill` comes from "Gekauft" on a wish (US-EQU-08).
 * "Bearbeiten" on a record opens the same layer with that record in `editing` (US-QS-32); every other opener clears it.
 */
export function useRecord(
  api: string,
  token: () => Promise<string | undefined>,
  onWritten: () => void,
) {
  const say = useSay();
  const write = useWriteAction(token, onWritten, (message, kind) => {
    if (kind !== "error") say(message);
  });
  const layer = useLayer(NEW_LAYER);
  const [prefill, setPrefill] = useState<EquipmentFill | null>(null);
  const [editing, setEditing] = useState<EquipmentRow | null>(null);
  const send = async (input: EquipmentInput): Promise<boolean> => {
    let saved = false;
    await write.run(
      async (t, opts) => {
        const r = await recordEquipment(api, t, input, opts);
        saved = r.ok;
        return r;
      },
      `Gerät „${input.name}“ gesichert.`,
      // A create (a record is added): the operation only, the form is the body (US-QS-03).
      createKey("equipment", "record"),
    );
    if (saved) {
      setPrefill(null);
      layer.closeLayer();
    }
    return saved;
  };
  // `from` is the control that opens the form: Abbrechen and the saved form return the focus to it (WCAG 2.4.3).
  const fill = (p: EquipmentFill, from?: HTMLElement | null) => {
    setPrefill(p);
    setEditing(null);
    layer.openLayer(from);
  };
  // The plain button opens the form blank: an earlier preset that was cancelled does not come back (US-QS-32).
  const openBlank = (from?: HTMLElement | null) => {
    setPrefill(null);
    setEditing(null);
    layer.openLayer(from);
  };
  // The form of "Neues Gerät", filled with the stored record; the saved change closes it (US-QS-32, Q-102).
  const edit = (item: EquipmentRow, from?: HTMLElement | null) => {
    setPrefill(null);
    setEditing(item);
    layer.openLayer(from);
  };
  return { write, send, prefill, editing, fill, edit, openLayer: openBlank };
}
