import { EQUIPMENT_TYPE_SUBSTRATE, equipmentPrefillOf } from "@pflanzendex/core";
import { useHeldWrite } from "@/shared/feedback/undo-row/use-held-write";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import { createKey, entityKey, useWriteAction, type OnBuffered } from "../../../shared/data";
import table from "../../equipment.de.json";
import {
  buyEquipmentWish,
  createEquipmentWish,
  discardEquipmentWish,
  type EquipmentPrefill,
  type EquipmentWishInput,
  type EquipmentWishRow,
} from "./wishes-api";

const t = texts(table);
type Token = () => Promise<string | undefined>;

export interface WishActions {
  busy: boolean;
  /** Resolves true when the wish was saved, so the form can be emptied. */
  onCreate: (input: EquipmentWishInput, onBuffered?: OnBuffered) => Promise<boolean>;
  onBuy: (wish: EquipmentWishRow) => void;
  /** "Verwerfen": the wish waits for the end of its undo window, then the discard is sent (SG-FEED-03). */
  onDiscard: (wish: EquipmentWishRow) => void;
  onUndo: (wish: EquipmentWishRow) => void;
  /** The wishes in their undo window: their row says "Verworfen · Rückgängig". */
  held: ReadonlySet<string>;
  /** Held, or sent and not reloaded yet: no longer listed as open. */
  hidden: ReadonlySet<string>;
}

type Loaded = readonly EquipmentWishRow[];

/** The discard waits for the undo window: the app has no operation that reopens an equipment wish (SG-FEED-03, Q-28). */
function useDiscard(api: string, token: Token, onWritten: () => void, open: Loaded) {
  return useHeldWrite<EquipmentWishRow>(
    token,
    onWritten,
    {
      send: (tok, wish, options) => discardEquipmentWish(api, tok, wish.id, options),
      scope: (wish) => entityKey("equipment-wish", wish.id, "discard"),
      result: t("wishes.group.discarded.short"),
      said: (wish) => t("wishes.discarded", { name: wish.name }),
      undone: () => t("wishes.restored"),
    },
    open,
  );
}

/**
 * The writes on equipment wishes (US-EQU-08). "Gekauft" writes nothing: it hands the prefill of the wish row to the
 * equipment form through `page.onPrefill` and the wish moves to "Gekauft" only when the device is saved (`useRecord`,
 * `useMarkBought`; issue 1977). A substrate wish is no device: "Gekauft" marks it bought at once and the server sets the
 * stock of its component to "vorhanden" (US-SUB-01). The result of a write is said to the live region and shows at its
 * row (SG-FEED-01, SG-FEED-04); a refusal is shown by the caller. "Verwerfen" is held for the undo window (`useDiscard`),
 * over the `open` wishes the page has loaded.
 */
export function useWishActions(
  api: string,
  token: Token,
  onWritten: () => void,
  page: { open: Loaded; onPrefill: (prefill: EquipmentPrefill, wish: EquipmentWishRow) => void },
) {
  const say = useSay();
  const write = useWriteAction(token, onWritten, (message, kind) => {
    if (kind !== "error") say(message);
  });
  const discard = useDiscard(api, token, onWritten, page.open);
  const actions: WishActions = {
    busy: write.running,
    onCreate: async (input, onBuffered) => {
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
        onBuffered,
      );
      return saved;
    },
    onBuy: (wish) => {
      if (wish.equipmentType !== EQUIPMENT_TYPE_SUBSTRATE)
        return page.onPrefill(equipmentPrefillOf(wish), wish);
      void write.run(
        (tok, opts) => buyEquipmentWish(api, tok, wish.id, opts),
        t("wishes.boughtStock", { name: wish.name }),
        entityKey("equipment-wish", wish.id, "buy"),
      );
    },
    onDiscard: (wish) => discard.remove(wish, page.open.indexOf(wish)),
    onUndo: (wish) => discard.undo(wish.id),
    held: new Set(discard.held.map((h) => h.key)),
    hidden: discard.hidden,
  };
  return {
    actions,
    error: write.error,
    failures: write.failures,
    discardError: discard.error,
    discardFailures: discard.failures,
  };
}
