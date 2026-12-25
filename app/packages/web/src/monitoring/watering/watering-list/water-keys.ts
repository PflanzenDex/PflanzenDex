import { accountKey, appendKey, entityKey, todayLocal, type KeyScope } from "../../../shared/data";

/**
 * The repeat-guard key of a watering write (US-QS-03). One plant is its target, so the water and the undo of that plant
 * are opposite actions on one target; a bulk write belongs to the account.
 */
export const waterKey = (specimenIds: readonly string[], action: string): KeyScope =>
  specimenIds.length === 1 && specimenIds[0] !== undefined
    ? entityKey("specimen", specimenIds[0], action)
    : accountKey(`${action}:${specimenIds.join(",")}`);

/**
 * The key of a watering (US-QS-03): a daily append, named by the local day, so a watering the next day is a write of its
 * own. A bulk watering is an append to several plants: its own target, not the account (set-state).
 */
export const waterAppend = (specimenIds: readonly string[]): KeyScope => {
  const day = todayLocal();
  return specimenIds.length === 1 && specimenIds[0] !== undefined
    ? appendKey("specimen", specimenIds[0], `water:${day}`)
    : { target: "bulk:watering", action: `${day}:${specimenIds.join(",")}`, adds: true };
};
