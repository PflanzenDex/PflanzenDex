import { PATHS } from "@/shared/patterns/navigation/navigation/paths";
import {
  TODAY_SECTION,
  todayAddress,
  treatmentIdOf,
} from "@/shared/patterns/navigation/navigation/today-sections";
import {
  START_MODES,
  isActivePath,
} from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { ABOVE_HOME } from "@/shared/platform/routing/tab-stack/tab-stack";

/** One entry of the history that a restore builds: its address and the history state it carries. */
export type StackEntry = { to: string; state: Record<string, unknown> };

/** The tabs a place can belong to besides "Heute", and the pages of "Konto" that lie in its stack (SG-NAV-01). */
const TABS = ["collection", "discover", "friends", "account"] as const;
const ACCOUNT_PAGES: readonly string[] = [PATHS.review, PATHS.operator];

/**
 * The entries a restore builds above "Heute", the first entry (SG-NAV-05, US-QS-32): a start page of a tab is one entry above
 * it; any other page has the start page of its tab below it, so the chevron and system Back of that page lead there, and one
 * more Back leads to "Heute". A list of "Heute" lies directly on it, the page of a treatment on the list "Behandlungen".
 * `address` is a place of the app (`isRestorable`).
 */
export function restoreStack(address: string): StackEntry[] {
  const pathname = address.split(/[?#]/, 1)[0] ?? address;
  if (pathname === PATHS.today) return [];
  if (treatmentIdOf(pathname) !== null)
    return [todayAddress(TODAY_SECTION.treatments), address].map((to) => ({
      to,
      state: pushedState(),
    }));
  const tab = ACCOUNT_PAGES.includes(pathname)
    ? "account"
    : TABS.find((name) => isActivePath(pathname, PATHS[name]));
  if (tab === undefined) return [{ to: address, state: pushedState() }];
  if (pathname === PATHS[tab]) return [{ to: address, state: { [ABOVE_HOME]: true } }];
  return [
    { to: START_MODES[tab]?.start ?? PATHS[tab], state: { [ABOVE_HOME]: true } },
    { to: address, state: pushedState() },
  ];
}
