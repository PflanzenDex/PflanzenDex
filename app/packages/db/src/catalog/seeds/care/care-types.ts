// Types of the care seeds (FR-BES-30, catalog-seed-format.md "Care seeds"): the values a care row may carry, its sources and
// the file. The check (care-file.ts, care-row.ts) and the runner (care-apply.ts) read the same types.
import type { SeedSource } from "../seed-types.ts";

/** The care values of a row, in the order of the format document. A light value is never one of them. */
export const CARE_VALUE_KEYS = ["difficulty", "wateringHint", "substrate", "dormancy"] as const;

export type CareValueKey = (typeof CARE_VALUE_KEYS)[number];

/** The rest period as a month-day range; the range may cross the new year (`from` after `until`). */
export interface CareDormancy {
  readonly from: string;
  readonly until: string;
}

/** The values a care row sets: each key is optional, and a set value has one source with the same key. */
export interface CareValues {
  readonly difficulty?: number;
  readonly wateringHint?: string;
  readonly substrate?: string;
  readonly dormancy?: CareDormancy;
}

/** One row of a care file: the Latin name of an approved entry, its values and one source per value. */
export interface CareRow {
  readonly latin: string;
  readonly values: CareValues;
  readonly sources: Readonly<Partial<Record<CareValueKey, SeedSource>>>;
}

/** A care file that passed the check: its series letter `C`, its version, its checksum and its rows (DM-BES-11). */
export interface CareSeedFile {
  readonly name: string;
  readonly version: number;
  readonly checksum: string;
  readonly rows: readonly CareRow[];
}
