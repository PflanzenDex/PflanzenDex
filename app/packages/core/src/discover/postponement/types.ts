// The postponements of Discover (US-ENT-04, US-ENT-12, DM-ENT-02): a "Später" (Later) puts a species off, and the stack
// brings it back once the keeper has decided others since. One record per account and species; only the keeper sees it
// (P-05, FR-ENT-08), and it is deleted with the account (US-ACC-04).

/** A species the keeper put off (DM-ENT-02). */
export interface Postponement {
  /** Latin name of the species, as the catalog has it. */
  readonly name: string;
  /** How often the keeper put it off, at least 1. */
  readonly times: number;
  /** Moment of the last "Später". */
  readonly postponedAt: Date;
  /** Discover decisions (Yes or No) and other postponements stored since `postponedAt`: the d of US-ENT-12. */
  readonly since: number;
}

/**
 * Port of the postponements and of the Discover decisions the stack learns from. Every call applies to the account
 * `userId` only (P-04). The adapter lives in `db`; the test double sits next to the tests.
 */
export interface PostponementStore {
  /** The account's postponements, a species with a wish included (the stack ignores those). */
  postponed(userId: string): Promise<readonly Postponement[]>;
  /** The names of the account's last Discover decisions (Yes or No), newest first, at most `limit`. */
  recentDecisions(userId: string, limit: number): Promise<readonly string[]>;
  /** Records one "Später": a new record, or one more time on the record of the species (its moment moves to `at`). */
  postpone(
    userId: string,
    values: { readonly name: string; readonly nameKey: string; readonly at: Date },
  ): Promise<void>;
}
