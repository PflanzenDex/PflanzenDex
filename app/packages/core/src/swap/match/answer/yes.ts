import { appError, defineOperation, failed, idField, ok, orNull, shape } from "../../../kernel";
import { SWAP_REQUEST_REFUSAL, type ExchangeDependencies } from "../../exchange";
import { yesVisibleFrom } from "./hold";
import type { MatchAnswers } from "./types";

/**
 * `requested`: the swap request exists now, with `visibleFrom` as the instant the giver sees it (US-TAU-03);
 * `already_requested`: I already had an open request on this offer (`swapId` and `visibleFrom` are `null`).
 */
export interface MatchYesResult {
  readonly outcome: "requested" | "already_requested";
  readonly swapId: string | null;
  readonly visibleFrom: string | null;
}

/**
 * "Yes" on a match card (US-TAU-03, P-03): the same request as in the exchange (US-SOZ-09, same checks, states and
 * limits, DM-SOZ-03), created through the same store; for the mode `swap` the return stays open and is completed in
 * "Requests". The giver sees it only from `visibleFrom` on, 8 s after the Yes; until then the keeper can take it back
 * (`swap.match_yes_undo`, US-TAU-02). On a card that fits both ways the keeper may propose an own offer as the counter-offer
 * (`counterSpecimenId`, US-TAU-05); the store checks it like any counter-offer (own, shared with friends, only for a
 * swap). Nothing new is stored: the request is the record of the Yes (NFR-04). A second Yes on an offer that is
 * already requested is not an error but `already_requested`, so the card can say so and nothing is created twice. An offer
 * that is gone, no longer open, own or not shared with me is refused with the stable error of the exchange (P-10, P-05).
 * The giver gets the request like any other and nothing says it came from a card (US-SOZ-12). The same Idempotency-Key
 * replays the first answer (US-QS-03).
 */
export const matchYes = (
  deps: Pick<ExchangeDependencies, "swaps">,
  answers: MatchAnswers,
  clock: () => Date,
) =>
  defineOperation<{ offerId: string; counterSpecimenId: string | null }, MatchYesResult>({
    name: "swap.match_yes",
    schema: shape({
      offerId: idField("offerId"),
      counterSpecimenId: orNull(idField("counterSpecimenId")),
    }),
    run: async ({ userId }, input) => {
      const visibleFrom = yesVisibleFrom(clock());
      const r = await deps.swaps.request(
        userId,
        input.offerId,
        { specimenId: input.counterSpecimenId, text: null },
        visibleFrom,
      );
      // The request is the record of the Yes (NFR-04): an earlier Later or No on this offer is replaced by it.
      if (r.outcome === "requested") {
        await answers.remove(userId, input.offerId);
        return ok({ outcome: "requested", swapId: r.swapId, visibleFrom });
      }
      if (r.outcome === "already_requested") {
        await answers.remove(userId, input.offerId);
        return ok({ outcome: "already_requested", swapId: null, visibleFrom: null });
      }
      return failed(appError(SWAP_REQUEST_REFUSAL[r.outcome]));
    },
  });
