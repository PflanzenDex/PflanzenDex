import { defineOperation, appError, failed, ok, type Result } from "../kernel";
import {
  locationUpdateSchema,
  locationSchema,
  locationIdSchema,
  noInputSchema,
  writtenValues,
} from "./fields";
import type {
  LightLocation,
  LightLocationStore,
  LocationUsage,
  ZoneStore,
  ZoneUser,
} from "./types";

/** The location every account starts with (US-ONB-02); a normal row afterwards, renamable and removable. */
export const LOCATION_DEFAULT = { name: "Zuhause", kind: "indoor" } as const;

type Response = LightLocation | "name_taken" | "not_found" | "zone_unknown";

const result = (r: Response): Result<LightLocation> => {
  if (r === "name_taken") return failed(appError("location.name_taken"));
  if (r === "not_found") return failed(appError("location.not_found"));
  if (r === "zone_unknown") return failed(appError("light_zone.not_found"));
  return ok(r);
};

/** A location belongs to at most one zone; without a zone it appears in the hints. */
export const locationSetUp = (locations: LightLocationStore) =>
  defineOperation({
    name: "location.set_up",
    schema: locationSchema,
    run: async (context, input) => result(await locations.create(context.userId, input)),
  });

/**
 * Rename, change zone or kind; the id stays, specimens refer to it (not to the name). The form writes every value; a caller
 * that changes some of them names those in `written`, so a parallel change of another one is kept (US-KI-15, P-10).
 */
export const locationUpdate = (locations: LightLocationStore, written?: ReadonlySet<string>) =>
  defineOperation({
    name: "location.update",
    schema: locationUpdateSchema,
    run: async (context, { id, ...values }) =>
      result(await locations.update(context.userId, id, writtenValues(values, written))),
  });

/**
 * The default location for an account without locations (US-ONB-02). It stands under the first lamp for adult plants
 * (the second zone by order, a starting value) so that nothing is reported as missing; without zones it has none.
 */
export const locationDefault = (locations: LightLocationStore, zones: ZoneStore) =>
  defineOperation({
    name: "location.default",
    schema: noInputSchema,
    run: async (context) => {
      if ((await locations.list(context.userId)).length > 0)
        return failed(appError("location.not_empty"));
      const own = [...(await zones.list(context.userId))].sort((a, b) => a.sortOrder - b.sortOrder);
      const r = await locations.create(context.userId, {
        ...LOCATION_DEFAULT,
        lightZoneId: own[1]?.id ?? null,
      });
      return result(r);
    },
  });

/** Everything that stands at a location, from every source (plants, sensors); each source reads only the account's rows. */
const usersOf = async (usages: readonly LocationUsage[], userId: string, id: string) =>
  (await Promise.all(usages.map((q) => q.user(userId, id)))).flat();

/**
 * What stands at one of the account's locations (US-LIC-05): the sheet of the location counts the plants from it, so it
 * can say how many plants a zone change reaches. A foreign or unknown location is `location.not_found` (P-04).
 */
export const locationUsersOf = async (
  locations: LightLocationStore,
  usages: readonly LocationUsage[],
  userId: string,
  id: string,
): Promise<Result<readonly ZoneUser[]>> => {
  const own = (await locations.list(userId)).some((l) => l.id === id);
  return own ? ok(await usersOf(usages, userId, id)) : failed(appError("location.not_found"));
};

/**
 * Removes a location only if no active plant, care profile or sensor points to it; otherwise it stays and the keeper
 * learns why (P-10): the refusal carries the users, so the screen counts the plants (US-LIC-05). A refusal of the
 * database alone has no list. Archived plants do not refuse: they lose the location with the delete and the answer
 * names them (`released`, owner decision 2026-12-13), so the undo can give it back.
 */
export const locationDelete = (locations: LightLocationStore, usages: readonly LocationUsage[]) =>
  defineOperation({
    name: "location.delete",
    schema: locationIdSchema,
    run: async (context, { id }) => {
      const users = await usersOf(usages, context.userId, id);
      if (users.length > 0) return failed(appError("location.in_use", { data: users }));
      const r = await locations.remove(context.userId, id);
      if (r === "in_use") return failed(appError("location.in_use"));
      return r === "not_found" ? failed(appError("location.not_found")) : ok({ id, ...r });
    },
  });
