import type { VariegationEventType } from "../../care";

/** What a keeper can decide per specimen (US-SOZ-04): `private` (the default) or `friends`. */
export const SHARE = ["private", "friends"] as const;
export const SHARE_PRIVATE = "private";
export const SHARE_FRIENDS = "friends";
export type Share = (typeof SHARE)[number];

/** One shared specimen as the owner sees it in the settings (`photos` = `Share_Photos`). */
export interface SharingRow {
  readonly specimenId: string;
  readonly photos: boolean;
}

/** A shared specimen with the instant it became visible to the caller (US-SOZ-06). */
export interface SharingRowSince extends SharingRow {
  /** UTC instant (ISO 8601): the later of the moment it was shared and the start of the friendship. */
  readonly visibleSince: string;
}

/** The part of a specimen the sharing operations need; the adapter of `collection` answers it (ADR 0003). */
export interface SpecimenFact {
  readonly id: string;
  readonly speciesId: string;
  readonly status: "plant" | "cutting" | "archived";
}

/** Port: the owner's own specimens (a subset of `SpecimenStore` of `collection`, wired in the app root). */
export interface SpecimenLookup {
  find(userId: string, id: string): Promise<SpecimenFact | null>;
  list(userId: string): Promise<readonly SpecimenFact[]>;
}

/** Port for persistence; the adapter lives in `db` and runs as the account of the caller (AB-1, P-04). */
export interface SharingStore {
  /** Shares (`true`) or withdraws (`false`) one specimen of the caller; a repeat with the same values writes the same row. */
  set(userId: string, specimenId: string, shared: boolean, photos: boolean): Promise<void>;
  /** The same for several specimens in one transaction: all or nothing. */
  setMany(
    userId: string,
    specimenIds: readonly string[],
    shared: boolean,
    photos: boolean,
  ): Promise<void>;
  /**
   * Shares the caller's specimens that are not shared yet, with the photo off, in one statement. A row that exists keeps
   * its `Share_Photos` (US-SOZ-14 SP-9): a photo switched on meanwhile is never reset by a bulk share.
   */
  shareMany(userId: string, specimenIds: readonly string[]): Promise<void>;
  /**
   * Switches `Share_Photos` of one specimen of the caller in one statement, only if the specimen is shared. Answers
   * `false` and writes nothing when it is not shared, so a stale tab cannot share it again (US-SOZ-14 SP-2).
   */
  setPhotos(userId: string, specimenId: string, photos: boolean): Promise<boolean>;
  /** The caller's own sharing settings. */
  list(userId: string): Promise<readonly SharingRow[]>;
  /**
   * What `ownerId` shares with the caller. Empty unless the caller has a confirmed friendship with the owner: the
   * database checks it, so ending a friendship withdraws everything at once (US-SOZ-03, P-05).
   */
  sharedBy(userId: string, ownerId: string): Promise<readonly SharingRow[]>;
  /** The same, each with the instant it became visible to the caller (US-SOZ-06). */
  sharedBySince(userId: string, ownerId: string): Promise<readonly SharingRowSince[]>;
}

/** Port: the global switch "Everything private" of an account (US-ACC-02); the profile of `account` answers it. */
export interface PrivacySwitch {
  everythingPrivate(userId: string): Promise<boolean>;
}

/**
 * One variegation event as a friend sees it (US-VAR-07, owner decision 2026-12-31): the type and the date, and nothing
 * else. The leaf note and the photo of an event are never shared.
 */
export interface SharedVariegationEvent {
  readonly type: VariegationEventType;
  /** Local calendar date `YYYY-MM-DD` of the keeper (NFR-08). */
  readonly date: string;
}

/**
 * What a friend may see of a shared specimen, and nothing else (US-SOZ-04): species (Latin and German), specimen name,
 * caught date, whether it is a cutting, the photo only with `Share_Photos` (US-WAC-05), and the type and date of its
 * variegation events (US-VAR-07).
 * Never shared: location, measurement notes, treatments, markers, prices, wishlist, financial data, and the note and photo
 * of a variegation event.
 */
export interface SharedSpecimen {
  readonly id: string;
  readonly speciesLatin: string | null;
  readonly speciesGerman: string | null;
  readonly name: string;
  /** Local calendar date, `null` = unknown (P-08). */
  readonly caughtAt: string | null;
  readonly isCutting: boolean;
  /** Local calendar date the cutting was repotted (US-BES-04); `null` = unknown (P-08). */
  readonly repottedAt?: string | null;
  /**
   * The id of the approved catalog species, so the row of a friend's collection can open its page (US-SOZ-07, US-QS-32). The
   * catalog is shared by all accounts, so the id says nothing about the owner. Core keeps it for the card; the routes of the
   * shared lists strip it, because US-SOZ-04 does not list it. Absent or `null` for a species unknown to friends (P-08).
   */
  readonly speciesId?: string | null;
  readonly photoShared: boolean;
  /**
   * The version of the photo a friend may read (the `?v=` of its address, NFR-12), only with `Share_Photos` and only when
   * the specimen has a photo; `null` otherwise, and the drawn placeholder shows (SG-PHOTO-02). Never the object name: the
   * photo is read through its own route, which derives the object on the server (P-05).
   */
  readonly photo: string | null;
  /** The events of the plant, newest first; absent while there is none. */
  readonly variegationEvents?: readonly SharedVariegationEvent[];
}

/** The part of a specimen's facts that is not a decision of the sharing row: its flag and photo come from the row (`sharedSpecimens`). */
export type SharedFact = Omit<SharedSpecimen, "photoShared" | "photo" | "variegationEvents"> & {
  /** The plant's entry is a cultivar (US-VAR-01): only then are its events shared. It never reaches a friend. */
  readonly variegated?: true;
};

/**
 * Port: the variegation events of the owner's specimens as friends may see them (US-VAR-07); the app root answers it from
 * `care` (ADR 0003). A specimen without events is missing from the answer.
 */
export interface SharedVariegation {
  of(
    ownerId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly SharedVariegationEvent[]>>;
}

/**
 * Port: the catalog picture of species by Latin name (US-SOZ-07, US-QS-32): public catalog data shared by all accounts, never a
 * friend's photo. The map holds the address of the picture; a species without one is missing from it (P-08). The app root answers it
 * from the taxonomy (ADR 0003).
 */
export interface SharedSpeciesPictures {
  of(latinNames: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** Port: the whitelisted facts of the owner's specimens; the app root composes `collection` and `catalog` (ADR 0003). */
export interface SharedFacts {
  describe(ownerId: string, specimenIds: readonly string[]): Promise<readonly SharedFact[]>;
}

/**
 * Port: the photo to show of the owner's specimens (US-WAC-05); the app root answers it from the measurements of `care`
 * (ADR 0003). It is the same photo the keeper's own plant card shows, the latest measurement photo (assumption, to confirm).
 */
export interface SharedPhotos {
  /** The stored object name of each named specimen's photo; a specimen without a photo is missing from the answer. */
  of(ownerId: string, specimenIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
