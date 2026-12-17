import { equipmentPrefillOf } from "@pflanzendex/core";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import { createKey, entityKey, useWriteAction } from "../../../shared/data";
import table from "../../equipment.de.json";
import type { WishActions } from "./wishes-view";
import {
  createEquipmentWish,
  discardEquipmentWish,
  type EquipmentPrefill,
  type EquipmentWishRow,
} from "./wishes-api";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/**
 * The writes on equipment wishes (US-EQU-08). "Gekauft" writes nothing: it hands the prefill of the wish row to the
 * equipment form through `onPrefill` and the wish moves to "Gekauft" only when the device is saved (`useRecord`,
 * `useMarkBought`; issue 1977). The result of a write is said to the live region and shows at its row (SG-FEED-01,
 * SG-FEED-04); a refusal is shown by the caller.
 */
export function useWishActions(
  api: string,
  token: Token,
  onWritten: () => void,
  onPrefill: (prefill: EquipmentPrefill, wish: EquipmentWishRow) => void,
) {
  const say = useSay();
  const write = useWriteAction(token, onWritten, (message, kind) => {
    if (kind !== "error") say(message);
  });
  const actions: WishActions = {
    busy: write.running,
    onCreate: async (input) => {
      let saved = false;
      await write.run(
        async (tok, opts) => {
          const r = await createEquipmentWish(api, tok, input, opts);
          saved = r.ok;
          return r;
        },
        t("wishes.created", { name: input.name }),
        // A create: the operation only, the form is the body (US-QS-03).
        createKey("equipment-wish", "create"),
      );
      return saved;
    },
    onBuy: (wish) => onPrefill(equipmentPrefillOf(wish), wish),
    onDiscard: (wish) =>
      void write.run(
        (tok, opts) => discardEquipmentWish(api, tok, wish.id, opts),
        t("wishes.discarded", { name: wish.name }),
        entityKey("equipment-wish", wish.id, "discard"),
      ),
  };
  return { actions, error: write.error, failures: write.failures };
}
