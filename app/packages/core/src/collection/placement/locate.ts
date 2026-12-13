import {
  defineOperation,
  appError,
  failed,
  idField,
  idListField,
  orNull,
  shape,
  ok,
} from "../../kernel";
import type { SpecimenRow, SpecimenStore } from "../shared/types";

export interface LocateDependencies {
  readonly specimens: Pick<SpecimenStore, "setLocations">;
}

const schema = shape({ specimenId: idField("specimenId"), locationId: idField("locationId") });

/** Store answers that mean the call was refused, with the code the user sees. */
export const LOCATE_ERROR = {
  specimen_unknown: "specimen.not_found",
  archived: "specimen.archived",
  location_unknown: "location.not_found",
} as const;

/**
 * Sets the location of a specimen to one of the account's locations (US-PHA-03, the action behind the BES-08 hint
 * "location missing"). The location is selected by ID, never typed (FR-PHA-03); the foreign key of the database ties it
 * to the own account (P-04). Setting the location the specimen already has changes nothing, so a repeat is harmless
 * (US-QS-03). An archived specimen stays unchanged (US-BES-07); a foreign or unknown one looks the same: not found.
 */
export const specimenSetLocation = (deps: LocateDependencies) =>
  defineOperation({
    name: "specimen.set_location",
    schema,
    run: async ({ userId }, input) => {
      const r = await deps.specimens.setLocations(userId, [
        { specimenId: input.specimenId, locationId: input.locationId },
      ]);
      return typeof r === "string" ? failed(appError(LOCATE_ERROR[r])) : ok(r[0] as SpecimenRow);
    },
  });

export interface SpecimenLightZoneDependencies {
  readonly specimens: Pick<SpecimenStore, "setLightZone">;
}

const zoneSchema = shape({
  specimenId: idField("specimenId"),
  lightZoneId: orNull(idField("lightZoneId")),
});

/** Store answers that mean the call was refused, with the code the user sees. */
export const LIGHT_ZONE_ERROR = {
  not_found: "specimen.not_found",
  archived: "specimen.archived",
  zone_unknown: "light_zone.not_found",
} as const;

/**
 * Sets or clears the own light zone of a specimen (US-LIC-02, US-BES-04, FR-LIC-02). The zone is selected by ID, never
 * typed; the composite foreign key of the database ties it to the own account (P-04), so a zone of another account looks
 * like an unknown zone. `null` takes the own zone away: the zone is derived again from location and species. A cutting
 * may carry the field too, but stands under cutting light as long as it is a cutting (US-BES-04). An archived specimen
 * stays unchanged (US-BES-07); setting the zone it already has changes nothing, so a repeat is harmless (US-QS-03).
 */
export const specimenSetLightZone = (deps: SpecimenLightZoneDependencies) =>
  defineOperation({
    name: "specimen.set_light_zone",
    schema: zoneSchema,
    run: async ({ userId }, input) => {
      const r = await deps.specimens.setLightZone(userId, input.specimenId, input.lightZoneId);
      return typeof r === "string" ? failed(appError(LIGHT_ZONE_ERROR[r])) : ok(r);
    },
  });

/**
 * The write port behind the undo of a location delete: the plants named get the location when they have none now. The
 * answer names the plants that got it; `"location_unknown"` means the location is not among the account's.
 */
export interface SpecimenLocationReattach {
  reattachLocations(
    userId: string,
    locationId: string,
    specimenIds: readonly string[],
  ): Promise<readonly string[] | "location_unknown">;
}

export interface ReattachDependencies {
  readonly specimens: SpecimenLocationReattach;
}

/** The most plants one delete of a location can release for its undo: a collection holds far fewer. */
export const MAX_REATTACHED = 500;

const reattachSchema = shape({
  locationId: idField("locationId"),
  specimenIds: idListField("specimenIds", MAX_REATTACHED),
});

/**
 * Gives a location back to the plants that lost it with the delete of that location, for its undo (US-LIC-05, owner
 * decision 2026-12-13: archived plants do not block a delete, they lose the location). Only a plant of the list that
 * has no location now gets it, whatever its status: a plant that was placed again since stays where it is, and the
 * answer names the plants that got the location. The location is chosen by ID and tied to the own account by the
 * foreign key (P-04): a location of another account is `location.not_found`, a plant of another account is not
 * visible and stays untouched. A repeat finds the plants placed already and changes nothing (US-QS-03).
 */
export const specimenReattachLocation = (deps: ReattachDependencies) =>
  defineOperation({
    name: "specimen.reattach_location",
    schema: reattachSchema,
    run: async ({ userId }, input) => {
      const r = await deps.specimens.reattachLocations(userId, input.locationId, input.specimenIds);
      return r === "location_unknown"
        ? failed(appError("location.not_found"))
        : ok({ reattached: r });
    },
  });

// The checks of the operation, so the AI tools derive their input schema from them (US-KI-14, FR-KI-17).
export { schema as specimenSetLocationSchema, zoneSchema as specimenSetLightZoneSchema };
