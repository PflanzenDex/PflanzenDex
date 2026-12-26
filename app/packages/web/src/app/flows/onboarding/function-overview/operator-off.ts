import { FUNCTION_NAMES } from "../../unlock/model/unlock-texts";
import type { UnlockEntry } from "../../unlock/model/unlock-api";

/**
 * "Freunde" while the operator has switched the function group `social` off for everyone (US-DEV-06, owner decision 2026-12-04,
 * issue 2778): the API leaves a function of an off feature out of the lock states (FR-ONB-03), but the tab "Freunde" stays in
 * the bar with the mark "Aus" and leads here, so the overview must answer (P-09, SG-STATE-04). The row says in one sentence that
 * the operator switched it off and that the keeper cannot switch it on; it has no switch and no link.
 */
const FRIENDS = "friends";

/** The order of the functions in the registry and in the navigation: the keys of the name table keep it. */
const ORDER = Object.keys(FUNCTION_NAMES);

/**
 * The lock states with the row of "Freunde" added where the operator switched it off: `social` is off and the API sent no
 * entry for it. A keeper's switch needs no row of its own here, because the API sends that entry as `keeper_off`.
 */
export function withOperatorOff(
  entries: readonly UnlockEntry[],
  social: boolean,
): readonly UnlockEntry[] {
  if (social || entries.some((e) => e.id === FRIENDS)) return entries;
  const row: UnlockEntry = {
    id: FRIENDS,
    state: "switched_off",
    announced: false,
    reasons: [],
    ways: [],
    mayUnlockNow: false,
  };
  const next = entries.findIndex((e) => ORDER.indexOf(e.id) > ORDER.indexOf(FRIENDS));
  return next === -1 ? [...entries, row] : [...entries.slice(0, next), row, ...entries.slice(next)];
}
