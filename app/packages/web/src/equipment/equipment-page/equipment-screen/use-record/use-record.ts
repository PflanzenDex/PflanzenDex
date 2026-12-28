import { useRef, useState } from "react";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useSay } from "@/shared/platform/announcer/use-say";
import { isOnline } from "@/shared/platform/browser/network";
import { texts } from "@/shared/lib/text-rules/texts";
import { createKey, useWriteAction, type SaveTap } from "../../../../shared/data";
import { recordEquipment, type EquipmentInput } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import type { EquipmentFill } from "../../../equipment-form/equipment-form";
import { useMarkBought } from "../../../overviews/wishes-view/use-mark-bought";
import type { EquipmentWishRow } from "../../../overviews/wishes-view/wishes-api";
import { NEW_LAYER } from "../tiles/equipment-tiles/equipment-tiles";

const t = texts(table);

/** What the open form takes over, and the wish that "Gekauft" opened it for: the one belongs to the other (US-EQU-08). */
type Filled = { readonly prefill: EquipmentFill; readonly wish: EquipmentWishRow | null };

/**
 * Recording equipment from the layer "Neues Equipment" (US-QS-22): the saved record is announced, shows in the list and the
 * counts behind, and closes the layer (SG-FEED-01); a refusal keeps it open at its field (P-10). `prefill` comes from "Gekauft" on a wish (US-EQU-08).
 * The wish moves to "Gekauft" only after its device was saved (issue 1977): the layer closes first, then the second write
 * runs and its result is said together with the first, once (SG-FEED-04); a refusal of the second shows in place (`bought`),
 * the device stays saved (P-10). "Abbrechen" writes nothing, so the wish stays open.
 * The layer is always the form of a new record: the form of a stored record is its own layer, `?sheet=edit` (US-QS-32).
 */
export function useRecord(
  api: string,
  token: () => Promise<string | undefined>,
  onWritten: () => void,
) {
  const say = useSay();
  // With a wish that waits for its "Gekauft" the device write stays quiet: one message follows after both writes.
  const wishWaits = useRef(false);
  const write = useWriteAction(token, onWritten, (message, kind) => {
    if (kind !== "error" && !wishWaits.current) say(message);
  });
  const bought = useMarkBought(api, token, onWritten);
  const layer = useLayer(NEW_LAYER);
  const [filled, setFilled] = useState<Filled | null>(null);
  const send = async (input: EquipmentInput, tap: SaveTap): Promise<boolean> => {
    const used = filled;
    const wish = used?.wish ?? null;
    // Offline the buffer says each result when it delivers it; one message of ours would claim too much.
    const online = isOnline();
    let saved = false;
    wishWaits.current = wish !== null;
    await write.run(
      async (tok, opts) => {
        const r = await recordEquipment(api, tok, input, opts);
        saved = r.ok;
        return r;
      },
      t("item.saved", { name: input.name }),
      // A create (a record is added): the operation only, the form is the body (US-QS-03).
      createKey("equipment", "record"),
      tap.onBuffered,
    );
    wishWaits.current = false;
    if (!saved) return false;
    // A delivery after the keeper moved on leaves the sheet, and a newer "Gekauft" its wish (US-QS-32).
    setFilled((now) => (now === used ? null : now));
    if (tap.stays()) layer.closeLayer();
    if (wish) {
      const marked = await bought.mark(wish);
      if (online)
        say(t(marked ? "record.savedBought" : "record.savedWishOpen", { name: input.name }));
    }
    return true;
  };
  // `from` is the control that opens the form: Abbrechen and the saved form return the focus to it (WCAG 2.4.3).
  // `wish` is set by "Gekauft": the wish that moves to "Gekauft" once the device is saved (US-EQU-08).
  const fill = (
    p: EquipmentFill,
    from?: HTMLElement | null,
    wish: EquipmentWishRow | null = null,
  ) => {
    setFilled({ prefill: p, wish });
    layer.openLayer(from);
  };
  // The plain button opens the form blank: an earlier preset that was cancelled does not come back (US-QS-32).
  const openBlank = (from?: HTMLElement | null) => {
    setFilled(null);
    layer.openLayer(from);
  };
  return { write, send, prefill: filled?.prefill ?? null, fill, openLayer: openBlank, bought };
}
