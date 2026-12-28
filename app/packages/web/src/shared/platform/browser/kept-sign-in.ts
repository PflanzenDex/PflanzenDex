/** The key prefix under which the sign-in library keeps a signed-in user in `localStorage` (oidc-client-ts). */
export const USER_KEY_PREFIX = "oidc.user:";

/**
 * The account (`sub`) of the sign-in kept on this device (US-QS-07, P-04, issue 3246). Every kept user must name the same
 * account: no kept sign-in, two different accounts, an unreadable user or unreadable storage name none, so a write is never
 * sent under a guess. It is its own small module, so the entry chunk can read it without the write check of `call`.
 */
export function keptSub(): string | undefined {
  try {
    const subs = new Set(
      Object.keys(localStorage)
        .filter((key) => key.startsWith(USER_KEY_PREFIX))
        .map(
          (key) =>
            (
              JSON.parse(localStorage.getItem(key) ?? "null") as {
                profile?: { sub?: unknown };
              } | null
            )?.profile?.sub,
        ),
    );
    const [sub] = subs;
    return subs.size === 1 && typeof sub === "string" ? sub : undefined;
  } catch {
    return undefined;
  }
}
