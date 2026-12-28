import { useCallback } from "react";
import type { LightZone } from "@pflanzendex/core";
import {
  createWrite,
  SIGN_IN,
  useQueryClient,
  type QueryClient,
  newRepeatKey,
} from "../../../../../shared/data";
import { refreshLight, sharedZones } from "../../../../../light";
import { useRetriedLoad, type Loaded } from "../use-retried-load";
import { ensureHome } from "../where-question/use-places";

type Token = () => Promise<string | undefined>;

/**
 * The own zones; a new account has none yet, so the standard lamps are laid out first (US-ONB-02 gives them from the
 * start). A failure comes back with its reason, never as an empty list: the keeper sees why and can retry (US-ONB-01,
 * issue 2098).
 */
async function ownZones(
  client: QueryClient,
  api: string,
  token: Token,
): Promise<Loaded<readonly LightZone[]>> {
  const t = await token();
  if (!t) return { ok: false, error: SIGN_IN };
  const first = await sharedZones(client, api, t);
  if (!first.ok) return { ok: false, error: first.error };
  if (first.value.length > 0) {
    // The result is not shown here: the where question reports a default location that could not be made (issue 2127).
    await ensureHome(client, api, t);
    return { ok: true, value: first.value };
  }
  // A per-send key: the zone defaults are silent and idempotent; no action of the keeper is repeated here (US-ONB-02).
  const made = await createWrite(api, t, { key: newRepeatKey() })(
    "POST",
    "/light-zones/defaults",
    {},
  );
  if (!made.ok) return { ok: false, error: made.error };
  // The new zones refresh the shared light data (issue 1244); the default location "Zuhause" comes with them (US-ONB-02).
  await refreshLight(client);
  // The result is not shown here: the where question reports a default location that could not be made (issue 2127).
  await ensureHome(client, api, t);
  const again = await sharedZones(client, api, t);
  return again.ok ? { ok: true, value: again.value } : { ok: false, error: again.error };
}

/**
 * Light zones of the account for the save step. `zones` is `null` while they load and after a failure, which comes with
 * its `error`; `retry` loads again (`useRetriedLoad`, US-ONB-01, issue 2098).
 */
export function useOwnZones(api: string, token: Token, enabled: boolean) {
  const client = useQueryClient();
  const load = useCallback(() => ownZones(client, api, token), [client, api, token]);
  const { value: zones, error, retry } = useRetriedLoad(load, enabled);
  return { zones, error, retry };
}
