/** Copies text to the clipboard (DS-10: device APIs only here). Returns whether it worked; never throws. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * What the share sheet did (US-ACC-05): `shared` when the keeper picked a target, `cancelled` when the keeper closed the
 * sheet (AbortError, no result), `unsupported` when the device has no Web Share API, `failed` for any other refusal.
 */
export type ShareOutcome = "shared" | "cancelled" | "unsupported" | "failed";

/** What a device shares through its share sheet (Web Share API): a link with a title and one short text (US-SOZ-01 IL-3). */
export type SharedLink = { title?: string; text?: string; url?: string };

/** Whether the device has a system share sheet (US-SOZ-01 IL-3, IL-5): where it has none, the app offers to copy. */
export const hasShareSheet = (): boolean =>
  typeof navigator !== "undefined" && typeof navigator.share === "function";

/** Opens the share sheet with `data`; the caller decides what a fallback is. Never throws. */
export async function share(data: SharedLink): Promise<ShareOutcome> {
  if (!hasShareSheet()) return "unsupported";
  try {
    await navigator.share(data);
    return "shared";
  } catch (error) {
    return (error as { name?: unknown } | null)?.name === "AbortError" ? "cancelled" : "failed";
  }
}

/** Shares only the text through the device's share sheet (Web Share API, DS-10); the caller decides what a fallback is. Never throws. */
export const shareText = (text: string): Promise<ShareOutcome> => share({ text });
