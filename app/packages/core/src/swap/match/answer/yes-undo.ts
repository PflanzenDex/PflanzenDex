import { appError, defineOperation, failed, idField, ok, shape } from "../../../kernel";
import type { ExchangeDependencies } from "../../exchange";

/**
 * Takes back my Yes on a match card (US-TAU-02, P-03): the request is deleted on both sides while the giver cannot see it
 * yet (`visibleFrom` in the future). The offer is a card of the deck again (US-TAU-03). After the window the request is
 * the giver's and stays; the refusal is `swap.undo_window_closed` and nothing is deleted. A request that is not mine, or
 * none, is `swap.not_found` (P-04, P-05). The same Idempotency-Key replays the first answer (US-QS-03).
 */
export const matchYesUndo = (deps: Pick<ExchangeDependencies, "swaps">, clock: () => Date) =>
  defineOperation<{ offerId: string }, { undone: true }>({
    name: "swap.match_yes_undo",
    schema: shape({ offerId: idField("offerId") }),
    run: async ({ userId }, input) => {
      const r = await deps.swaps.undoRequest(userId, input.offerId, clock().toISOString());
      if (r === "undone") return ok({ undone: true });
      return failed(appError(r === "window_closed" ? "swap.undo_window_closed" : "swap.not_found"));
    },
  });
