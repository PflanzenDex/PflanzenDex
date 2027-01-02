// Variegation events of a plant (US-VAR-07, DM-VAR-04). Ports for persistence; the adapter lives in `db` (AB-1). The
// warnings computed from the history are in `warning/` (US-VAR-08).
import type { VariegationWarning } from "./warning";

/** The keeper switch of the variegation function (US-ONB-09, P-12): off means the events stay readable and nothing is written. */
export const VARIEGATION_KEEPER_SWITCH = "variegation";

/**
 * What happened (DM-VAR-04). The stored codes never change; the German names live in the web message table.
 * `variegated_leaf` is a normal, well variegated leaf (owner decision 2026-12-31).
 */
export const VARIEGATION_EVENT_TYPES = [
  "reverted_green_leaf",
  "all_white_leaf",
  "half_moon_leaf",
  "cut_back_node",
  "variegated_leaf",
] as const;
export type VariegationEventType = (typeof VARIEGATION_EVENT_TYPES)[number];

/** A leaf note counts characters (code points), not bytes; the database checks the same values. */
export const VARIEGATION_LIMITS = { note: { min: 1, max: 500 } } as const;

export interface VariegationEventRow {
  readonly id: string;
  readonly specimenId: string;
  /** Local calendar date `YYYY-MM-DD` of the keeper (NFR-08). */
  readonly date: string;
  readonly type: VariegationEventType;
  readonly note: string | null;
  /** Object name of the processed photo (US-WAC-06, FR-WAC-09); `null` means no photo. */
  readonly photo: string | null;
  /** Creation moment as a fixed-width UTC timestamp, so ties on one date sort as text. */
  readonly createdAt: string;
}

/** A new event has no id, photo or creation moment yet; the store sets id and moment, the photo comes later. */
export type VariegationEventValues = Pick<
  VariegationEventRow,
  "specimenId" | "date" | "type" | "note"
>;

/** What a correction sets. `removePhoto` drops the photo; a new photo comes through `variegation.photo`. */
export interface VariegationChange {
  readonly date: string;
  readonly type: VariegationEventType;
  readonly note: string | null;
  readonly removePhoto: boolean;
}

/** The read of one plant's history: the events newest first, for one keeper (P-04). */
export interface VariegationView {
  readonly specimenId: string;
  /** True when the plant's species entry is a variegated cultivar: only then an event can be logged. */
  readonly variegated: boolean;
  /** True while the keeper switch is off: the events stay readable, every write is refused (P-12, US-ONB-09). */
  readonly keeperOff: boolean;
  readonly events: readonly VariegationEventRow[];
  /** What the events warn about (US-VAR-08); `null` without a risk, with the switch off or for an archived plant. */
  readonly warning: VariegationWarning | null;
}

/** One event of one plant. */
export interface VariegationTarget {
  readonly specimenId: string;
  readonly eventId: string;
}

/** Every call applies to the account `userId` only and to the named specimen (P-04). */
export interface VariegationStore {
  /** All events of the specimen, newest first (date, with the same date the one created last). */
  list(userId: string, specimenId: string): Promise<readonly VariegationEventRow[]>;
  /** The events of all plants of the account in one read, in the same order (US-VAR-08). */
  listAll(userId: string): Promise<readonly VariegationEventRow[]>;
  /** The event, or `null` when it is not there, belongs to another account or to another specimen. */
  find(userId: string, specimenId: string, eventId: string): Promise<VariegationEventRow | null>;
  /** One insert; a specimen of another account counts as unknown and writes nothing. */
  create(
    userId: string,
    values: VariegationEventValues,
  ): Promise<VariegationEventRow | "specimen_unknown">;
  /** `removedPhoto` names the object the change took off the row; `null` when the event is not there. */
  update(
    userId: string,
    specimenId: string,
    eventId: string,
    change: VariegationChange,
  ): Promise<{ readonly row: VariegationEventRow; readonly removedPhoto: string | null } | null>;
  /**
   * Puts a stored photo on the event. Without `replace` only an event without a photo takes it. `previous` names the
   * replaced object; `null` when nothing was written (event gone, or it got a photo meanwhile).
   */
  setPhoto(
    userId: string,
    target: VariegationTarget,
    photo: string,
    opts: { readonly replace: boolean },
  ): Promise<{ readonly previous: string | null } | null>;
  /** Deletes the event; `photo` names its object. `null` when nothing was deleted (P-04). */
  remove(
    userId: string,
    specimenId: string,
    eventId: string,
  ): Promise<{ readonly photo: string | null } | null>;
}
