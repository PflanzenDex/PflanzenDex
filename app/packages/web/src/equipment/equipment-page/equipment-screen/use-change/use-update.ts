import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useWriteAction, type OnBuffered } from "../../../../shared/data";
import type { ChangeInput } from "../../../equipment-form/row-fields";
import table from "../../../equipment.de.json";
import { updateEquipment } from "./change-api";

const t = texts(table);

/**
 * "Bearbeiten" saves the form of a record (US-QS-32, Q-102): the saved record is announced and shows in its list and in the
 * costs and counts behind it (the page reloads); a refusal stays at its field of the form (P-10). Resolves true when saved,
 * so the layer of the form can close.
 */
export function useUpdate(
  api: string,
  token: () => Promise<string | undefined>,
  onWritten: () => void,
) {
  const say = useSay();
  const write = useWriteAction(token, onWritten, (message, kind) => {
    if (kind !== "error") say(message);
  });
  const send = async (id: string, input: ChangeInput, onBuffered?: OnBuffered) => {
    let saved = false;
    await write.run(
      async (tok, options) => {
        const r = await updateEquipment(api, tok, { id, input }, options);
        saved = r.ok;
        return r;
      },
      t("item.saved", { name: input.name }),
      entityKey("equipment", id, "update"),
      onBuffered,
    );
    return saved;
  };
  return { write, send };
}
