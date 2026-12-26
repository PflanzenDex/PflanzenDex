import { defineOperation, idField, shape } from "../../../kernel";
import { titleOf } from "../../candidates";
import { wishAnswer } from "../wish-answer";
import type { WishRow, WishStore } from "../../types";

export interface WishReopenDependencies {
  readonly wishes: Pick<WishStore, "reopen">;
}

/** What "Wieder offen" did and what comes next (P-09, P-10): the wish is back on the wishlist with all its fields. */
export interface WishReopenResult {
  readonly wish: WishRow;
  /** `false`: the wish was open already, nothing was written. */
  readonly changed: boolean;
  readonly hint: { readonly text: string; readonly nextAction: string };
}

const schema = shape({ wishId: idField("wishId") });

const ERROR = {
  not_found: "wish.not_found",
  has_specimen: "wish.has_specimen",
  name_taken: "wish.reopen_name_taken",
} as const;

const NEXT_ACTION =
  "Öffne ihn dort und tippe auf „Gekauft“ oder „Wunsch verwerfen“, sobald du dich entschieden hast.";

function hintFor(wish: WishRow, changed: boolean): WishReopenResult["hint"] {
  const title = titleOf(wish);
  return {
    text: changed
      ? `„${title}“ ist wieder offen und steht auf der Wunschliste.`
      : `„${title}“ ist schon offen; es wurde nichts geändert. Du findest ihn auf der Wunschliste.`,
    nextAction: NEXT_ACTION,
  };
}

/**
 * Sets a discarded wish, or a bought wish without a specimen, back to open (US-WUN-03, "Wieder offen"):
 * `status = wishlist`. It leaves "Verworfen" or "Gekauft" and is in the candidate list again (FR-WUN-02); every other
 * field stays (P-10). No confirmation is asked, because "Gekauft" and "Wunsch verwerfen" undo it. Idempotent: an open
 * wish is answered with `changed: false` and not written; the same Idempotency-Key replays the first answer (US-QS-03).
 * A bought wish that is linked to a specimen is refused with `wish.has_specimen` and stays bought: the plant exists.
 * Only open wishes hold a name (FR-WUN-06): when another open wish holds it, the answer is `wish.reopen_name_taken` and nothing
 * changes. A wish of another account looks like an unknown one: `wish.not_found` (P-04). Not offered to the AI client.
 */
export const wishReopen = (deps: WishReopenDependencies) =>
  defineOperation({
    name: "wish.reopen",
    schema,
    run: async ({ userId }, input) =>
      wishAnswer(await deps.wishes.reopen(userId, input.wishId), ERROR, hintFor),
  });
