// In-memory ports of the care writes for tests (US-KI-14).
import type { TreatmentItem, TreatmentPort } from "./refs/treatment-ref";

/** The day on which a treatment in `done` was ticked off. */
export const DONE_ON = "2026-12-28";

/** The treatments of each account; `done` holds the ids that are ticked off. */
export class InMemoryTreatmentPort implements TreatmentPort {
  readonly done = new Set<string>();

  constructor(private readonly rows: Readonly<Record<string, readonly TreatmentItem[]>> = {}) {}

  private grouped(userId: string, ids: readonly string[], done: boolean) {
    const own = (this.rows[userId] ?? []).filter(
      (t) => ids.includes(t.specimenId) && this.done.has(t.id) === done,
    );
    return new Map(
      ids.map((id) => [id, own.filter((t) => t.specimenId === id)] as const),
    ) as ReadonlyMap<string, readonly TreatmentItem[]>;
  }

  async open(userId: string, ids: readonly string[]) {
    return this.grouped(userId, ids, false);
  }

  async doneMany(userId: string, ids: readonly string[]) {
    return this.grouped(userId, ids, true);
  }

  async findMany(userId: string, ids: readonly string[]) {
    return (this.rows[userId] ?? [])
      .filter((t) => ids.includes(t.id))
      .map((t) => (this.done.has(t.id) ? { ...t, doneAt: DONE_ON } : t));
  }
}

/** The care part of the names of the inbox for tests without a draft that needs it. */
export const NO_CARE_NAMES = {
  treatments: new InMemoryTreatmentPort(),
  moveTargets: async () => new Map<string, string | null>(),
  measurementsById: async () => [],
  newPlantLocations: async (_userId: string, plants: readonly unknown[]) => plants.map(() => null),
};
