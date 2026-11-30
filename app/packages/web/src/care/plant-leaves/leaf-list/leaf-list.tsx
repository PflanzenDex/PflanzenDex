import type { LeafDirection, LeafLogView, LeafMeasure, LeafRow as Leaf } from "@pflanzendex/core";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import { LeafRow } from "../leaf-row/leaf-row";
import table from "../plant-leaves.de.json";
import type { Removal } from "./use-removal";

const t = texts(table);
/**
 * Leaves per page (starting value, assumption): one whole entry. The leaf log sits in the tab "Verlauf" under its switch,
 * count, comparison and buttons, and two entries overflowed a 360 x 640 phone (one-screen gate, issue 1589). `fit` cannot
 * size the list to its free height here: the containers between the layer and this list are sized by their content.
 */
const PAGE_SIZE = 1;

/** The German sentence of a comparison, by measure and direction (US-WAC-07); the keys live in the message table. */
const COMPARISON: Record<LeafMeasure, Record<LeafDirection, keyof typeof table>> = {
  length: {
    larger: "comparison.length.larger",
    smaller: "comparison.length.smaller",
    same: "comparison.length.same",
  },
  width: {
    larger: "comparison.width.larger",
    smaller: "comparison.width.smaller",
    same: "comparison.width.same",
  },
};

const countText = (n: number): string => (n === 1 ? t("countOne") : t("count", { n }));

export function LeafList(props: {
  view: LeafLogView;
  busy: boolean;
  onRemove: (row: Leaf, index: number) => void;
  removal: Removal;
}) {
  const { view, removal } = props;
  // A removed leaf keeps its place for the undo window, so the list shows it as its undo row (SG-FEED-03, issue 2436).
  const rows = placeHeld(view.leaves, removal.undo.held, (leaf) => leaf.id);
  // One line only: "Neues Blatt" and "Mit Details" stand right above, so the line repeats neither (SG-STATE-01, issue 2233).
  if (view.count === 0 && rows.length === 0) return <EmptySection text={t("empty.line")} />;
  const held = new Set(removal.undo.held.map((h) => h.key));
  return (
    <div className="grid gap-3">
      {view.count === 0 ? (
        <p className="text-muted-foreground">{t("empty.line")}</p>
      ) : (
        <p className="font-semibold">{countText(view.count)}</p>
      )}
      {view.comparison ? (
        <p>{t(COMPARISON[view.comparison.measure][view.comparison.direction])}</p>
      ) : null}
      <ScrollEntries
        items={rows}
        pageSize={PAGE_SIZE}
        label={t("list")}
        getKey={(leaf) => leaf.id}
        renderItem={(leaf, index) => (
          <LeafRow
            row={leaf}
            busy={props.busy}
            onRemove={() => props.onRemove(leaf, index)}
            held={
              held.has(leaf.id)
                ? {
                    busy: removal.busy,
                    error: removal.failure?.id === leaf.id ? removal.failure.error : null,
                    onUndo: () => removal.onUndo(leaf),
                  }
                : undefined
            }
          />
        )}
      />
    </div>
  );
}
