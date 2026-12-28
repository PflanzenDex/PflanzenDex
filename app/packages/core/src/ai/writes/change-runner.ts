// A change through the AI client names only what changes (US-KI-15), while the operation of the app's form takes every field
// and reads a missing one as empty. This runner fills in the current values right before the operation runs: at the call,
// or when the keeper adopts the draft. So a rename never takes away a light zone, not even one set in between (P-10).
import { ok } from "../../kernel";
import type { WriteRunner } from "./write-runner";

type Values = Readonly<Record<string, unknown>>;

export interface ChangeOptions {
  /** The fields of the entry as they are now; `null` when the account has no such entry (P-04). */
  readonly current: (userId: string, id: unknown) => Promise<Values | null>;
  /** Valid values for the required fields: they stand in where the client gave none, so the check judges only what it gave. */
  readonly sample: Values;
}

/** The same operation, for an input that holds the target's `id` and the changed fields. */
export function changeRunner(runner: WriteRunner, opt: ChangeOptions): WriteRunner {
  return {
    name: runner.name,
    schema: (input) => {
      const checked = runner.schema({ ...opt.sample, ...(input as Values) });
      return checked.ok ? ok(input) : checked;
    },
    run: async (userId, input, key) => {
      const given = input as Values;
      const now = await opt.current(userId, given["id"]);
      // Without an entry the sample passes the check, and the operation itself answers `not_found`.
      return runner.run(userId, { ...opt.sample, ...now, ...given }, key);
    },
  };
}
