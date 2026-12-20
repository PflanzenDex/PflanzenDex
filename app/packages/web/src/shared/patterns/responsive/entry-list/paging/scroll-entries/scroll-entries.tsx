import * as React from "react";
import { cn } from "@/shared/lib/utils";
import {
  EntryPlaceholders,
  busyWhile,
  knownCount,
  placeholderCount,
  usePagingMore,
  useRetryFocus,
  type EntriesPaging,
} from "../paging";
import { ROW_KEY } from "./grid-keys/grid-model";
import { useGridKeys } from "./grid-keys/use-grid-keys";
import { ListEnd, ListStatus, useLoading } from "./list-end/list-end";
import { useScrollOverflow } from "./use-scroll-overflow";
import { useStripOldPositions } from "./use-strip-old-positions";

/** How far below the end of the list the next part is asked for, before the keeper reaches it (SG-LIST-01, starting value, assumption). */
const MORE_MARGIN_PX = 240;

export type ScrollEntriesProps<T> = {
  items: readonly T[];
  /** Entries asked for past the loaded ones in one step; the server part decides how many arrive. */
  pageSize: number;
  renderItem: (item: T, index: number) => React.ReactNode;
  /** Stable key of an item; defaults to its index. */
  getKey?: (item: T, index: number) => React.Key;
  /** Accessible name of the list (German). */
  label: string;
  /** Classes of the list, e.g. a grid of tiles; the default is a column. */
  listClassName?: string;
  /** A changed value (filter, search) starts again at the first part: what was asked for is forgotten. */
  resetKey?: string | number | undefined;
  /** The entries live on the server in parts (FR-BES-23): the next part is asked for when the end shows, see `EntriesPaging`. */
  paging?: EntriesPaging;
  /**
   * The count of the end marker when it is not this list's own: the last section of a grouped list ends the whole list, so
   * it names the entries of every group (SG-LIST-01). `false` shows no marker: a section that is not the last.
   */
  end?: number | false;
};

type Reach = {
  paged: boolean;
  loaded: number;
  count: number;
  pageSize: number;
  resetKey: string | number | undefined;
};

/**
 * The entries the keeper has come near to, counted past the loaded ones: asking for them asks for the next part. It is
 * kept with the key it was asked under, so a changed filter starts at nothing in the same render (no skeletons of the old
 * part). The last entry stands for the end: when it comes near the window, or near the edge of the marked scroll region
 * that holds the list (a sheet, a dialog, the side pane), the next part is asked for; so is it when the keyboard focus
 * reaches the last loaded entry (`ask`, US-QS-08). On a page the window is the root, because the page is the one scroll
 * view (SG-LIST-02). A list without entries asks for nothing; without an IntersectionObserver every part is asked for at once.
 */
function useWanted(
  list: React.RefObject<HTMLUListElement | null>,
  reach: Reach,
): { wanted: number; ask: () => void } {
  const { paged, loaded, count, pageSize, resetKey } = reach;
  const [asked, setAsked] = React.useState({ key: resetKey, wanted: 0 });
  const ask = React.useCallback(() => {
    if (!paged) return;
    const wanted = Math.min(count, loaded + pageSize);
    setAsked((was) =>
      was.key === resetKey && was.wanted === wanted ? was : { key: resetKey, wanted },
    );
  }, [paged, loaded, count, pageSize, resetKey]);
  React.useEffect(() => {
    if (!paged) return;
    if (typeof IntersectionObserver !== "function") {
      ask();
      return;
    }
    const box = list.current;
    const node = box?.lastElementChild;
    if (!box || !node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) ask();
      },
      { root: box.closest("[data-scroll-region]"), rootMargin: `${MORE_MARGIN_PX}px` },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [list, paged, loaded, ask]);
  return { wanted: asked.key === resetKey ? asked.wanted : 0, ask };
}

/**
 * The count of the end marker, or nothing: the marker needs every entry, a known count and a list that is longer than the
 * box that scrolls it (`end` is the count of the whole grouped list for its last section, `false` for the sections before it).
 */
function endCount(c: {
  end: number | false | undefined;
  known: boolean;
  longer: boolean;
  loaded: number;
  count: number;
}): number | undefined {
  if (c.end === false || !c.known || !c.longer || c.loaded === 0) return undefined;
  return c.loaded === c.count ? (c.end ?? c.count) : undefined;
}

/** A row for each entry with its position (`aria-rowindex`), one cell around what `renderItem` gives (US-QS-08). */
function EntryRows<T>({
  items,
  renderItem,
  getKey,
}: {
  items: ScrollEntriesProps<T>["items"];
  renderItem: ScrollEntriesProps<T>["renderItem"];
  getKey: ScrollEntriesProps<T>["getKey"];
}) {
  return items.map((item, i) => {
    const key = getKey ? getKey(item, i) : i;
    return (
      <li
        key={key}
        role="row"
        aria-rowindex={i + 1}
        {...{ [ROW_KEY]: String(key) }}
        className="shrink-0"
      >
        <div role="gridcell">{renderItem(item, i)}</div>
      </li>
    );
  });
}

/**
 * One scrolling list at every width (SG-LIST-01, US-QS-32): every loaded entry stays on the list, with no "Zurück" and
 * "Weiter" and no "Mehr laden". The list flows in its page: the page is the one scroll view (SG-LIST-02, DS-58), so a list
 * never has a box of its own on a page. Inside a sheet, a dialog or the side pane the list scrolls with the marked region
 * around it (`data-scroll-region`, DS-61). With server paging the next part is asked for once the end of the list comes
 * near, so the list loads more as the keeper scrolls; without an IntersectionObserver every part is asked for at once. At
 * its end a quiet loader row shows while a part is on its way, a retry row when it failed (P-10), and "Das waren alle n"
 * once every entry is there, the count is known (the total of a server list, the entries of a list without `paging`) and
 * the list is longer than the screen or its region (`ListEnd`). A list that fits renders no marker row of its own. The
 * address holds no position: an old `?from=n` is stripped once (`useStripOldPositions`).
 * The list is a keyboard grid (US-QS-08, `useGridKeys`): one tab stop, arrow keys inside; not a listbox, rows hold controls.
 * Its rows never shrink below their content: a group clips its rows (`overflow-hidden`), which would let a flex column
 * squeeze them to nothing.
 */
export function ScrollEntries<T>({
  items,
  pageSize,
  renderItem,
  getKey,
  label,
  listClassName,
  resetKey,
  paging,
  end,
}: ScrollEntriesProps<T>) {
  const paged = paging !== undefined;
  const loaded = items.length;
  const count = knownCount(paging, loaded);
  const list = React.useRef<HTMLUListElement>(null);
  useStripOldPositions();
  const { wanted, ask } = useWanted(list, { paged, loaded, count, pageSize, resetKey });
  const missing = usePagingMore(paging, loaded, wanted, count);
  const note = useRetryFocus(paging, missing, list);
  const longer = useScrollOverflow(list, loaded);
  const loading = useLoading(note, missing);
  useGridKeys(list, ask, resetKey);
  // Known for a list without `paging` (every entry is loaded) and for a server list with its total (P-08).
  const known = paging === undefined || paging.total !== undefined;
  const marker = endCount({ end, known, longer, loaded, count });
  const holes = placeholderCount(paging, missing, Math.min(wanted, count) - loaded);

  return (
    <div className="flex flex-col gap-3">
      <ul
        ref={list}
        role="grid"
        aria-label={label}
        aria-rowcount={known ? count : -1}
        {...busyWhile(holes)}
        className={cn("flex flex-col gap-2", listClassName)}
      >
        <EntryRows items={items} renderItem={renderItem} getKey={getKey} />
        <EntryPlaceholders count={holes} from={loaded} paging={paging} />
        {note || marker !== undefined ? (
          <ListEnd
            paging={note}
            missing={missing}
            marker={marker}
            loading={loading}
            loaded={loaded}
          />
        ) : null}
      </ul>
      <ListStatus loading={loading} />
    </div>
  );
}
