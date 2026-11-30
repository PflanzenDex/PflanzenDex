import { appError, failed, ok, type ErrorCode, type Result } from "../../kernel";
import type { WishChange, WishRow } from "../types";

/** The answer of a status write on a wish: the wish, whether it changed, and what comes next (P-09, P-10). */
export interface WishStatusAnswer extends WishChange {
  readonly hint: { readonly text: string; readonly nextAction: string };
}

/**
 * The result of a status write (`wish.buy`, `wish.discard`, `wish.reopen`) from what the store answered: the change with
 * its hint, or the code of the refusal that `errors` names for the store's reason. Never a thrown error (P-03).
 */
export function wishAnswer<Reason extends string>(
  answer: WishChange | Reason,
  errors: Readonly<Record<Reason, ErrorCode>>,
  hintFor: (wish: WishRow, changed: boolean) => WishStatusAnswer["hint"],
): Result<WishStatusAnswer> {
  if (typeof answer === "string") return failed(appError(errors[answer]));
  return ok({ ...answer, hint: hintFor(answer.wish, answer.changed) });
}
