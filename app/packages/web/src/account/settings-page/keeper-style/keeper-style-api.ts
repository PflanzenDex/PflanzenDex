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

/** The answer of a save: the style and the ids of the functions the switch opened (only a switch to many opens some, F-0313). */
export type KeeperStyleSaved = KeeperStyleState & { opened: readonly string[] };

export function loadKeeperStyle(
  api: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response<KeeperStyleState>> {
  return call<KeeperStyleState>(fetchFn, `${api}/onboarding/style`, token);
}

/**
 * Sets the style (US-ONB-03); skipping the question sends `few`. The time zone gives the unlock date of the switch (NFR-08).
 * The answer names the functions the switch opened, for its undo (F-0313); an answer without the list opened none.
 */
export async function saveKeeperStyle(
  api: string,
  token: string,
  style: KeeperStyle,
  options: WriteOptions,
): Promise<Response<KeeperStyleSaved>> {
  const r = await createWrite(api, token, options)("PUT", "/onboarding/style", {
    style,
    timeZone: currentTimeZone(),
  });
  if (!r.ok) return r;
  const answer = r.value as { style: KeeperStyle; opened?: unknown };
  const opened = Array.isArray(answer.opened)
    ? answer.opened.filter((id): id is string => typeof id === "string")
    : [];
  return { ok: true, value: { style: answer.style, chosen: true, opened } };
}

/**
 * Takes back the switch to many (US-ONB-03, F-0313): locks again the functions it opened (`ids`, from its answer) and
 * stores `few`. The server refuses when the style is no longer many (`onboarding.style_not_many`).
 */
export async function undoStyleMany(
  api: string,
  token: string,
  ids: readonly string[],
  options: WriteOptions,
): Promise<Response<KeeperStyleState>> {
  const r = await createWrite(api, token, options)("POST", "/onboarding/style/undo", {
    ids,
    timeZone: currentTimeZone(),
  });
  return r.ok ? { ok: true, value: { style: "few", chosen: true } } : r;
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
