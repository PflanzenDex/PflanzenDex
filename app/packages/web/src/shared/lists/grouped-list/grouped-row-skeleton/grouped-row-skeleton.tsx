import { cn } from "@/shared/lib/utils";
import { Skeleton } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { GROUP, HAIRLINE } from "../group-classes";

/** The lines of a row of text: the first short, as a value is, the others half as wide. */
function TextLines({ count }: { count: number }) {
  return Array.from({ length: count }, (_, n) => (
    <SkeletonLine key={n} className={n === 0 ? "w-1/4" : "w-1/2"} />
  ));
}

/** The thin line of a share under a name, the box of the loaded bar (P-08: no value in a placeholder). */
function Bar({ thinnest }: { thinnest: boolean }) {
  return (
    <>
      {thinnest ? <SkeletonLine className="w-1/4 text-sm" /> : null}
      <Skeleton data-skeleton="bar" className="h-1 w-full rounded-full" />
    </>
  );
}

/**
 * The loading picture of a group of `rows` `GroupedRow`s (default one), each with a title, a meta line and a chevron (US-QS-15, US-QS-32,
 * SG-STATE-02, issue 3121), for example the opener row "Lichtzonen". The row is built as the loaded row is: the title
 * (16 px) and the meta line (14 px) stand one over the other with the 2 px between them, 12 px above and below, and the
 * chevron's 16 px box ends the row, so nothing moves when the content arrives. Decorative and hidden from assistive
 * technology: the status of the skeleton's group says that the view loads. No number in it (P-08).
 *
 * `loadingLine` is for a page that opens at once: the first line says "Lädt …" when the wait is long (`SkeletonLine`).
 * `body` is for the rows that open a layer with a sentence under the name (`LayerOpenRow`): a third line between the two, the
 * lines with no distance, as that row has them. `bare` draws only the rows, for a group that the caller draws itself
 * (`LayerPartGroup`). `plain` is for a row with a title only ("Meilensteine"), `dense` for rows with 8 px above and below, as
 * `GroupedRow` has them. `roomForMeta` is for a first row whose meta line may or may not come (the rank row of the species):
 * it draws the title only, in the height of two lines, as that row is loaded. `lines` is for the rows of text without a
 * chevron, an entry of a history: that many body lines, 4 px apart, as a `TextPair` has them (issue 1697). `bar` is for the
 * rows of a share (the light zones): a thin line under the name in place of the meta line, and on the last row the line of
 * the words of the thinnest zone above it.
 */
export function GroupedRowSkeleton(props: {
  rows?: number;
  loadingLine?: boolean;
  body?: boolean;
  bare?: boolean;
  plain?: boolean;
  dense?: boolean;
  roomForMeta?: boolean;
  lines?: number;
  bar?: boolean;
}) {
  const { rows = 1, loadingLine = false, body = false, bare = false } = props;
  const { plain = false, dense = false, roomForMeta = false, lines, bar = false } = props;
  const Row = bare ? "div" : "li";
  const list = Array.from({ length: rows }, (_, i) => (
    <Row key={i} className={HAIRLINE}>
      <div
        className={cn(
          "flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-3 text-base",
          dense && "py-2",
        )}
      >
        <span
          className={cn(
            "flex min-w-0 flex-1 flex-col",
            body ? "gap-0" : "gap-1",
            roomForMeta && i === 0 && "min-h-12 justify-center",
          )}
        >
          {lines === undefined ? (
            <>
              <SkeletonLine loadingLine={loadingLine && i === 0} className="w-1/4" />
              {body ? <SkeletonLine className="w-3/4" /> : null}
              {plain ? null : bar ? (
                <Bar thinnest={i === rows - 1} />
              ) : (
                <SkeletonLine className="w-1/2 text-sm" />
              )}
            </>
          ) : (
            <TextLines count={lines} />
          )}
        </span>
        {lines === undefined ? <Skeleton className="size-[20px] shrink-0 rounded-full" /> : null}
      </div>
    </Row>
  ));
  if (bare) return <div aria-hidden="true">{list}</div>;
  return (
    <ul aria-hidden="true" className={GROUP}>
      {list}
    </ul>
  );
}
