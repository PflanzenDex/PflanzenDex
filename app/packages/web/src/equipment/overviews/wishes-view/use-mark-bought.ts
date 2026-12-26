import { entityKey, useWriteAction } from "../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import { buyEquipmentWish, type EquipmentWishRow } from "./wishes-api";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/**
 * "Gekauft" of an equipment wish as the write after the device was saved (US-EQU-08, issue 1977): the operation is idempotent, so a
 * repeated call changes nothing. The caller says the result, once, because it knows whether the device was saved too (SG-FEED-04);
 * a refusal shows in place, from `error` (P-10, SG-FEED-01). Resolves true when the wish is marked.
 */
export function useMarkBought(api: string, token: Token, onWritten: () => void) {
  const write = useWriteAction(token, onWritten, () => undefined);
  const mark = async (wish: EquipmentWishRow): Promise<boolean> => {
    let marked = false;
    await write.run(
      async (tok, opts) => {
        const r = await buyEquipmentWish(api, tok, wish.id, opts);
        marked = r.ok;
        return r;
      },
      t("wishes.bought", { name: wish.name }),
      entityKey("equipment-wish", wish.id, "buy"),
    );
    return marked;
  };
  return { mark, error: write.error, failures: write.failures };
}
