// The keeper opens a staged function by tap (US-ONB-05, DM-ONB-02): the only write of the unlock rules. It stores the
// decision, never the lock state (NFR-04). A lock is no permission (FR-ONB-04), so any function may be opened at any time;
// a function the operator switched off is not known to the keeper and cannot be opened (FR-ONB-03).
import {
  appError,
  calendarDateField,
  defineOperation,
  failed,
  ok,
  shape,
  textField,
  type FeatureSet,
} from "../../../../kernel";
import { UNLOCK_FUNCTIONS } from "../unlock-registry";

export interface ManualUnlock {
  readonly id: string;
  /** Local calendar date of the tap (NFR-08). */
  readonly unlockedOn: string;
}

/**
 * Port for persistence; the adapter lives in `db` and runs as the account of the caller (P-04). A row is deleted only by
 * `remove`, the undo of a switch to style `many` (P-10): never a tap, never on a switch back.
 */
export interface ManualUnlockStore {
  list(userId: string): Promise<readonly ManualUnlock[]>;
  /** Stores the unlock once; a function that is already open keeps its first date. Returns the stored row. */
  add(
    userId: string,
    id: string,
    unlockedOn: string,
    source?: "tap" | "style_many",
  ): Promise<ManualUnlock>;
  /**
   * Deletes the rows of the functions `ids` that carry exactly this `source`, and no other row (a tap stays whatever the
   * ids say). Answers the ids it deleted.
   */
  remove(userId: string, ids: readonly string[], source: "style_many"): Promise<readonly string[]>;
}

const schema = shape({ id: textField("id", { min: 1, max: 40 }), on: calendarDateField("on") });

/**
 * Opens one function for good ("Jetzt freischalten"); repeating it changes nothing. Unknown or switched-off by the operator:
 * refused as unknown. Switched off by the keeper (US-ONB-09): refused as `onboarding.keeper_off`, an unlock never switches
 * a feature on.
 */
export const onboardingUnlockFunction = (deps: {
  unlocks: ManualUnlockStore;
  features: (userId: string) => Promise<FeatureSet>;
  /** The keeper switches that are off for the account (US-ONB-09). */
  keeperOff: (userId: string) => Promise<ReadonlySet<string>>;
}) =>
  defineOperation({
    name: "onboarding.unlock_function",
    schema,
    run: async ({ userId }, { id, on }) => {
      const found = UNLOCK_FUNCTIONS.find((f) => f.id === id);
      const switchedOff = found?.feature && !(await deps.features(userId)).has(found.feature);
      if (!found || switchedOff)
        return failed(appError("onboarding.unknown_function", { data: { id } }));
      if (found.keeperSwitch && (await deps.keeperOff(userId)).has(found.keeperSwitch))
        return failed(appError("onboarding.keeper_off", { data: { id } }));
      return ok(await deps.unlocks.add(userId, id, on));
    },
  });
