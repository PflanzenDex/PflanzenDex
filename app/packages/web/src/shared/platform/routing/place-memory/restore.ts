import { pageTitle } from "@/shared/patterns/navigation/nav-item";
import { viewTitle } from "@/shared/patterns/navigation/navigation/navigation";
import { layerTakenOver } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import { placeSearch } from "./place-address";
import { forgetPlace, storedPlace } from "./place-store";

/** The address a keeper never lands on by a start: the lock pages (they lead to the function that is locked, and a start is no step into it). */
const NEVER = "/unlock/";

/**
 * Whether a start may restore the address (SG-SYS-02, US-QS-32): a place of the app that a route still knows. The navigation
 * names every known address by its title; an address that has none (a page that no longer exists, an old link) gets the title
 * of the product alone, so it is gone and the start opens "Heute". The root address is the start itself, never a place.
 */
export function isRestorable(address: string): boolean {
  if (!address.startsWith("/") || address.startsWith("//")) return false;
  const pathname = address.split(/[?#]/, 1)[0] ?? "";
  if (pathname === "/" || pathname.startsWith(NEVER)) return false;
  // The form of a plant takes the place of its sheet (`?form=`): a start never opens it.
  if (layerTakenOver(address.slice(pathname.length))) return false;
  return viewTitle(pathname) !== pageTitle();
}

/**
 * The address a cold start restores for `account` at `now` (SG-SYS-02, US-QS-32), or `undefined` for "Heute": nothing stored, a
 * long break, another account, or a place that is gone. A place that is gone is forgotten at once, so no later start asks for
 * it again. An open sheet is never part of the place: a start never opens with a dialog. The search text is never part of it
 * either, also not in a place that was stored before issue 2932 (`placeSearch`): the page opens with an empty search.
 */
export function restorePlace(account: string, now: number): string | undefined {
  const stored = storedPlace(account, now);
  if (stored === undefined) return undefined;
  const at = stored.search(/[?#]/);
  const address = at < 0 ? stored : `${stored.slice(0, at)}${placeSearch(stored.slice(at))}`;
  if (isRestorable(address)) return address;
  forgetPlace();
  return undefined;
}
