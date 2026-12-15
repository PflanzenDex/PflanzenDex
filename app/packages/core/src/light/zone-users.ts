import { appError, failed, ok, type Result } from "../kernel";
import type { ZoneStore, ZoneUsage, ZoneUser } from "./types";

/** Everything that uses one zone, from every source (locations, plants, species, care profiles, wishes, devices). */
export const zoneUsersOf = async (
  usages: readonly ZoneUsage[],
  userId: string,
  id: string,
): Promise<readonly ZoneUser[]> =>
  (await Promise.all(usages.map((q) => q.user(userId, id)))).flat();

/**
 * Who uses one of the account's zones (US-LIC-05): the edit sheet reads it before the keeper taps "delete", so it can
 * show the reason up front and keep the button disabled. It reads the same sources as `lightZoneDelete`. A foreign or
 * unknown zone is `light_zone.not_found`, the same answer for both (P-04).
 */
export const lightZoneUsersOf = async (
  zones: ZoneStore,
  usages: readonly ZoneUsage[],
  userId: string,
  id: string,
): Promise<Result<readonly ZoneUser[]>> => {
  const own = (await zones.list(userId)).some((z) => z.id === id);
  return own ? ok(await zoneUsersOf(usages, userId, id)) : failed(appError("light_zone.not_found"));
};
