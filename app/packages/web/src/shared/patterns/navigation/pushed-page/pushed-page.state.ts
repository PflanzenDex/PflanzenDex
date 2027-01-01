// A leaf module: the navigation in the first load reads it, so it brings neither the pages nor their texts along (DS-08).
import { walkMarks } from "../walk/walk-order";

/**
 * History state of an entry the app pushed for a page: the chevron then goes back. Browsers also record the position of an
 * entry (`history.state.idx`), which stays after a reload and which a layer of the page cannot drop; `inAppBelow` reads that first.
 */
export const PAGE_PUSHED = "pagePushed";
export const pushedState = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  [PAGE_PUSHED]: true,
  ...extra,
});

/** What the history state of a page pushed from another page names about it: the pathname of the page that lies below. */
export const BELOW = "below";
/**
 * History state of a page that a page of its own pushes (a sub-page of a plant, the page a tab brings back): it names the
 * page it lies on, so its chevron goes one entry back only when that entry is the page it leads to (`belowIs`, SG-NAV-05).
 */
export const pushedFrom = (pathname: string): Record<string, unknown> =>
  pushedState({ [BELOW]: pathname });

/**
 * The mark of a page opened beside its list (from 1024 px, `useOpenPage`). Only this mark stops the slide of a Back from the
 * page and of a tap on its tab. `keepFocus` alone says that the focus stays (a walked card, a changed filter, a closed notice),
 * and such a page still slides back.
 */
export const BESIDE_LIST = "besideList";
export const BESIDE_FLAGS = { keepFocus: true, [BESIDE_LIST]: true };
export const isBesideList = (state: unknown): boolean =>
  (state as Record<string, unknown> | null)?.[BESIDE_LIST] === true;
/**
 * The history state of a writer that keeps the focus on the entry it replaces (`keepFocus`): an entry beside its list keeps
 * its mark with the focus, so the page stays beside its list after the write, and a walked page keeps its order (US-QS-34).
 */
export const keptFocus = (state: unknown): Record<string, unknown> => ({
  keepFocus: true,
  ...(isBesideList(state) ? { [BESIDE_LIST]: true } : {}),
  ...walkMarks(state),
});
