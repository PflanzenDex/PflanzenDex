// Specimens (US-BES-02, DM-BES-02). Ports for persistence and target location; adapters live in `db` and `care` (AB-1).
import type { Species } from "../../catalog";

export const SPECIMEN_STATUS = ["plant", "cutting", "archived"] as const;
export type SpecimenStatus = (typeof SPECIMEN_STATUS)[number];
// Per-value names of the statuses, for comparisons outside this file (FR-QG-12).
export const SPECIMEN_STATUS_PLANT = "plant";
export const SPECIMEN_STATUS_CUTTING = "cutting";
export const SPECIMEN_STATUS_ARCHIVED = "archived";

/** Limits are assumptions (starting values); the database checks the same values. */
export const SPECIMEN_LIMITS = {
  marker: { min: 1, max: 40 },
  name: { min: 1, max: 250 },
  archivedReason: { min: 1, max: 250 },
  // The private notes (US-BES-18): characters, counted as the database counts them; starting value (assumption).
  notes: { min: 1, max: 2000 },
} as const;

/** What gets stored. Measurements and treatment list are derived and do not belong here (P-01). */
export interface SpecimenRow {
  readonly id: string;
  readonly speciesId: string;
  readonly name: string;
  readonly marker: string | null;
  /** `null` means "unknown" (P-08): no target location known and none chosen. */
  readonly locationId: string | null;
  readonly status: SpecimenStatus;
  /** Lokales Kalenderdatum `JJJJ-MM-TT` (NFR-08). */
  readonly caughtAt: string | null;
  /** Moment the specimen was created (ISO 8601, UTC); `null` if unknown. Source of the "≈" catch date (US-POK-07). */
  readonly createdAt: string | null;
  /** Local calendar date of the archiving (NFR-08); `null` as long as the specimen is not archived (US-BES-07). */
  readonly archivedAt: string | null;
  /** Reason of the archiving (`received`, `given_away`, … or free); `null` as long as not archived. */
  readonly archivedReason: string | null;
  /** Local calendar date a cutting was repotted (US-BES-04, US-SOZ-05); `null`/missing = unknown (P-08). */
  readonly repottedAt?: string | null;
  /**
   * Own light zone of the specimen (US-LIC-02, US-BES-04): overrides the zone of location and species in the effective
   * zone. `null`/missing = not set, the zone is derived (P-08).
   */
  readonly lightZoneId?: string | null;
}

/** Archived specimens are missing from all lists and evaluations (US-BES-07); every evaluation filters with this. */
export const isActive = (row: Pick<SpecimenRow, "status">): boolean =>
  row.status !== SPECIMEN_STATUS_ARCHIVED;

export { ARCHIVED_REASONS } from "./archived-reasons";

/** A specimen with the derived lists. Both are empty until WAC and BEH supply data (never stored). */
export interface Specimen extends SpecimenRow {
  readonly measurements: readonly never[];
  readonly treatments: readonly never[];
}

/** At creation only these two statuses are possible; without a value `plant` applies (US-BES-04). */
export const CREATE_STATUS = ["plant", "cutting"] as const;
export type CreateStatus = (typeof CREATE_STATUS)[number];

export type SpecimenValues = Pick<
  SpecimenRow,
  "speciesId" | "name" | "marker" | "locationId" | "caughtAt"
> & {
  readonly status?: CreateStatus;
  /** Own light zone from the start (US-LIC-02); missing/`null` = the zone is derived. */
  readonly lightZoneId?: string | null;
  /** Private notes from the start (US-BES-18); missing/`null` = none. Never part of a read that leaves the account. */
  readonly notes?: string | null;
};

/**
 * An existing specimen that receives its marker together with a new one (US-BES-03: from the third specimen on every
 * specimen has a marker). `name` is the new name per DM-BES-03.
 */
export interface MarkerAssignment {
  readonly specimenId: string;
  readonly name: string;
  readonly marker: string;
}

/** One specimen and the location it is set to (US-PHA-03); `null` leaves it without one (the undo, US-QS-32). */
export interface LocationAssignment {
  readonly specimenId: string;
  readonly locationId: string | null;
}

/** Every call applies only to the account `userId` (P-04). The name is unique per account (case-insensitive). */
export interface SpecimenStore {
  list(userId: string): Promise<readonly SpecimenRow[]>;
  find(userId: string, id: string): Promise<SpecimenRow | null>;
  /**
   * All or nothing; with a taken name, a taken marker (per species, case-insensitive), a foreign location, a foreign
   * light zone or an unknown specimen in `assignments` nothing is written (FR-BES-03, US-BES-03). The `assignments` are written in
   * the same transaction as the new specimen.
   */
  create(
    userId: string,
    values: SpecimenValues,
    assignments?: readonly MarkerAssignment[],
  ): Promise<
    | SpecimenRow
    | "name_taken"
    | "marker_taken"
    | "location_unknown"
    | "zone_unknown"
    | "specimen_unknown"
    | "species_unknown"
  >;
  /**
   * Sets marker (`null`: none) and name of one specimen in one statement (US-BES-03); the ID and everything else stay.
   * An archived specimen stays unchanged (its name stays taken, US-BES-07); a taken marker or name changes nothing.
   */
  mark(
    userId: string,
    id: string,
    values: { readonly name: string; readonly marker: string | null },
  ): Promise<SpecimenRow | "not_found" | "archived" | "name_taken" | "marker_taken">;
  /**
   * Sets status, date and reason in one statement (US-BES-07). An already archived specimen stays unchanged, so that
   * date and reason of the first archiving are not overwritten (P-10).
   */
  archive(
    userId: string,
    id: string,
    reason: string | null,
    date: string,
  ): Promise<SpecimenRow | "not_found" | "already_archived">;
  /**
   * The repot (US-BES-04, US-BES-19), one transaction: a cutting becomes a plant with `date` as its repot day, a plant
   * stays one; `date` is appended to the repot history and clears the open repot observations (`null` = unknown: only a
   * cutting may go without it, a plant then answers `day_unknown`). `chosenDate` (`null` = none) answers `before_caught`
   * when the catch date lies after it (issue 1103). An archived specimen answers `archived`.
   */
  repot(
    userId: string,
    id: string,
    date: string | null,
    chosenDate: string | null,
  ): Promise<SpecimenRow | "not_found" | "archived" | "before_caught" | "day_unknown">;
  /**
   * Sets the location of one or several active specimens in one transaction (US-PHA-03, BES-08). All or nothing: an
   * unknown or foreign specimen answers `specimen_unknown`, an archived one `archived`, a location of another account
   * `location_unknown`, and nothing is written. Setting the location a specimen already has is a plain no-op, so the
   * call is idempotent (US-QS-03). The rows come back in the order of `assignments`.
   */
  setLocations(
    userId: string,
    assignments: readonly LocationAssignment[],
  ): Promise<readonly SpecimenRow[] | "specimen_unknown" | "archived" | "location_unknown">;
  /**
   * Sets or clears (`null`) the own light zone of one active specimen (US-LIC-02). A foreign or unknown specimen
   * answers `not_found`, an archived one `archived`, a zone of another account `zone_unknown`; nothing is written then.
   * Setting the zone it already has is a no-op, so the call is idempotent (US-QS-03).
   */
  setLightZone(
    userId: string,
    id: string,
    lightZoneId: string | null,
  ): Promise<SpecimenRow | "not_found" | "archived" | "zone_unknown">;
  /** Restores the status from before the archiving and deletes date and reason (US-BES-07). */
  restore(userId: string, id: string): Promise<SpecimenRow | "not_found" | "not_archived">;
}

/**
 * Port for correcting the catch date (US-BES-11); its own port so readers and the other writes do not need it. One
 * statement for the account `userId` (P-04): only `caught_at` changes. On an archived specimen a date after its
 * archiving date answers `after_archived`; a foreign or unknown specimen answers `not_found`; nothing is written then.
 */
export interface CatchDateStore {
  setCaughtAt(
    userId: string,
    id: string,
    date: string,
  ): Promise<SpecimenRow | "not_found" | "after_archived">;
}

/** Only reading a visible species; `SpeciesStore` from `catalog` fulfils the port. */
export interface SpeciesSource {
  find(userId: string, id: string): Promise<Species | null>;
  /** `find` for many IDs in one step (NFR-12): one result per ID, same order, `null` where `find` gives `null`. */
  findMany(userId: string, ids: readonly string[]): Promise<readonly (Species | null)[]>;
}

/**
 * Port "target location" (US-BES-02, FR-PHA-05): the id of the location a new specimen of this species
 * belongs to today (growth phase; in dormancy the dormancy location, if there is one), or `null` for "unknown".
 * `today` is the user's local date. The lower module `collection` defines the port, `care` (PHA) implements it.
 */
export interface TargetLocationSource {
  targetLocation(userId: string, species: Species, today: string): Promise<string | null>;
  /**
   * Location of the growth phase, even when the species is in dormancy today (US-BES-04: this is where a cutting
   * stands), or `null` for "unknown".
   */
  growthLocation(userId: string, species: Species): Promise<string | null>;
}
