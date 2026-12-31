// Locations and light zones (US-LIC-05). Ports for persistence; adapters live in `db` (AB-1).

export const LOCATION_KINDS = ["indoor", "outdoor"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];
/** A location indoors (US-LIC-05): its light comes from a lamp or a window, not from the sky. */
export const LOCATION_KIND_INDOOR = "indoor";

/** Limits are assumptions (starting values): sunlight is about 100,000 to 130,000 lux, 2,000 µmol/m²/s PPFD. */
export const LIMITS = {
  name: { min: 1, max: 60 },
  luxCeiling: { min: 1, max: 200_000 },
  ppfd: { min: 1, max: 3_000 },
  sortOrder: { min: 0, max: 999 },
} as const;

export interface LightZone {
  readonly id: string;
  readonly name: string;
  readonly luxCeiling: number;
  readonly ppfd: number | null;
  readonly sortOrder: number;
  /** Daylight is enough here (US-LIC-06, Q-103): the zone needs no lamp, so it raises no lamp need. */
  readonly daylight: boolean;
}

/** `sortOrder: null`: the operation places the zone by its lux ceiling (`zones.ts`); the adapter appends it when the operation gives no number. */
export interface ZoneValues {
  readonly name: string;
  readonly luxCeiling: number;
  readonly ppfd: number | null;
  readonly sortOrder: number | null;
  readonly daylight: boolean;
}

export interface LightLocation {
  readonly id: string;
  readonly name: string;
  readonly lightZoneId: string | null;
  readonly kind: LocationKind;
}

export interface LocationValues {
  readonly name: string;
  readonly lightZoneId: string | null;
  readonly kind: LocationKind;
}

/** Every call applies only to the account `userId` (P-04); names are unique per account. */
export interface ZoneStore {
  list(userId: string): Promise<readonly LightZone[]>;
  create(userId: string, values: ZoneValues): Promise<LightZone | "name_taken">;
  /** Writes only the given values, so a value left out keeps what is stored, also what a parallel call just wrote (P-10). */
  update(
    userId: string,
    id: string,
    values: Partial<ZoneValues>,
  ): Promise<LightZone | "name_taken" | "not_found">;
  /** The adapter also reports `in_use` as a fallback (foreign key) in case a usage newly arose. */
  remove(userId: string, id: string): Promise<"deleted" | "not_found" | "in_use">;
}

export interface LightLocationStore {
  list(userId: string): Promise<readonly LightLocation[]>;
  create(
    userId: string,
    values: LocationValues,
  ): Promise<LightLocation | "name_taken" | "zone_unknown">;
  /** Writes only the given values, so a value left out keeps what is stored, also what a parallel call just wrote (P-10). */
  update(
    userId: string,
    id: string,
    values: Partial<LocationValues>,
  ): Promise<LightLocation | "name_taken" | "not_found" | "zone_unknown">;
  /**
   * Deletes the location. The adapter reports `in_use` when an active plant, a care profile or a sensor still points to
   * it (P-10). The archived plants that stood there lose the location in the same transaction (owner decision
   * 2026-12-13); `released` names them, so the keeper can take the delete back.
   */
  remove(userId: string, id: string): Promise<LocationRemoved | "not_found" | "in_use">;
}

/** What a delete of a location let go of: the archived plants that stood there and now have no location. */
export interface LocationRemoved {
  readonly released: readonly ZoneUser[];
}

export type ZoneUserKind =
  "location" | "specimen" | "species" | "care_profile" | "wish" | "equipment";

export interface ZoneUser {
  readonly kind: ZoneUserKind;
  readonly id: string;
  readonly name: string;
}

/**
 * Port "zone usage": each source names who occupies a zone. Locations are supplied by `db`. Species and specimens
 * do not link a zone (yet); as soon as a field of the `collection` module points to a zone (BES-04, BES-09),
 * `collection` implements this port for its table, otherwise the usage would go unnoticed on delete.
 */
export interface ZoneUsage {
  user(userId: string, lightZoneId: string): Promise<readonly ZoneUser[]>;
}

/** Port "location usage": a module that links a location (a sensor) names its users, so a delete is never silent (P-10). */
export interface LocationUsage {
  user(userId: string, locationId: string): Promise<readonly ZoneUser[]>;
}
