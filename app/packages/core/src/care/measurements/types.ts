// Measurements (US-WAC-01, DM-WAC-01). Ports for persistence; adapters live in `db` (AB-1).
import type { GrowthMeasure } from "../../catalog";
import type { SpecimenStatus } from "../../collection";
import { QUALITIES, QUALITY_CONSPICUOUS, QUALITY_ETIOLATED, type Quality } from "../../kernel";
import type { GrowthTrend } from "./growth";

// The qualities are shared vocabulary of the kernel (FR-QG-12); care exports them under its own names as before.
export { QUALITIES, QUALITY_CONSPICUOUS, QUALITY_ETIOLATED };
/** `etiolated` is "etiolated/thin", `conspicuous` marks a concern (US-WAC-02); neither counts as success (US-WAC-04). */
export type { Quality };

export const RATED_BY = ["keeper", "ai_adopted"] as const;
export type RatedBy = (typeof RATED_BY)[number];

/** Limits are assumptions (starting values); the database checks the same values. The step 0.5 is in US-WAC-01. */
export const MEASUREMENT_LIMITS = {
  value: { min: 0, max: 10_000 },
  step: 0.5,
  note: { min: 1, max: 1000 },
} as const;

/** What is stored. Rate, trend and rating of the course are derived and do not belong here (P-01). */
export interface MeasurementRow {
  readonly id: string;
  readonly specimenId: string;
  /** Lokales Kalenderdatum `JJJJ-MM-TT` (NFR-08). */
  readonly date: string;
  /** In the unit of the species' growth measure (cm). */
  readonly value: number;
  readonly quality: Quality;
  readonly note: string | null;
  readonly ratedBy: RatedBy;
  /** Object name of the processed photo (US-WAC-06, FR-WAC-09); `null` means no photo. */
  readonly photo: string | null;
}

/** A new measurement has no photo yet; the photo is attached by `measurement.photo` (US-WAC-06). */
export type MeasurementValues = Omit<MeasurementRow, "id" | "photo">;

/** The object name of a processed photo, `<uuid>.webp` (US-WAC-06); the pattern of the database check and of `media`. */
export const PHOTO_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}\.webp$/;

/** The values a correction sets (US-WAC-08); quality, note, photo and the rater are not part of it. */
export interface MeasurementChange {
  readonly date: string;
  readonly value: number;
}

/** Every call applies to the account `userId` only (P-04). */
export interface MeasurementStore {
  /** All measurements of the specimen, newest first (date, with the same date the one recorded last). */
  list(userId: string, specimenId: string): Promise<readonly MeasurementRow[]>;
  /**
   * The measurements of each named specimen of the account, in the order of `list` per specimen (NFR-12: one read for
   * all IDs instead of one per specimen). Specimens without measurements, and foreign ones, are missing from the answer.
   */
  listMany(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly MeasurementRow[]>>;
  /**
   * The last measurement of each named specimen of the account (latest date, with the same date the one recorded
   * last); specimens without a measurement or of another account are missing from the answer.
   */
  lastFor(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, MeasurementRow>>;
  /**
   * The most recent measurement that has a photo, per named specimen of the account (latest date, with the same date
   * the one recorded last); specimens without a photo are missing from the answer.
   */
  lastPhotoFor(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, { readonly id: string; readonly date: string; readonly photo: string }>
  >;
  /** The measurement of the specimen on that local date; with several the one recorded last (FR-WAC-07), else `null`. */
  findOnDate(userId: string, specimenId: string, date: string): Promise<MeasurementRow | null>;
  /** One measurement of the account by id; a foreign or unknown id gives `null` (P-04). */
  get(userId: string, measurementId: string): Promise<MeasurementRow | null>;
  /** Sets quality, note and who rated (US-KI-04); `false` if the measurement is gone or not the account's. */
  assess(
    userId: string,
    measurementId: string,
    rating: { quality: Quality; note: string | null; ratedBy: RatedBy },
  ): Promise<boolean>;
  /**
   * Sets the photo name; `false` if the measurement is gone or not the account's (nothing written, P-04), or if it has a
   * photo and `replace` is false.
   */
  setPhoto(
    userId: string,
    measurementId: string,
    photo: string,
    options?: { readonly replace: boolean },
  ): Promise<boolean>;
  /** All or nothing; a specimen of another account counts as unknown and writes nothing. */
  create(userId: string, values: MeasurementValues): Promise<MeasurementRow | "specimen_unknown">;
  /** Sets date and value (US-WAC-08); `null` if the measurement is gone or not the account's (nothing written, P-04). */
  correct(
    userId: string,
    measurementId: string,
    change: MeasurementChange,
  ): Promise<MeasurementRow | null>;
  /**
   * Removes the account's measurement and keeps it as a deleted row (US-WAC-08) with its photo name and first-created
   * time, until `purgeDeleted` drops it. Returns the row it had, the snapshot that `measurement.restore` takes back.
   * `null` if the measurement is gone or not the account's (nothing written, P-04).
   */
  remove(userId: string, measurementId: string, deletedAt: Date): Promise<MeasurementRow | null>;
  /**
   * Writes a deleted measurement back with its id, values, photo name and first-created time (US-WAC-08): the photo
   * and the time come from the deleted row, never from the caller. `"not_found"` if the account has no deleted row with
   * that id; `"id_taken"` if a row with that id exists, of any account; `"specimen_unknown"` if the specimen is not the
   * account's. Nothing is written in the refusals.
   */
  restore(userId: string, values: RestoreValues): Promise<MeasurementRow | RestoreRefusal>;
  /**
   * Drops a deleted row for good (US-WAC-08, the purge job). The photo object goes first through `removePhoto`; if that
   * throws, the row stays and the job retries. `false` if the account has no deleted row with that id and deletion time,
   * for instance because it was restored or deleted again (nothing written, P-04).
   */
  purgeDeleted(
    userId: string,
    measurementId: string,
    deletedAt: Date,
    removePhoto: (photo: string) => Promise<void>,
  ): Promise<boolean>;
}

/** What a restore takes from the caller: the values of the snapshot; the photo and the first-created time are stored. */
export type RestoreValues = Omit<MeasurementRow, "photo">;

export type RestoreRefusal = "not_found" | "id_taken" | "specimen_unknown";

/** The "Measure" view of a specimen (US-WAC-01); rate and trend are derived in `growth` (US-WAC-03, US-WAC-04). */
export interface MeasurementView {
  readonly specimenId: string;
  /** Plant or cutting (FR-WAC-05): cuttings are measured too and are marked as such. */
  readonly status: SpecimenStatus;
  /** What is measured: the growth measure of the species; `null` means "unknown" (P-08). */
  readonly growthMeasure: GrowthMeasure | null;
  /**
   * How to recognize etiolation on this species (catalog field, US-WAC-02), shown at the quality choice; `null` if the
   * species is not visible or the text is empty, never invented (P-08).
   */
  readonly etiolationSigns: string | null;
  readonly measurements: readonly MeasurementRow[];
  readonly last: MeasurementRow | null;
  /** Quality of the last measurement; `null` as long as there is none. */
  readonly lastRating: Quality | null;
  /** Rate and trend against the own history (US-WAC-03); derived, never stored (P-01). */
  readonly growth: GrowthTrend;
}
