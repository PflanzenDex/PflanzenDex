import { useEffect, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { Skeleton } from "@/shared/ui/skeleton";
import table from "./skeleton-line.de.json";

const ui = texts(table);

/**
 * How long a view may wait before its skeleton says it in a quiet line (US-QS-32, SG-STATE-02, owner decision 2026-12-15).
 * Starting value, assumption: a load that lasts longer than 1 s is slow enough for a keeper to wonder.
 */
export const LOADING_LINE_MS = 1000;

/**
 * One line of text in a skeleton (US-QS-32, SG-STATE-02, DS-52, DS-56): a block as high as one line of the text it stands for.
 * The height is `1lh`, the line height that the box inherits, so the loaded text takes the same room at every text size and
 * nothing moves when it arrives (SG-FEED-05). The class of the caller sets the width and, where the text is not the body
 * size, the text size (`text-sm`, `font-semibold`). Decorative: hidden from assistive technology, the status of the
 * skeleton's group says that the view loads.
 *
 * `loadingLine` is for the first line of a skeleton that opens at once (a sheet, a pushed page): when the wait lasts
 * `LOADING_LINE_MS`, the block turns into the quiet text "Lädt …" in the same box. The skeleton stays and nothing moves; the
 * text is hidden from assistive technology too, so the group's status stays the one loading text (DS-57).
 */
export function SkeletonLine(props: { className?: string; loadingLine?: boolean }) {
  const { className, loadingLine = false } = props;
  const late = useLate(loadingLine);
  return (
    <div
      aria-hidden="true"
      data-skeleton-line=""
      className={cn("flex h-[1lh] min-w-0 items-center", className)}
    >
      {late ? (
        <span data-loading-line="" className="truncate font-normal text-muted-foreground">
          {ui("loading")}
        </span>
      ) : (
        <Skeleton className="h-[0.7lh] w-full" />
      )}
    </div>
  );
}

/** True once `LOADING_LINE_MS` have passed since the line mounted; the timer ends with the line. */
function useLate(active: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) return;
    const id = window.setTimeout(() => setLate(true), LOADING_LINE_MS);
    return () => window.clearTimeout(id);
  }, [active]);
  return active && late;
}
