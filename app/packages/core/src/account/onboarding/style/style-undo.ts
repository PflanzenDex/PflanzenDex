// The undo of the switch to style `many` (US-ONB-03, SG-FEED-03, SG-SHEET-06): the switch opens every locked function at
// once, so for a few seconds the keeper can take exactly that back. It is the one case where an unlock row is deleted
// (P-10): only a row that this switch wrote (`source = style_many`) and that the keeper names, never a tap.
import {
  appError,
  calendarDateField,
  defineOperation,
  described,
  failed,
  ok,
  shape,
  type ErrorDetail,
} from "../../../kernel";
import { UNLOCK_FUNCTION_IDS } from "../unlock";
import type { ManualUnlockStore } from "../unlock/open";
import { readKeeperStyle, type KeeperStyleChoice, type KeeperStyleStore } from "./style";

/** The functions the undo gives back: 1 to all functions of the registry, each known; the same id twice counts once. */
function functionIdsField(field: string) {
  const known: readonly unknown[] = UNLOCK_FUNCTION_IDS;
  const check = (value: unknown): string[] | ErrorDetail => {
    const valid =
      Array.isArray(value) &&
      value.length >= 1 &&
      value.length <= known.length &&
      value.every((id) => known.includes(id));
    return valid ? [...new Set<string>(value)] : { field, code: "input.invalid" };
  };
  return described(check, {
    type: "array",
    items: { type: "string", enum: [...UNLOCK_FUNCTION_IDS] },
    minItems: 1,
    maxItems: known.length,
  });
}

const schema = shape({ ids: functionIdsField("ids"), on: calendarDateField("on") });

/** The answer of the undo: the style it stored and the functions it locked again. */
export interface KeeperStyleUndone extends KeeperStyleChoice {
  readonly removed: readonly string[];
}

/**
 * Takes the switch to `many` back (US-ONB-03): deletes the unlock rows of `ids` that carry the source `style_many` and
 * stores `few` again with the date of the undo. Refused as `onboarding.style_not_many` while the stored style is not
 * `many` (a switch back, or another device), so it never changes a style the keeper chose since. The rows go first: if
 * the second write fails, the repeat finds the style still `many` and finishes the undo.
 */
export const onboardingUndoStyleMany = (deps: {
  styles: KeeperStyleStore;
  unlocks: ManualUnlockStore;
}) =>
  defineOperation({
    name: "onboarding.undo_style_many",
    schema,
    run: async ({ userId }, { ids, on }) => {
      if ((await readKeeperStyle(deps.styles, userId)) !== "many")
        return failed(appError("onboarding.style_not_many"));
      const removed = await deps.unlocks.remove(userId, ids, "style_many");
      return ok<KeeperStyleUndone>({ ...(await deps.styles.set(userId, "few", on)), removed });
    },
  });
