import { PHOTO_VIEWER_STATE } from "@/shared/patterns/display/photo-viewer/photo-viewer.names";
import { PARAM, withoutLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";

/**
 * What a tab that is chosen again returns to (issue 3216, SG-NAV-02): the address, history state and offsets each path showed
 * last, in the order the paths were shown. One app shell and one account long (`ScrollMemory` clears it, P-05).
 */

/**
 * The scroll offsets of one history entry: the page (the window, the one scroll view of a page, SG-LIST-02) and the marked
 * boxes that scroll inside a page (`regions`, by name: the side pane of a pushed page, SG-NAV-02, US-QS-15).
 */
export type Offsets = { page: number; regions: Record<string, number> };

/** The last offsets of each history entry, by its key; one page load long, as the browser keeps them for pages. */
export const saved = new Map<string, Offsets>();

/** `key`: the history entry that holds the offsets. `closed`: the person left the page with Back, so no tab brings it back. */
type Place = { search: string; state: unknown; key: string; closed?: boolean };

const places = new Map<string, Place>();

/** The history state of a step that returns to the place of its page: its offsets are put back, and RouteFocus leaves the focus where it is. */
export const RESUME_PLACE = "resumePlace";

/**
 * The search of the page under a layer (`?sheet=`) or under a form of a plant (`?form=`, with its `plant` and `origin`,
 * `form-address.ts`): a tab brings a page back, never what lay above it.
 */
function pageSearch(search: string): string {
  const params = new URLSearchParams(search);
  const above = [PARAM, ...(params.has("form") ? ["form", "plant", "origin"] : [])];
  if (!above.some((part) => params.has(part))) return search;
  for (const part of above) params.delete(part);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Notes that `pathname` is shown now. A layer, a form or a photo viewer keeps the history state of the page under it. */
export function recordPlace(
  pathname: string,
  entry: { search: string; state: unknown; key: string },
): void {
  const { state, key } = entry;
  const search = pageSearch(entry.search);
  const viewer = (state as Record<string, unknown> | null)?.[PHOTO_VIEWER_STATE] !== undefined;
  const under = search !== entry.search || viewer;
  const before = places.get(pathname);
  places.delete(pathname);
  places.set(pathname, { search, key, state: under ? (before?.state ?? null) : state });
}

/** The person left the page at `pathname` with Back. */
export function closePlace(pathname: string): void {
  const place = places.get(pathname);
  if (place) place.closed = true;
}

export const clearPlaces = (): void => places.clear();

/** The offsets of the entry that showed `pathname` last. */
export const offsetsAt = (pathname: string): Offsets | undefined =>
  saved.get(places.get(pathname)?.key ?? "");

/** The address and place a path showed last, `undefined` for one not shown yet; `scrolled` when its offset is below the top. */
export function placeOf(pathname: string): { search: string; scrolled: boolean } | undefined {
  const place = places.get(pathname);
  if (!place) return undefined;
  return { search: withoutLayer(place.search), scrolled: (offsetsAt(pathname)?.page ?? 0) > 0 };
}

/**
 * The page shown last among those `belongs` accepts (the pages of one tab), with its address and history state; `undefined`
 * when there is none or the person closed it.
 */
export function pageLastShown(
  belongs: (pathname: string, state: unknown) => boolean,
): { pathname: string; search: string; state: unknown } | undefined {
  const latest = [...places].findLast(([pathname, place]) => belongs(pathname, place.state));
  if (!latest || latest[1].closed) return undefined;
  const [pathname, { search, state }] = latest;
  return { pathname, search, state };
}

/** Gives the entry the history shows now the offsets of `pathname`: a tab pushes its start page again, and Back lands on it there. */
export function keepPlace(pathname: string): void {
  const offsets = offsetsAt(pathname);
  const key = (window.history.state as { key?: unknown } | null)?.key;
  if (offsets && typeof key === "string") saved.set(key, offsets);
}
