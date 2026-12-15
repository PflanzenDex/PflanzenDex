import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../../shared/data";

export type KeeperStyle = "few" | "many";

/** `chosen` is false until the keeper answered or skipped the question (US-ONB-03); `few` is the default meanwhile. */
export type KeeperStyleState = { style: KeeperStyle; chosen: boolean };

export function loadKeeperStyle(
  api: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response<KeeperStyleState>> {
  return call<KeeperStyleState>(fetchFn, `${api}/onboarding/style`, token);
}

/** Sets the style (US-ONB-03); skipping the question sends `few`. The time zone gives the unlock date of the switch (NFR-08). */
export async function saveKeeperStyle(
  api: string,
  token: string,
  style: KeeperStyle,
  options: WriteOptions,
): Promise<Response<KeeperStyleState>> {
  const r = await createWrite(api, token, options)("PUT", "/onboarding/style", {
    style,
    timeZone: currentTimeZone(),
  });
  return r.ok
    ? { ok: true, value: { style: (r.value as { style: KeeperStyle }).style, chosen: true } }
    : r;
}

/**
 * How many functions are still locked, read from the lock state of the account (US-ONB-05): what the keeper can still wait
 * for after a change of the style. A function that is open, switched off or switched off by the keeper does not count.
 */
export async function loadLockedCount(
  api: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response<number>> {
  const zone = encodeURIComponent(currentTimeZone());
  const r = await call<{ functions: { state: string }[] }>(
    fetchFn,
    `${api}/onboarding/unlocks?timeZone=${zone}`,
    token,
  );
  return r.ok
    ? { ok: true, value: r.value.functions.filter((f) => f.state === "locked").length }
    : r;
}
