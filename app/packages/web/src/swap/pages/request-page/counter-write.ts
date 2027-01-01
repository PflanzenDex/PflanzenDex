import type { SwapSide } from "@pflanzendex/core";
import { entityKey, type OnBuffered, type useWriteAction } from "../../../shared/data";
import type { RequestInput } from "../../api/exchange-api";
import { changeCounter } from "../../api/swaps-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";

const t = texts(table);

/**
 * The write of the requester's change of the counter-offer (US-SOZ-10, issue 2999): the whole counter-offer goes out, the
 * repeat-guard key belongs to the action on this swap (US-QS-03). A change says what comes next (P-09); a counter-offer that
 * equals the stored one is told as such through `tell` (P-10). Answers `true` once the server wrote or accepted it, so the
 * choice can close; a refusal is shown by its code at the page's notice and keeps the choice.
 */
export function counterWrite(
  write: ReturnType<typeof useWriteAction>,
  api: string,
  s: SwapSide,
  tell: (text: string) => void,
): (input: RequestInput, onBuffered: OnBuffered) => Promise<boolean> {
  return async (input, onBuffered) => {
    let written = false;
    await write.run(
      async (tk, opts) => {
        const r = await changeCounter({ api, token: tk }, s.swapId, input, opts);
        if (r.ok) {
          written = true;
          if (!r.value.changed) tell(t("swap.done.counterSame"));
        }
        return r;
      },
      t("swap.done.counter"),
      // Set-state of one swap: the operation only; the whole counter-offer is the body (US-QS-03).
      entityKey("swap", s.swapId, "counter"),
      onBuffered,
    );
    return written;
  };
}
