import { PHOTO_VIEWER_STATE } from "@/shared/patterns/display/photo-viewer/photo-viewer.names";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/plant-address";
import { PARAM, withoutLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";

/**
 * What a tab that is chosen again returns to (issue 3216, SG-NAV-02; issue 3249, SG-NAV-05): the pages the history shows, with
 * the address, history state and offsets each showed last and the page below it. One app shell and one account long
 * (`ScrollMemory` clears it, P-05).
 */

/**
 * The scroll offsets of one history entry: the page (the window, the one scroll view of a page, SG-LIST-02) and the marked
 * boxes that scroll inside a page (`regions`, by name: the side pane of a pushed page, SG-NAV-02, US-QS-15).
 */
export type Offsets = { page: number; regions: Record<string, number> };

/** The last offsets of each history entry, by its key; one page load long, as the browser keeps them for pages. */
export const saved = new Map<string, Offsets>();

/**
 * A page the history shows, at one entry: its address without the search of its layers, the state it was pushed with, the key
 * of its entry (the offsets are in `saved`) and the page below it, one history position lower (`below`; none after a reload).
 * A node never changes: a new entry makes a new node. A layer, a form or a photo viewer on a page, and a later step on the same
 * page, keep the page's state and the `below` of the entry before (US-QS-32, issue 3249).
 */
export type PageNode = {
  pathname: string;
  search: string;
  state: unknown;
  key: string;
  below: PageNode | undefined;
};

/** The node of the entry at each history position of this page load (`history.state.idx`). */
const byIdx = new Map<number, PageNode>();

/** The place of a path: the node of the entry that showed it last, and `closed` when the person left it with Back. */
type Place = { node: PageNode; closed?: boolean };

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

/** The sub-page a plant shows (`?page=verlauf`): a page of its own, one level above the plant (US-QS-32, issue 3249). */
const subPageOf = (search: string): string | null =>
  new URLSearchParams(search).get(PLANT_SUBPAGE_PARAM);

/** Whether `node` is the same page as `pathname` and `search` show: the same path and the same sub-page. */
const samePage = (node: PageNode, pathname: string, search: string): boolean =>
  node.pathname === pathname && subPageOf(node.search) === subPageOf(search);

/**
 * Notes that `pathname` is shown now, in the entry `key` at the history position `idx`. A layer, a form or a photo viewer keeps
 * the state of the page under it, and a step on the same page keeps the page below it.
 */
export function recordPlace(
  pathname: string,
  entry: { search: string; state: unknown; key: string; idx: number | undefined },
): void {
  const { state, key } = entry;
  const search = pageSearch(entry.search);
  const viewer = (state as Record<string, unknown> | null)?.[PHOTO_VIEWER_STATE] !== undefined;
  const under = search !== entry.search || viewer;
  const at = entry.idx !== undefined && Number.isFinite(entry.idx) ? entry.idx : undefined;
  const up = at === undefined ? undefined : byIdx.get(at - 1);
  // A layer that replaces the page's own entry sits at the same position: that node is the page under it.
  const here = at === undefined || !under ? undefined : byIdx.get(at);
  const step = [up, here].find(
    (node): node is PageNode => node !== undefined && samePage(node, pathname, search),
  );
  const node: PageNode = {
    pathname,
    search,
    key,
    state: under ? (step?.state ?? null) : state,
    below: step ? step.below : up,
  };
  if (at !== undefined) byIdx.set(at, node);
  places.delete(pathname);
  places.set(pathname, { node });
}

/** The person left the page at `pathname` with Back. */
export function closePlace(pathname: string): void {
  const place = places.get(pathname);
  if (place) place.closed = true;
}

/** Forgets every place and every node: the account changed, or the page load ends (P-05). */
export function clearPlaces(): void {
  places.clear();
  byIdx.clear();
}

/** The offsets of the entry that showed `pathname` last. */
export const offsetsAt = (pathname: string): Offsets | undefined =>
  saved.get(places.get(pathname)?.node.key ?? "");

/** The address and place a path showed last, `undefined` for one not shown yet; `scrolled` when its offset is below the top. */
export function placeOf(pathname: string): { search: string; scrolled: boolean } | undefined {
  const place = places.get(pathname);
  if (!place) return undefined;
  return {
    search: withoutLayer(place.node.search),
    scrolled: (offsetsAt(pathname)?.page ?? 0) > 0,
  };
}

/**
 * The page shown last among those `belongs` accepts (the pages of one tab), as its node; `undefined` when there is none or the
 * person closed it.
 */
export function pageLastShown(
  belongs: (pathname: string, state: unknown) => boolean,
): PageNode | undefined {
  const latest = [...places].findLast(([pathname, place]) => belongs(pathname, place.node.state));
  if (!latest || latest[1].closed) return undefined;
  return latest[1].node;
}

/**
 * The pages a tab brings back, from `top` down: the pages below it that the history shows, up to the start page of the tab
 * (`start`, which is not one of them). The walk stops at a page that is not of the tab (`belongs`) and where the history is not
 * known (a reload): what is known is brought back, and the lowest page sits on the start page.
 */
export function chainOf(
  top: PageNode,
  start: string,
  belongs: (pathname: string, state: unknown) => boolean,
): PageNode[] {
  const chain: PageNode[] = [];
  for (
    let node: PageNode | undefined = top;
    node && node.pathname !== start && belongs(node.pathname, node.state);
    node = node.below
  )
    chain.push(node);
  return chain;
}

/** Gives the entry the history shows now the offsets of `pathname`: a tab pushes its start page again, and Back lands on it there. */
export function keepPlace(pathname: string): void {
  const offsets = offsetsAt(pathname);
  const key = (window.history.state as { key?: unknown } | null)?.key;
  if (offsets && typeof key === "string") saved.set(key, offsets);
}
