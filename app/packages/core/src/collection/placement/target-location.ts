import type { Species } from "../../catalog";
import { SPECIMEN_STATUS_CUTTING, type TargetLocationSource } from "../shared/types";

/**
 * Until the care phases (PHA) and the care profile (BES-09) exist, nobody knows a target location. Instead of inventing
 * a location (P-08), it stays "unknown"; the keeper chooses it themselves.
 */
export const NO_TARGET_LOCATION: TargetLocationSource = {
  targetLocation: async () => null,
  growthLocation: async () => null,
};

/** The location a new specimen gets when the keeper names none: a cutting stands where the species grows (US-BES-04). */
export const derivedLocation = (
  source: TargetLocationSource,
  userId: string,
  { species, status, today }: { species: Species; status: string; today: string },
): Promise<string | null> =>
  status === SPECIMEN_STATUS_CUTTING
    ? source.growthLocation(userId, species)
    : source.targetLocation(userId, species, today);
