// A leaf module: the navigation in the first load reads it, so it brings neither the pages nor their texts along (DS-08).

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
