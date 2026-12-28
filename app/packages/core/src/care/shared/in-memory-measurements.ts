import type {
  MeasurementChange,
  MeasurementStore,
  MeasurementValues,
  MeasurementRow,
  RestoreRefusal,
  RestoreValues,
} from "../measurements/types";

/** Digits of the counter part of a generated test id (a UUID's last group). */
const ID_COUNTER_DIGITS = 12;

/** In-memory adapter for tests only; the real adapter lives in `db`. */
export class InMemoryMeasurements implements MeasurementStore {
  readonly rows: (MeasurementRow & { userId: string })[] = [];
  writes = 0;

  constructor(private readonly ownership: Readonly<Record<string, readonly string[]>>) {}

  async list(userId: string, specimenId: string): Promise<readonly MeasurementRow[]> {
    return this.rows
      .map((z, i) => ({ z, i }))
      .filter(({ z }) => z.userId === userId && z.specimenId === specimenId)
      .sort((a, b) => b.z.date.localeCompare(a.z.date) || b.i - a.i)
      .map(({ z: { userId: owner, ...row } }) => {
        void owner;
        return row;
      });
  }

  async listMany(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly MeasurementRow[]>> {
    const found = new Map<string, readonly MeasurementRow[]>();
    for (const id of specimenIds) {
      const rows = await this.list(userId, id);
      if (rows.length > 0) found.set(id, rows);
    }
    return found;
  }

  async lastFor(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, MeasurementRow>> {
    const last = new Map<string, MeasurementRow>();
    for (const id of specimenIds) {
      const [newest] = await this.list(userId, id);
      if (newest) last.set(id, newest);
    }
    return last;
  }

  async lastPhotoFor(userId: string, specimenIds: readonly string[]) {
    const found = new Map<string, { id: string; date: string; photo: string }>();
    for (const id of specimenIds) {
      const [newest] = (await this.list(userId, id)).filter((z) => z.photo);
      if (newest?.photo) found.set(id, { id: newest.id, date: newest.date, photo: newest.photo });
    }
    return found;
  }

  async findOnDate(userId: string, specimenId: string, date: string) {
    const [newest] = (await this.list(userId, specimenId)).filter((z) => z.date === date);
    return newest ?? null;
  }

  async get(userId: string, measurementId: string): Promise<MeasurementRow | null> {
    const row = this.rows.find((z) => z.userId === userId && z.id === measurementId);
    if (!row) return null;
    const { userId: owner, ...rest } = row;
    void owner;
    return rest;
  }

  async assess(
    userId: string,
    measurementId: string,
    rating: {
      quality: MeasurementRow["quality"];
      note: string | null;
      ratedBy: MeasurementRow["ratedBy"];
    },
  ): Promise<boolean> {
    const row = this.rows.find((z) => z.userId === userId && z.id === measurementId);
    if (!row) return false;
    this.rows[this.rows.indexOf(row)] = { ...row, ...rating };
    return true;
  }

  async setPhoto(
    userId: string,
    measurementId: string,
    photo: string,
    { replace } = { replace: true },
  ): Promise<boolean> {
    const row = this.rows.find((z) => z.userId === userId && z.id === measurementId);
    if (!row || (row.photo !== null && !replace)) return false;
    this.rows[this.rows.indexOf(row)] = { ...row, photo };
    return true;
  }

  /** Ids are UUIDs, as the database has them (`idField` of the operations refuses other ids). */
  private ids = 0;

  async create(userId: string, w: MeasurementValues): Promise<MeasurementRow | "specimen_unknown"> {
    this.writes += 1;
    if (!this.ownership[userId]?.includes(w.specimenId)) return "specimen_unknown";
    this.ids += 1;
    const id = `00000000-0000-4000-8000-${String(this.ids).padStart(ID_COUNTER_DIGITS, "0")}`;
    const row: MeasurementRow = { ...w, id, photo: null };
    this.rows.push({ ...row, userId });
    return row;
  }

  /** Calls of `correct`, `remove` and `restore` (US-WAC-08 tests count the writes, idempotency). */
  edits = 0;

  async correct(
    userId: string,
    measurementId: string,
    change: MeasurementChange,
  ): Promise<MeasurementRow | null> {
    this.edits += 1;
    const row = this.rows.find((z) => z.userId === userId && z.id === measurementId);
    if (!row) return null;
    Object.assign(row, { date: change.date, value: change.value });
    const { userId: owner, ...rest } = row;
    void owner;
    return rest;
  }

  async remove(
    userId: string,
    measurementId: string,
    deletedAt: Date,
  ): Promise<MeasurementRow | null> {
    this.edits += 1;
    const index = this.rows.findIndex((z) => z.userId === userId && z.id === measurementId);
    if (index < 0) return null;
    const [removed] = this.rows.splice(index, 1);
    if (!removed) return null;
    const { userId: owner, ...rest } = removed;
    void owner;
    this.deleted.push({ userId, row: rest, deletedAt });
    return rest;
  }

  /** Deleted rows until the purge: the snapshot `restore` takes back (US-WAC-08). */
  readonly deleted: {
    readonly userId: string;
    readonly row: MeasurementRow;
    readonly deletedAt: Date;
  }[] = [];

  async restore(userId: string, values: RestoreValues): Promise<MeasurementRow | RestoreRefusal> {
    this.edits += 1;
    if (this.rows.some((z) => z.id === values.id)) return "id_taken";
    const deleted = this.deleted.find((d) => d.userId === userId && d.row.id === values.id);
    if (!deleted) return "not_found";
    if (!this.ownership[userId]?.includes(values.specimenId)) return "specimen_unknown";
    this.deleted.splice(this.deleted.indexOf(deleted), 1);
    const row: MeasurementRow = { ...values, photo: deleted.row.photo };
    this.rows.push({ ...row, userId });
    return row;
  }

  async purgeDeleted(
    userId: string,
    measurementId: string,
    deletedAt: Date,
    removePhoto: (photo: string) => Promise<void>,
  ): Promise<boolean> {
    this.edits += 1;
    const deleted = this.deleted.find(
      (d) =>
        d.userId === userId &&
        d.row.id === measurementId &&
        d.deletedAt.getTime() === deletedAt.getTime(),
    );
    if (!deleted) return false;
    if (deleted.row.photo) await removePhoto(deleted.row.photo);
    this.deleted.splice(this.deleted.indexOf(deleted), 1);
    return true;
  }
}
