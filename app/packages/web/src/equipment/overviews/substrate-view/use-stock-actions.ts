import { useRef } from "react";
import {
  EQUIPMENT_TYPE_SUBSTRATE,
  type SubstrateComponent,
  type SupplyLevel,
} from "@pflanzendex/core";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import { useHeldWrite } from "@/shared/feedback/undo-row/use-held-write";
import { texts } from "@/shared/lib/text-rules/texts";
import { useSay } from "@/shared/platform/announcer/use-say";
import {
  appendKey,
  entityKey,
  todayLocal,
  useWriteAction,
  type KeyScope,
  type OnBuffered,
  type Response,
  type WriteOptions,
} from "../../../shared/data";
import equipmentTable from "../../equipment.de.json";
import { createEquipmentWish } from "../wishes-view/wishes-api";
import {
  addToStock,
  removeStock,
  setStockSupply,
  updateStock,
  type StockDetails,
  type StockEntry,
} from "./substrate-api";
import table from "./substrate-view.de.json";

const t = texts(table);
const equipment = texts(equipmentTable);
type Token = () => Promise<string | undefined>;

/** The wish of "Auf die Wunschliste" (US-SUB-01): of type `Substrate`, linked to the component. */
const wishOf = (entry: StockEntry) => ({
  equipmentType: EQUIPMENT_TYPE_SUBSTRATE,
  name: entry.name,
  componentId: entry.componentId,
});

export interface StockActions {
  busy: boolean;
  /** The save of "Bearbeiten" runs. */
  saving: boolean;
  /** Each write resolves with whether the server saved it; a refusal shows at the page or layer (P-10). */
  onAdd: (component: SubstrateComponent) => Promise<boolean>;
  onSupply: (entry: StockEntry, supply: SupplyLevel) => Promise<boolean>;
  onSave: (entry: StockEntry, details: StockDetails, onBuffered?: OnBuffered) => Promise<boolean>;
  onWish: (entry: StockEntry) => void;
  /** Waits for the end of its undo window, then the entry is deleted (SG-FEED-03). */
  onRemove: (entry: StockEntry, index: number) => void;
  onUndoRemove: (id: string) => void;
  held: readonly Held<StockEntry>[];
  /** Held, or removed and not reloaded yet: no longer part of the stock. */
  hidden: ReadonlySet<string>;
}

/** The removal waits for the undo window: the server deletes the entry for good. */
function useRemove(api: string, token: Token, onWritten: () => void, stock: readonly StockEntry[]) {
  return useHeldWrite<StockEntry>(
    token,
    onWritten,
    {
      send: (tok, entry, options) => removeStock(api, tok, entry.id, options),
      scope: (entry) => entityKey("component-stock", entry.id, "remove"),
      done: "component_stock.not_found",
      result: t("remove.done"),
      said: (entry) => t("remove.said", { name: entry.name }),
      undone: (entry) => t("remove.undone", { name: entry.name }),
    },
    stock,
  );
}

/** The write hook of the stock, and a run that says nothing itself: the row of a supply says its result (SG-FEED-02). */
function useStockWrite(token: Token, onWritten: () => void) {
  const say = useSay();
  const quiet = useRef(0);
  const write = useWriteAction(token, onWritten, (message, kind) => {
    if (kind !== "error" && quiet.current === 0) say(message);
  });
  const saved = async (
    send: (token: string, options: WriteOptions) => Promise<Response<unknown>>,
    success: string,
    scope: KeyScope,
    how: { silent?: boolean; onBuffered?: OnBuffered | undefined } = {},
  ) => {
    let ok = false;
    // A depth, not a flag: a run that ends must not end the silence of another one that is still going.
    quiet.current += how.silent ? 1 : 0;
    try {
      await write.run(
        async (tok, options) => {
          const r = await send(tok, options);
          ok = r.ok;
          return r;
        },
        success,
        scope,
        how.onBuffered,
      );
    } finally {
      quiet.current -= how.silent ? 1 : 0;
    }
    return ok;
  };
  return { write, saved };
}

/**
 * The writes on the substrate stock (US-SUB-01): add, supply, details, "Auf die Wunschliste" and removal. They live in the
 * body of the equipment page, so a held removal outlasts a change between its sub pages. The save of "Bearbeiten" has its
 * own write, so its refusal stands in its form only (P-10).
 */
export function useStockActions(
  api: string,
  token: Token,
  onWritten: () => void,
  stock: readonly StockEntry[],
) {
  const { write, saved } = useStockWrite(token, onWritten);
  const edit = useStockWrite(token, onWritten);
  const remove = useRemove(api, token, onWritten, stock);
  const actions: StockActions = {
    busy: write.running,
    saving: edit.write.running,
    onAdd: (component) =>
      saved(
        (tok, options) => addToStock(api, tok, component.id, options),
        t("add.added", { name: component.name }),
        appendKey("component-stock", component.id, `add:${todayLocal()}`),
      ),
    onSupply: (entry, supply) =>
      saved(
        (tok, options) => setStockSupply(api, tok, { id: entry.id, supply }, options),
        equipment("supply.saved", { name: entry.name }),
        entityKey("component-stock", entry.id, `supply:${supply}`),
        { silent: true },
      ),
    onSave: (entry, details, onBuffered) =>
      edit.saved(
        (tok, options) => updateStock(api, tok, { id: entry.id, details }, options),
        t("edit.saved", { name: details.ownName ?? entry.componentName }),
        entityKey("component-stock", entry.id, "update"),
        { onBuffered },
      ),
    onWish: (entry) =>
      void saved(
        (tok, options) => createEquipmentWish(api, tok, wishOf(entry), options),
        t("wish.added", { name: entry.name }),
        appendKey("component-stock", entry.id, "wish"),
      ),
    onRemove: (entry, index) => remove.remove(entry, index),
    onUndoRemove: remove.undo,
    held: remove.held,
    hidden: remove.hidden,
  };
  return {
    actions,
    error: write.error,
    failures: write.failures,
    editError: edit.write.error,
    editFailures: edit.write.failures,
    removeError: remove.error,
    removeFailures: remove.failures,
  };
}
