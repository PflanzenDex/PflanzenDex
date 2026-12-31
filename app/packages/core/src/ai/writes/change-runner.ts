// A change through the AI client names only what changes (US-KI-15), while the operation of the app's form takes every field
// and reads a missing one as empty. This runner fills in the current values right before the operation runs: at the call,
// or when the keeper adopts the draft, and has it write the named fields only. So a rename never takes away a light zone, not
// even one a parallel call sets between that read and the write (P-10, issue 3406).
import { ok } from "../../kernel";
import type { WriteRunner } from "./write-runner";

type Values = Readonly<Record<string, unknown>>;

export interface ChangeOptions {
  /** The fields of the entry as they are now; `null` when the account has no such entry (P-04). */
  readonly current: (userId: string, id: unknown) => Promise<Values | null>;
  /** Valid values for the required fields: they stand in where the client gave none, so the check judges only what it gave. */
  readonly sample: Values;
}

/**
 * The same operation, for an input that holds the target's `id` and the changed fields. `runnerFor` gives the operation that
 * writes only the fields in `written`; it still gets every value, so its checks and its idempotency are the form's (FR-KI-14).
 */
export function changeRunner(
  runnerFor: (written?: ReadonlySet<string>) => WriteRunner,
  opt: ChangeOptions,
): WriteRunner {
  const runner = runnerFor();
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
      const written = new Set(Object.keys(given).filter((field) => given[field] !== undefined));
      return runnerFor(written).run(userId, { ...opt.sample, ...now, ...given }, key);
    },
  };
}
