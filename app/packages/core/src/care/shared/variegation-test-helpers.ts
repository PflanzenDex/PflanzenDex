import type { Species } from "../../catalog";
import type { SpeciesSource } from "../../collection";
import type {
  VariegationChange,
  VariegationEventRow,
  VariegationEventValues,
  VariegationStore,
  VariegationTarget,
} from "../variegation/types";

// Test helpers for the variegation events (US-VAR-07) only; the real adapter lives in `db`.

/** Every species is a variegated cultivar, or none is (`variegated: false`). */
export const variegatedSpecies = (variegated = true): Pick<SpeciesSource, "find"> => ({
  find: async () => ({ id: "species-1", cultivar: variegated ? "Albo" : null }) as Species,
});

/** In-memory event store; `createdAt` counts up one second per event. */
export class InMemoryVariegation implements VariegationStore {
  readonly rows: (VariegationEventRow & { userId: string })[] = [];
  writes = 0;
  private made = 0;

  constructor(private readonly ownership: Readonly<Record<string, readonly string[]>>) {}

  private at(userId: string, specimenId: string, eventId: string): number {
    return this.rows.findIndex(
      (z) => z.userId === userId && z.specimenId === specimenId && z.id === eventId,
    );
  }

  private strip(z: VariegationEventRow & { userId: string }): VariegationEventRow {
    const { userId: owner, ...row } = z;
    void owner;
    return row;
  }

  async list(userId: string, specimenId: string): Promise<readonly VariegationEventRow[]> {
    return this.rows
      .filter((z) => z.userId === userId && z.specimenId === specimenId)
      .map((z) => this.strip(z))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  async listAll(userId: string): Promise<readonly VariegationEventRow[]> {
    return this.rows.filter((z) => z.userId === userId).map((z) => this.strip(z));
  }

  async find(userId: string, specimenId: string, eventId: string) {
    const z = this.rows[this.at(userId, specimenId, eventId)];
    return z ? this.strip(z) : null;
  }

  async create(userId: string, values: VariegationEventValues) {
    this.writes += 1;
    if (!this.ownership[userId]?.includes(values.specimenId)) return "specimen_unknown" as const;
    this.made += 1;
    const row: VariegationEventRow = {
      ...values,
      photo: null,
      id: `00000000-0000-4000-9000-${String(this.made).padStart(12, "0")}`,
      createdAt: new Date(Date.UTC(2026, 0, 1) + this.made * 1000).toISOString(),
    };
    this.rows.push({ ...row, userId });
    return row;
  }

  async update(userId: string, specimenId: string, eventId: string, change: VariegationChange) {
    const i = this.at(userId, specimenId, eventId);
    const old = this.rows[i];
    if (!old) return null;
    this.writes += 1;
    const { removePhoto, ...values } = change;
    const next = { ...old, ...values, photo: removePhoto ? null : old.photo };
    this.rows[i] = next;
    return { row: this.strip(next), removedPhoto: removePhoto ? old.photo : null };
  }

  async setPhoto(
    userId: string,
    target: VariegationTarget,
    photo: string,
    opts: { readonly replace: boolean },
  ) {
    const i = this.at(userId, target.specimenId, target.eventId);
    const old = this.rows[i];
    if (!old || (old.photo && !opts.replace)) return null;
    this.writes += 1;
    this.rows[i] = { ...old, photo };
    return { previous: old.photo };
  }

  async remove(userId: string, specimenId: string, eventId: string) {
    const i = this.at(userId, specimenId, eventId);
    const old = this.rows[i];
    if (!old) return null;
    this.writes += 1;
    this.rows.splice(i, 1);
    return { photo: old.photo };
  }
}
