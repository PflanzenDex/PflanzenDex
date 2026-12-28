import type { NavigateFunction } from "react-router";
import type { Below } from "../../../platform/routing/history-guard/history-guard";
import { WALK_STEP } from "../../../platform/routing/route-focus/quiet-steps";

/** The query parameter that names the open layer: `?sheet=<id>` (US-QS-15). */
export const PARAM = "sheet";

/** The layers that are closing over their guard entry right now (US-QS-32, issue 2158, see `closeLayer`). */
const closing = new Set<string>();

/** Whether the layer `id` is closing over its guard entry (see `closeLayer`). */
export const isClosing = (id: string): boolean => closing.has(id);
/** Starts or ends the close of the layer `id` over its guard entry. */
export const setClosing = (id: string, on: boolean): void => {
  if (on) closing.add(id);
  else closing.delete(id);
};

/**
 * The layers whose guard entry is pushed (issue 2165). A guard the router does not show yet is still ahead in the history,
 * so `closeLayer` reads this set as well as the committed state. It mirrors the `guarded` ref of the layer (`setGuarded`).
 */
const guarded = new Set<string>();

/** Whether the guard entry of the layer `id` is pushed, committed or not (see `closeLayer`, issue 2165). */
export const isGuarded = (id: string): boolean => guarded.has(id);
/** Sets the guard flag `ref` of the layer `id` and the set `isGuarded` reads, which stay equal. */
export function setGuarded(id: string, ref: { current: boolean }, on: boolean): void {
  ref.current = on;
  if (on) guarded.add(id);
  else guarded.delete(id);
}

/**
 * Closes from the guard entry above a layer or a form (issue 2158): the guard becomes a plain entry at `to`, as a forward
 * entry cannot be deleted; the step back reaches `to` over the layer's entry, in one handler. `steps` is the number of entries
 * the walk goes back: the guard and the layer's own entry (2), one more for a form that also leaves the layer below it (US-QS-32).
 * The replace is marked (`WALK_STEP`), so the view change is the arrival of the step back (issue 1696).
 */
export function walkOverGuard(
  navigate: NavigateFunction,
  to: Below & { hash: string },
  steps = 2,
): void {
  void navigate(to, { replace: true, state: WALK_STEP });
  void navigate(-steps);
}

/**
 * History state of a layer's own entry: how many entries a view pushed above it (issue 2713). The selection mode of the watering
 * list is one: it pushes an entry so that Back leaves the mode and not the layer. `closeLayer` goes back over these entries
 * too, so the close of the layer (button, swipe down, outside tap, Escape) shuts it in one action; Back and a view's own
 * Escape still leave one entry at a time. A view that pushes such an entry copies the state of the entry it leaves and adds
 * one (`withExtraEntries`), so a nested count adds up; when it takes its entry off in place, it takes the count off too.
 */
export const LAYER_EXTRA = "layerExtraEntries";

/** The entries a view pushed above the layer's own entry, from its history state: a positive whole number, otherwise 0. */
export function extraEntriesOf(state: unknown): number {
  const count = (state as Record<string, unknown> | null)?.[LAYER_EXTRA];
  return typeof count === "number" && Number.isInteger(count) && count > 0 ? count : 0;
}

/** The history state `state` with the count of entries above the layer moved by `by`; the key is gone at 0. */
export function withExtraEntries(state: unknown, by: number): Record<string, unknown> {
  const rest = Object.entries((state as Record<string, unknown> | null) ?? {}).filter(
    ([key]) => key !== LAYER_EXTRA,
  );
  const count = Math.max(0, extraEntriesOf(state) + by);
  return Object.fromEntries(count > 0 ? [...rest, [LAYER_EXTRA, count]] : rest);
}

/**
 * The steps `closeLayer` goes back: the layer's own entry and the entries a view pushed above it (`LAYER_EXTRA`). Never past
 * the first entry of the page (react-router's `idx` in the browser's state): a step out of range does nothing, and a close
 * that did nothing twice would keep the layer. At least one step, as a layer closes by Back.
 */
export function stepsBack(state: unknown): number {
  const steps = 1 + extraEntriesOf(state);
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === "number" ? Math.max(1, Math.min(steps, idx)) : steps;
}

/**
 * The address parts that a layer owns (issue 2147): the tab of a layer, the part of a tab, the list a tab shows and the start
 * value of a form. The list a layer closes to drops them with `sheet` (`dropLayerParts`), so the next layer does not open
 * on the tab of the last one. Lists hold no position in the address (SG-NAV-02): the parts that name one (`vfrom`,
 * `lfrom` … and the old page numbers, `OLD_PARTS`) come only from old links, and they leave with the layer too (`lfrom` and
 * `lpage`: issue 2334). The parts of the list behind the layer stay (`from`, `view`, filters).
 */
export const LAYER_PARTS = [
  "tab", // the tab of the plant layer (`PLANT_TAB_PARAM`)
  "ltab", // the tab of the catalog review layer
  "teil", // the part of a tab: the care part of a plant
  "course", // the list of the history of a plant: measurements or leaves
  "vfrom", // the history list of a plant
  "verlauf", // its old page number
  "blfrom", // the leaves list of the history of a plant
  "ofrom", // the open treatments list of the care part of a plant
  "offen", // its old page number
  "efrom", // the done treatments list of the care part of a plant
  "erledigt", // its old page number
  "lfrom", // the position of a list in old links
  "lpage", // its old page number
  "rfrom", // the rules list of the reference layer, the recommendations list of the needs layer
  "rpage", // its old page number
  "planfor", // the plant the plan of a treatment starts with (`PLAN_PLANT_PARAM` of "Heute")
  "wzone", // the target zone the form of a new wish starts with (`ZONE_PARAM` of the wishlist)
] as const;

/**
 * The address parameter of a view that takes the layer over and gives it back: the form of a plant (`?form=<kind>&plant=<id>`)
 * replaces the plant's layer in the address and the layer returns when the form is left. While it is in the address, the layer
 * has not been closed: it keeps the control that opened it, so its own close can return the focus there.
 */
export const TAKEOVER_PARAM = "form";

/** The address names a view that has taken the layer over (`TAKEOVER_PARAM`). */
export const layerTakenOver = (search: string): boolean =>
  new URLSearchParams(search).has(TAKEOVER_PARAM);

/** Drops `sheet` and the layer's own parts (`LAYER_PARTS`) from the params: the list a layer closes to (issue 2147). */
export function dropLayerParts(params: URLSearchParams): void {
  for (const part of [PARAM, ...LAYER_PARTS]) params.delete(part);
}

/** The search without the layer, as the list shows it (a layer opened by a reload gets its list below it, US-QS-15). */
export function withoutLayer(search: string): string {
  const params = new URLSearchParams(search);
  dropLayerParts(params);
  const text = params.toString();
  return text ? `?${text}` : "";
}
