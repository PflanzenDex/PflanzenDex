// Treatments (US-BEH-01, DM-BEH-01). Ports for persistence; adapters live in `db` (AB-1).

/** Limits are assumptions (starting values); the database checks the same values for text. */
export const TREATMENT_LIMITS = {
  reason: { min: 1, max: 200 },
  agent: { min: 1, max: 200 },
  /** Most specimens one call takes. */
  specimens: 50,
  /** N dates of a course (default 3, US-BEH-01). */
  courseCount: { min: 1, max: 20 },
  /** T days between two dates of a course (default 7, US-BEH-01). */
  courseInterval: { min: 1, max: 365 },
} as const;

export const COURSE_DEFAULTS = { count: 3, intervalDays: 7 } as const;

/** What is stored (DM-BEH-01). Status, due text and sorting are derived (P-01). */
export interface TreatmentRow {
  readonly id: string;
  readonly specimenId: string;
  readonly reason: string;
  /** Free text; a reference to equipment follows with US-EQU-05. `null` = no agent given. */
  readonly agent: string | null;
  /** Local calendar date `YYYY-MM-DD` (NFR-08). */
  readonly dueAt: string;
  readonly done: boolean;
  /** Local calendar date the treatment was ticked off (US-BEH-03); `null` while open. */
  readonly doneAt: string | null;
  /** Shared by the dates of one course of one specimen; `null` for a single treatment. */
  readonly courseId: string | null;
}

/** What `complete` answers: the row, and whether this call set done (false when it was already done, US-QS-32). */
export type CompleteOutcome = TreatmentRow & { readonly changed: boolean };

export type TreatmentValues = Pick<
  TreatmentRow,
  "specimenId" | "reason" | "agent" | "dueAt" | "courseId"
>;

/** Every call applies to the account `userId` only (P-04). */
export interface TreatmentStore {
  /** All or nothing; a specimen of another account counts as unknown and writes nothing. */
  createMany(
    userId: string,
    values: readonly TreatmentValues[],
  ): Promise<readonly TreatmentRow[] | "specimen_unknown">;
  /** Open (not done) treatments of the named specimens of the account; specimens without one are missing. */
  open(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly TreatmentRow[]>>;
  /** One treatment of the account by its ID (FR-BEH-02); a foreign or unknown one is `null` (P-04). */
  find(userId: string, id: string): Promise<TreatmentRow | null>;
  /**
   * Ticks a treatment off with the local date `doneAt` (US-BEH-03). Idempotent: an already done treatment is returned
   * unchanged and keeps its first done date. `"unknown"` for a foreign or unknown ID.
   */
  complete(userId: string, id: string, doneAt: string): Promise<CompleteOutcome | "unknown">;
  /**
   * Clears done and the done date of one treatment of the account (the undo of "Erledigt", US-QS-32). An open treatment
   * is returned unchanged. `"unknown"` for a foreign or unknown ID. The rule which dates may be reopened is in `core`.
   */
  reopen(
    userId: string,
    id: string,
    doneOn: string,
  ): Promise<TreatmentRow | "unknown" | "not_reopenable">;
  /**
   * Moves the date of one open treatment of the account (US-BEH-01). `"done"` for one that was ticked off: it stays as
   * it is. `"unknown"` for a foreign or unknown ID.
   */
  reschedule(userId: string, id: string, dueAt: string): Promise<TreatmentRow | "unknown" | "done">;
  /** Deletes one open treatment of the account, not the other dates of its course. Answers as `reschedule` does. */
  remove(userId: string, id: string): Promise<"removed" | "unknown" | "done">;
  /** Done treatments of one specimen of the account, latest done date first (history, US-BEH-03). */
  done(userId: string, specimenId: string): Promise<readonly TreatmentRow[]>;
  /**
   * What the health of several specimens needs in one read (NFR-12): the open treatments as `open` gives them and the
   * latest done treatment of each as `done` lists it first. A specimen without one is missing from the map.
   */
  openAndLastDone(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<{
    readonly open: ReadonlyMap<string, readonly TreatmentRow[]>;
    readonly lastDone: ReadonlyMap<string, TreatmentRow>;
  }>;

  /**
   * Done treatments of the named specimens of the account, in the order of `done` per specimen (NFR-12: one read for all
   * IDs instead of one per specimen). Specimens without a done treatment, and foreign ones, are missing from the answer.
   */
  doneMany(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly TreatmentRow[]>>;
}
