import { useCallback } from "react";
import type { LightLocation, LightZone } from "@pflanzendex/core";
import { isOnline } from "@/shared/platform/browser/network";
import {
  createWrite,
  SIGN_IN,
  useQueryClient,
  type ApiError,
  type QueryClient,
  newRepeatKey,
} from "../../../../../shared/data";
import { refreshLight, sharedLocations, sharedZones } from "../../../../../light";
import { useRetriedLoad, type Loaded } from "../use-retried-load";

type Token = () => Promise<string | undefined>;

/** `ok` when the account has a place for the first plant; otherwise the reason it has none (US-ONB-02, issue 2127). */
export type HomeResult = { ok: true } | { ok: false; error: ApiError };

/**
 * Makes sure the account has a place for the first plant: the server lays out the default location "Zuhause" only for an
 * account without locations and refuses otherwise (US-ONB-02). A refusal while online with a location that exists now (it
 * was created meanwhile, e.g. on another device) is no failure. A location that was laid out refreshes the shared light
 * data (issue 1244). A failed read or write comes back with its reason, never as a silent `ok` (P-10, issue 2127).
 */
export async function ensureHome(
  client: QueryClient,
  api: string,
  token: string,
): Promise<HomeResult> {
  const own = await sharedLocations(client, api, token);
  if (!own.ok) return { ok: false, error: own.error };
  if (own.value.length > 0) return { ok: true };
  // A per-send key: the location defaults are silent and idempotent; no action of the keeper is repeated here (US-ONB-02).
  const made = await createWrite(api, token, { key: newRepeatKey() })(
    "POST",
    "/locations/defaults",
    {},
  );
  if (made.ok) {
    await refreshLight(client);
    return { ok: true };
  }
  if (isOnline()) {
    // The copies are asked again: a location created meanwhile must not stay hidden behind the shared copy.
    await refreshLight(client);
    const again = await sharedLocations(client, api, token);
    if (again.ok && again.value.length > 0) return { ok: true };
  }
  return { ok: false, error: made.error };
}

export interface Places {
  readonly locations: readonly LightLocation[];
  readonly zones: readonly LightZone[];
}

/** The places of the account for the question, or the reason they could not be made or read (US-ONB-02, issue 2127). */
async function loadPlaces(client: QueryClient, api: string, token: Token): Promise<Loaded<Places>> {
  const t = await token();
  if (!t) return { ok: false, error: SIGN_IN };
  const home = await ensureHome(client, api, t);
  if (!home.ok) return home;
  const [l, z] = await Promise.all([sharedLocations(client, api, t), sharedZones(client, api, t)]);
  if (!l.ok) return { ok: false, error: l.error };
  if (!z.ok) return { ok: false, error: z.error };
  return { ok: true, value: { locations: l.value, zones: z.value } };
}

/**
 * The places of the question "Wo steht sie?". `places` is `null` while they load and after a failure, which comes with its
 * `error` (P-10); `retry` loads again (`useRetriedLoad`, US-ONB-02, issue 2127).
 */
export function usePlaces(api: string, token: Token) {
  const client = useQueryClient();
  const load = useCallback(() => loadPlaces(client, api, token), [client, api, token]);
  const { value: places, error, retry } = useRetriedLoad(load, true);
  return { places, error, retry };
}
