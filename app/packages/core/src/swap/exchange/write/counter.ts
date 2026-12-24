import {
  appError,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  shape,
  textField,
  type ErrorCode,
} from "../../../kernel";
import { OFFER_LIMITS } from "../../offer";
import type { ExchangeDependencies, SwapCounterOutcome } from "../types";

const REFUSAL: Record<Exclude<SwapCounterOutcome, "ok">, ErrorCode> = {
  not_found: "swap.not_found",
  not_allowed: "swap.not_allowed",
  counter_closed: "swap.counter_closed",
  friendship_ended: "swap.friendship_ended",
  counter_not_allowed: "swap.counter_not_allowed",
  counter_unknown: "specimen.not_found",
  counter_not_shared: "swap.counter_not_shared",
};

interface Input {
  swapId: string;
  counterSpecimenId: string | null;
  counterText: string | null;
}

/**
 * Changes the counter-offer of the caller's open request (US-SOZ-10, issue 2999, P-03): the requester replaces the
 * specimen and/or the free text, or takes the counter-offer back (no specimen, no text). It is possible only while the
 * giver has not answered (`requested`); the rules of the request apply (`swap.counter_not_allowed` for a gift,
 * `specimen.not_found`, `swap.counter_not_shared`). A change the giver can see is recorded once for the giver's notice
 * (US-SOZ-12); a change made before the giver can see the request is silent. A repeated counter-offer changes nothing.
 * Nothing is written on a refusal, except that a request behind an ended friendship is canceled (`swap.friendship_ended`).
 */
export const swapCounter = (deps: Pick<ExchangeDependencies, "swaps">) =>
  defineOperation<Input, { readonly swapId: string; readonly changed: boolean }>({
    name: "swap.counter",
    schema: shape({
      swapId: idField("swapId"),
      counterSpecimenId: orNull(idField("counterSpecimenId")),
      counterText: orNull(textField("counterText", OFFER_LIMITS.note)),
    }),
    run: async ({ userId }, input) => {
      const r = await deps.swaps.changeCounter(userId, input.swapId, {
        specimenId: input.counterSpecimenId,
        text: input.counterText,
      });
      return r.outcome === "ok"
        ? ok({ swapId: input.swapId, changed: r.changed })
        : failed(appError(REFUSAL[r.outcome]));
    },
  });
