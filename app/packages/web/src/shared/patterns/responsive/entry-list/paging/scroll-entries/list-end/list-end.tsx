import { Button } from "@/shared/ui/button";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { PlantLoader } from "@/shared/patterns/states/plant-loader/plant-loader";
import { texts } from "@/shared/lib/text-rules/texts";
import type { EntriesPaging } from "../../paging";
import table from "./list-end.de.json";

const t = texts(table);

// The rows span every column (`col-span-full`) when the list is a grid.

/** The attribute of a row at the end of the list that is no entry (loader, retry, end marker): the measure of the end skips it. */
export const END_ROW = "data-list-end";

/**
 * The picture of the loader (US-QS-15, SG-LIST-01): a spinner and no text, no row of the grid and never a tab stop; it is
 * hidden from assistive technology, which hears the status of `ListStatus` instead (a status inside the grid would be a child
 * that is no row). Its place is kept from the start, so it does not move the rows when it shows after the delay of DS-57.
 * With a skeleton per missing entry (`quiet`) the skeletons are the picture and nothing stands here.
 */
function LoaderRow({ quiet }: { quiet: boolean }) {
  if (quiet) return null;
  const before = <li aria-hidden="true" data-list-end="" className="col-span-full h-10" />;
  return (
    <DelayedSkeleton before={before}>
      <li
        aria-hidden="true"
        data-list-end=""
        className="col-span-full flex h-10 items-center justify-center"
      >
        <PlantLoader size="sm" decorative />
      </li>
    </DelayedSkeleton>
  );
}

/**
 * What the screen reader hears while a part is on its way: "Weitere werden geladen …" (a polite status), after the delay of
 * DS-57. It stands beside the grid, not in it: the grid has rows only (US-QS-08). It draws nothing.
 */
export function ListStatus({ loading }: { loading: boolean }) {
  if (!loading) return null;
  return (
    <DelayedSkeleton>
      <span role="status" aria-live="polite" className="sr-only">
        {t("loading")}
      </span>
    </DelayedSkeleton>
  );
}

/**
 * The retry row of a failed part (P-10): "Der Rest konnte nicht geladen werden." and "Erneut versuchen". It is a grid row,
 * and its button is a control of the grid (US-QS-08): Down reaches it, Enter starts the load again. The text sits above the
 * button, so it never breaks beside it at 200 % text. The loaded entries stay; a cause the caller knows (`failure`) is added
 * below the sentence.
 */
function RetryRow({ paging, index }: { paging: EntriesPaging; index: number }) {
  return (
    <li role="row" aria-rowindex={index} data-list-end="" className="col-span-full">
      <div role="gridcell" className="flex flex-col items-start gap-2 py-2">
        <p role="alert" className="text-sm">
          {t("failed")}
          {paging.failure ? (
            <>
              {" "}
              <span className="block text-muted-foreground">{paging.failure}</span>
            </>
          ) : null}
        </p>
        <Button type="button" variant="tinted" onClick={paging.onRetry}>
          {t("retry")}
        </Button>
      </div>
    </li>
  );
}

/** "Das waren alle 84": calm text, no control, no row of the grid. The count is the filtered total when the list is filtered. */
function EndMarker({ count }: { count: number }) {
  return (
    <li
      role="presentation"
      data-list-end=""
      className="col-span-full py-2 text-center text-sm text-muted-foreground"
    >
      {t("end", { count: count.toLocaleString("de-DE") })}
    </li>
  );
}

/**
 * Whether the loader of a part on its way shows. It is no more than `missing` entries asked for and not there, and no
 * failure: after a failure the retry row stands at once (P-10, issue 2591): a tap on it must never land on a row the hold is
 * about to swap for the loader. Call it before any early return.
 */
export function useLoading(paging: EntriesPaging | undefined, missing: boolean): boolean {
  const pending = paging !== undefined && missing && paging.failure === undefined;
  const held = useHeldLoader(pending);
  return pending && held;
}

/**
 * What stands after the last entry of a scrolling list (SG-LIST-01): the picture of the loader while a part is on its way
 * (`loading`), the retry row when it failed, the end marker once every entry is there and the count is known (`marker`,
 * undefined otherwise). `missing` is true while entries are asked for and not there; a list without `paging` has no part on
 * its way, so it shows the marker only. `loaded` is the number of entries before the retry row. It renders list items, so it
 * belongs inside the list; the loader and the marker are no rows of the grid, the retry row is one.
 */
export function ListEnd({
  paging,
  missing,
  marker,
  loading,
  loaded,
}: {
  paging: EntriesPaging | undefined;
  missing: boolean;
  marker: number | undefined;
  loading: boolean;
  loaded: number;
}) {
  if (paging && loading) return <LoaderRow quiet={paging.placeholder !== undefined} />;
  if (paging && missing) return <RetryRow paging={paging} index={loaded + 1} />;
  return marker === undefined ? null : <EndMarker count={marker} />;
}
