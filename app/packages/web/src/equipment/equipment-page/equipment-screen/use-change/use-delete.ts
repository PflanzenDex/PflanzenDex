import { useHeldWrite } from "@/shared/feedback/undo-row/use-held-write";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey } from "../../../../shared/data";
import type { EquipmentRow } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import { deleteEquipment } from "./change-api";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * "Gerät löschen" (US-QS-32, SG-FEED-03, Q-102, Q-122): the record leaves every list and count at once and its row says
 * "Gelöscht · Rückgängig" for `UNDO_MS`. The deletion itself is a hard delete without an undo on the server, so the request
 * is sent only when the window ends or the keeper leaves the page (`useHeldWrite`). A record that is gone already
 * (`equipment.not_found`) counts as deleted. `items` are the records the page has loaded.
 */
export function useDelete(
  api: string,
  token: Token,
  onWritten: () => void,
  items: readonly EquipmentRow[],
) {
  return useHeldWrite(
    token,
    onWritten,
    {
      send: (tok, item, options) => deleteEquipment(api, tok, item.id, options),
      scope: (item) => entityKey("equipment", item.id, "delete"),
      done: "equipment.not_found",
      result: t("item.deleted"),
      said: (item) => t("item.deleteSaid", { name: item.name }),
      undone: (item) => t("item.deleteUndone", { name: item.name }),
    },
    items,
  );
}
