import { BRAND_HREF } from "./nav-item";
import { PATHS } from "./navigation/paths";

// A leaf module: the navigation reads it, so it imports nothing that leads back to the navigation (`paths` is a leaf too). The state of a link to a
// lock view is written by `pushed-page/lock-page-state.ts`.

/** The history state that names the page a lock view was opened from (US-QS-32, owner answer Q-161). */
export const LOCK_ORIGIN = "lockOrigin";

/**
 * The address a lock view was opened from; null for a direct link, a reload without state and anything that is no path of the
 * app.
 */
export function lockOrigin(state: unknown): string | null {
  const origin = (state as Record<string, unknown> | null)?.[LOCK_ORIGIN];
  if (typeof origin !== "string" || !origin.startsWith("/") || origin.startsWith("//")) return null;
  return origin;
}

/**
 * The address the navigation reads to say which destination is current. A lock view at `/unlock/<id>` lies in the stack of
 * the page it was opened from (SG-NAV-06); without an origin it belongs to "Heute". The page of one pot label
 * (`/label/<id>`, opened by a scan) is a page of a plant, so it belongs to "Sammlung" (US-BES-17, issue 2755).
 */
export function barAddress(pathname: string, state: unknown): string {
  if (pathname.startsWith("/unlock/")) return lockOrigin(state)?.split("?")[0] ?? BRAND_HREF;
  return pathname.startsWith("/label/") ? PATHS.collection : pathname;
}
