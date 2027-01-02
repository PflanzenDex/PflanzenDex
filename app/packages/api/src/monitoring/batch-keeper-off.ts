import { BATCH_KEEPER_SWITCH, keeperOffOf } from "@pflanzendex/core";
import { KeeperSwitchPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

/** Whether the keeper switched "Mehrere eintragen" off (US-BES-20, US-ONB-09): the batch writes then refuse. */
export function batchKeeperOff(pool: Pool) {
  const switches = new KeeperSwitchPostgres(pool);
  return async (userId: string) =>
    keeperOffOf(await switches.list(userId)).has(BATCH_KEEPER_SWITCH);
}
